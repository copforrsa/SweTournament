-- Per-player performance message, scoped to the last completed SWÉ actually played.
CREATE TABLE private.swe_performance_phrase101 (
 player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
 tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
 phrase text,
 hidden boolean NOT NULL DEFAULT false,
 updated_by uuid,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(player_id,tournament_id),
 CHECK ((hidden AND phrase IS NULL) OR (NOT hidden AND phrase IS NOT NULL AND char_length(trim(phrase)) BETWEEN 1 AND 240))
);
ALTER TABLE private.swe_performance_phrase101 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.swe_performance_phrase101 FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.swe_player_performance101(p_workspace uuid,p_before date,p_ids uuid[] DEFAULT NULL)
RETURNS TABLE(player_id uuid,performance jsonb)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $f$
WITH appearances AS (
 SELECT a.player_id,m.id AS match_id,t.id AS tournament_id,t.tournament_date,t.name AS tournament_name,t.created_at,
 a.team_id,m.home_team_id,m.away_team_id,m.home_score,m.away_score,m.tie_break_winner_team_id
 FROM public.match_player_assignments a
 JOIN public.matches m ON m.id=a.match_id AND m.status='finished' AND a.team_id IN(m.home_team_id,m.away_team_id)
 JOIN public.tournaments t ON t.id=m.tournament_id AND t.workspace_id=p_workspace AND t.status='finished'
  AND t.tournament_date<p_before AND t.format IS DISTINCT FROM 'league' AND t.name !~* '^\s*test\y'
 JOIN public.players p ON p.id=a.player_id AND p.workspace_id=p_workspace
 WHERE p_ids IS NULL OR a.player_id=ANY(p_ids)
), latest AS (
 SELECT DISTINCT ON (player_id) player_id,tournament_id,tournament_date,tournament_name
 FROM appearances ORDER BY player_id,tournament_date DESC,created_at DESC,tournament_id DESC
), per_match AS (
 SELECT a.player_id,a.tournament_id,a.match_id,
 (a.home_score IS NOT NULL AND a.away_score IS NOT NULL AND
  (CASE WHEN a.home_score=a.away_score THEN a.tie_break_winner_team_id=a.team_id
   WHEN a.team_id=a.home_team_id THEN a.home_score>a.away_score ELSE a.away_score>a.home_score END)) AS won,
 (a.home_score IS NOT NULL AND a.away_score IS NOT NULL AND (CASE WHEN a.team_id=a.home_team_id THEN a.away_score ELSE a.home_score END)=0) AS clean_sheet,
 count(g.id) FILTER(WHERE g.scorer_player_id=a.player_id)::int AS goals,
 count(g.id) FILTER(WHERE g.assister_player_id=a.player_id AND g.scorer_player_id IS DISTINCT FROM a.player_id)::int AS assists
 FROM appearances a JOIN latest l ON l.player_id=a.player_id AND l.tournament_id=a.tournament_id
 LEFT JOIN public.goals g ON g.match_id=a.match_id AND g.team_id=a.team_id AND g.is_own_goal IS DISTINCT FROM true
 AND (g.scorer_player_id=a.player_id OR g.assister_player_id=a.player_id)
 GROUP BY a.player_id,a.tournament_id,a.match_id,a.home_score,a.away_score,a.team_id,a.home_team_id,a.tie_break_winner_team_id
), stats AS (
 SELECT m.player_id,m.tournament_id,count(*)::int AS games,count(*) FILTER(WHERE won)::int AS wins,
 count(*) FILTER(WHERE clean_sheet)::int AS clean_sheets,sum(goals)::int AS goals,sum(assists)::int AS assists,max(goals)::int AS match_peak
 FROM per_match m GROUP BY m.player_id,m.tournament_id
), messages AS (
 SELECT l.*,s.games,s.wins,s.clean_sheets,s.goals,s.assists,s.match_peak,
 CASE
 WHEN s.match_peak>=3 THEN format('%s buts dans un même match ! Le tableau des scores a bien travaillé.',s.match_peak)
 WHEN s.goals>0 AND s.assists>0 THEN format('%s but%s et %s passe%s décisive%s : marquer et faire marquer, belle combinaison !',s.goals,CASE WHEN s.goals=1 THEN '' ELSE 's' END,s.assists,CASE WHEN s.assists=1 THEN '' ELSE 's' END,CASE WHEN s.assists=1 THEN '' ELSE 's' END)
 WHEN s.match_peak=2 THEN format('Un doublé dans un même match, %s buts au total : les filets ont tremblé !',s.goals)
 WHEN s.goals>=2 THEN format('%s buts sur le dernier SWÉ : le ballon a trouvé le chemin des filets !',s.goals)
 WHEN s.goals=1 THEN 'Un but inscrit lors du dernier SWÉ : une belle contribution au collectif !'
 WHEN s.assists>=2 THEN format('%s passes décisives : merci pour les caviars, les buteurs apprécient !',s.assists)
 WHEN s.assists=1 THEN 'Une passe décisive au dernier SWÉ : le plaisir de faire marquer un coéquipier !'
 WHEN s.games>=2 AND s.wins=s.games THEN format('%s matchs, %s victoires : le collectif a fait carton plein !',s.games,s.wins)
 WHEN s.clean_sheets>=2 THEN format('%s matchs sans encaisser de but avec son équipe : belle solidarité défensive !',s.clean_sheets)
 WHEN s.wins>=2 THEN format('%s victoires avec son équipe lors du dernier SWÉ : de quoi garder le sourire !',s.wins)
 WHEN s.clean_sheets=1 THEN 'Un match sans encaisser de but avec son équipe : la solidarité fait du bien !'
 WHEN s.wins=1 THEN 'Une victoire enregistrée avec son équipe : de quoi repartir avec le sourire !'
 ELSE format('%s match%s disputé%s au dernier SWÉ : rendez-vous sur le terrain pour écrire la suite !',s.games,CASE WHEN s.games=1 THEN '' ELSE 's' END,CASE WHEN s.games=1 THEN '' ELSE 's' END)
 END AS automatic
 FROM latest l JOIN stats s ON s.player_id=l.player_id AND s.tournament_id=l.tournament_id
)
SELECT m.player_id,jsonb_build_object(
 'tournament_id',m.tournament_id,'date',m.tournament_date,'tournament_name',m.tournament_name,
 'games',m.games,'wins',m.wins,'clean_sheets',m.clean_sheets,'goals',m.goals,'assists',m.assists,
 'automatic',m.automatic,'phrase',CASE WHEN o.hidden THEN NULL ELSE coalesce(o.phrase,m.automatic) END,
 'edited',o.player_id IS NOT NULL,'hidden',coalesce(o.hidden,false))
 FROM messages m LEFT JOIN private.swe_performance_phrase101 o ON o.player_id=m.player_id AND o.tournament_id=m.tournament_id;
$f$;
REVOKE ALL ON FUNCTION private.swe_player_performance101(uuid,date,uuid[]) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.admin_swe_performance_phrases101(
 p_workspace uuid,p_action text DEFAULT 'list',p_player uuid DEFAULT NULL,p_tournament uuid DEFAULT NULL,p_phrase text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cutoff date:=(now() AT TIME ZONE 'America/Martinique')::date+1; current_perf jsonb; clean text:=trim(coalesce(p_phrase,''));
BEGIN
 IF auth.uid() IS NULL OR NOT (coalesce(private.is_workspace_admin(p_workspace),false) OR coalesce(private.is_platform_super_admin(),false))
 THEN RAISE EXCEPTION 'Accès réservé à l’administrateur du groupe' USING ERRCODE='42501'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('list','save','reset','hide') THEN RAISE EXCEPTION 'Action inconnue'; END IF;
 IF p_action<>'list' THEN
  IF p_player IS NULL OR p_tournament IS NULL THEN RAISE EXCEPTION 'Joueur et SWÉ requis'; END IF;
  SELECT performance INTO current_perf FROM private.swe_player_performance101(p_workspace,cutoff,ARRAY[p_player]);
  IF current_perf IS NULL OR current_perf->>'tournament_id' IS DISTINCT FROM p_tournament::text
  THEN RAISE EXCEPTION 'Le dernier SWÉ a changé ou ce joueur n’a pas de match terminé. Actualise la liste.'; END IF;
  IF p_action='save' AND char_length(clean) NOT BETWEEN 1 AND 240 THEN RAISE EXCEPTION 'La phrase doit comporter entre 1 et 240 caractères.'; END IF;
  IF p_action='reset' THEN DELETE FROM private.swe_performance_phrase101 WHERE player_id=p_player AND tournament_id=p_tournament;
  ELSE
   INSERT INTO private.swe_performance_phrase101(player_id,tournament_id,phrase,hidden,updated_by)
   VALUES(p_player,p_tournament,CASE WHEN p_action='hide' THEN NULL ELSE clean END,p_action='hide',auth.uid())
   ON CONFLICT(player_id,tournament_id) DO UPDATE SET phrase=EXCLUDED.phrase,hidden=EXCLUDED.hidden,updated_by=EXCLUDED.updated_by,updated_at=now();
  END IF;
 END IF;
 RETURN coalesce((
 SELECT jsonb_agg(jsonb_build_object('player_id',r.player_id,'performance',r.performance) ORDER BY r.player_id)
 FROM private.swe_player_performance101(p_workspace,cutoff,CASE WHEN p_player IS NULL THEN NULL ELSE ARRAY[p_player] END) r
 ),'[]'::jsonb);
END;
$f$;
REVOKE ALL ON FUNCTION public.admin_swe_performance_phrases101(uuid,text,uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_swe_performance_phrases101(uuid,text,uuid,uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.swe_roster42(p_tournament uuid, p_token uuid, p_show boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare wid uuid; d date; ids uuid[]; mine uuid; result jsonb;
begin
 if p_tournament is null then
  select workspace_id, array(select (x->>'id')::uuid from jsonb_array_elements(entrants) x)
  into wid,ids from private.swe_test_rosters where workspace_id=p_token and private.is_workspace_admin(p_token);
  d:=current_date+7-extract(dow from current_date)::int;
 else
  select t.workspace_id,t.tournament_date into wid,d from public.tournaments t join public.workspaces w on w.id=t.workspace_id
  where t.id=p_tournament and w.public_enabled and w.public_token=p_token;
  select array_agg(tp.player_id) into ids from public.tournament_players tp where tp.tournament_id=p_tournament
  and (tp.present or tp.registration_status='waitlist') and tp.registration_status is distinct from 'cancelled';
  select p.id into mine from public.players p join public.global_player_profiles g on g.id=p.global_player_id
  where p.workspace_id=wid and p.id=any(ids) and g.user_id=auth.uid() limit 1;
 end if;
 if wid is null then return null; end if;
 if p_show is not null then
  if mine is null then raise exception 'Profil non lié'; end if;
  if p_show then
   insert into private.swe_returns42 values(p_tournament,mine,auth.uid(),now())
   on conflict(tournament_id,player_id) do update set owner_id=auth.uid(),opted_at=now();
  else delete from private.swe_returns42 where tournament_id=p_tournament and player_id=mine; end if;
 end if;
 with events as (
 select id,tournament_date as dt,dense_rank() over(order by tournament_date) as pos from public.tournaments
 where workspace_id=wid and status='finished' and tournament_date<d

 ), stats as (
 select * from private.swe_attendance87(wid,d,coalesce(ids,'{}'::uuid[]))
 ), games as (
 select a.player_id,count(distinct m.id) total from events e join public.matches m on m.tournament_id=e.id
 join public.match_player_assignments a on a.match_id=m.id
 where m.status='finished' and a.team_id is not null and a.player_id=any(ids) group by a.player_id
 )
 select jsonb_object_agg(p.id,jsonb_build_object('portrait',x.portrait,'monthly',x.monthly,'n',coalesce(s.n,0),'last',s.last_day,'pioneer',s.pioneer,
 'sporadic',coalesce(s.recent_played*100<s.recent_total*40,false),'recent_played',coalesce(s.recent_played,0),'recent_total',coalesce(s.recent_total,0),'games',coalesce(g.total,0),'back',r.player_id is not null,'performance',CASE WHEN perf.performance->>'phrase' IS NOT NULL THEN jsonb_build_object('date',perf.performance->'date','phrase',perf.performance->'phrase') ELSE NULL END))
 into result from public.players p left join private.portraits58 x on x.player_id=p.id left join stats s on s.pid=p.id left join games g on g.player_id=p.id
 left join private.swe_player_performance101(wid,d,coalesce(ids,'{}'::uuid[])) perf on perf.player_id=p.id
 left join public.global_player_profiles gp on gp.id=p.global_player_id
 left join private.swe_returns42 r on r.player_id=p.id and r.tournament_id=p_tournament and r.owner_id=gp.user_id
 where p.workspace_id=wid and p.id=any(ids);
 return jsonb_build_object('mine',mine,'rows',coalesce(result,'{}'::jsonb));
end $function$
;
-- Prevent leaking the automatic suggestion of a masked performance via the existing public RPC:
