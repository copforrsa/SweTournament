
ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS registration_profile_comments_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS registration_event_comments_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS registration_comment_theme text;
CREATE TABLE IF NOT EXISTS private.swe_tournament_player_comment103(
 tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
 player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
 phrase text NOT NULL CHECK (char_length(btrim(phrase)) BETWEEN 1 AND 240),
 updated_by uuid,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tournament_id,player_id)
);
ALTER TABLE private.swe_tournament_player_comment103 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.swe_tournament_player_comment103 FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.swe_noel_fallback103(p_name text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
 SELECT coalesce(nullif(btrim(p_name),''),'Jwè-a')||', Nwèl ba nou bon balan ; dimanch sé balon-an ki kay fè rès-la !'
$$;

CREATE OR REPLACE FUNCTION private.swe_recent_match_ratings103(p_workspace uuid,p_before date,p_ids uuid[])
RETURNS TABLE(pid uuid,rating numeric,games bigint,swes bigint) LANGUAGE sql STABLE SET search_path TO '' AS $$
 WITH appearances AS (
  SELECT DISTINCT ON(a.player_id,m.id) a.player_id,m.id match_id,t.id tournament_id,t.tournament_date,t.created_at,
   CASE WHEN a.team_id=m.home_team_id THEN m.home_score-m.away_score ELSE m.away_score-m.home_score END difference
  FROM public.match_player_assignments a
  JOIN public.matches m ON m.id=a.match_id AND m.status='finished' AND a.team_id IN(m.home_team_id,m.away_team_id)
  JOIN public.tournaments t ON t.id=m.tournament_id AND t.workspace_id=p_workspace AND t.status='finished' AND t.tournament_date<p_before
   AND t.format IS DISTINCT FROM 'league' AND coalesce(t.name,'') !~* '^\s*test\y'
  LEFT JOIN public.seasons se ON se.id=t.season_id
  JOIN public.players p ON p.id=a.player_id AND p.workspace_id=p_workspace
  WHERE (p_ids IS NULL OR a.player_id=ANY(p_ids)) AND coalesce(se.name,'') !~* '\mtest\M'
  ORDER BY a.player_id,m.id,a.team_id
 ), ranked AS (
  SELECT *,dense_rank() OVER(PARTITION BY player_id ORDER BY tournament_date DESC,created_at DESC,tournament_id DESC) recency
  FROM appearances
 ), graded AS (
  SELECT a.player_id,a.tournament_id,a.match_id,
    greatest(0,least(10,(CASE WHEN a.difference>2 THEN 7 WHEN a.difference>0 THEN 6 WHEN a.difference=0 THEN 5 WHEN a.difference>=-2 THEN 4 WHEN a.difference>=-5 THEN 3 ELSE 2 END)
      +count(g.id) FILTER(WHERE g.scorer_player_id=a.player_id AND coalesce(g.is_own_goal,false)=false)
      +0.5*count(g.id) FILTER(WHERE g.assister_player_id=a.player_id)
      -count(g.id) FILTER(WHERE g.scorer_player_id=a.player_id AND coalesce(g.is_own_goal,false)=true))) AS grade
  FROM ranked a LEFT JOIN public.goals g ON g.match_id=a.match_id AND (g.scorer_player_id=a.player_id OR g.assister_player_id=a.player_id)
  WHERE a.recency<=3
  GROUP BY a.player_id,a.tournament_id,a.match_id,a.difference
 )
 SELECT player_id,round(avg(grade),1),count(*),count(DISTINCT tournament_id)
 FROM graded GROUP BY player_id
$$;

CREATE OR REPLACE FUNCTION public.admin_swe_registration_comments103(p_tournament uuid,p_action text DEFAULT 'list',p_profile_enabled boolean DEFAULT NULL,p_event_enabled boolean DEFAULT NULL,p_player uuid DEFAULT NULL,p_phrase text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE t public.tournaments%rowtype; clean text:=btrim(coalesce(p_phrase,'')); rows jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE='42501'; END IF;
 SELECT * INTO t FROM public.tournaments WHERE id=p_tournament;
 IF NOT FOUND THEN RAISE EXCEPTION 'Tournoi introuvable'; END IF;
 IF NOT (coalesce(private.is_workspace_admin(t.workspace_id),false) OR coalesce(private.is_platform_super_admin(),false)) THEN
  RAISE EXCEPTION 'Accès réservé à l’administrateur' USING ERRCODE='42501';
 END IF;
 IF p_action='settings' THEN
   UPDATE public.tournaments SET registration_profile_comments_enabled=coalesce(p_profile_enabled,registration_profile_comments_enabled),
     registration_event_comments_enabled=coalesce(p_event_enabled,registration_event_comments_enabled)
   WHERE id=t.id RETURNING * INTO t;
 ELSIF p_action IN('save','reset') THEN
   IF NOT EXISTS(SELECT 1 FROM public.players WHERE id=p_player AND workspace_id=t.workspace_id) THEN RAISE EXCEPTION 'Joueur introuvable dans ce groupe'; END IF;
   IF p_action='save' THEN
    IF char_length(clean) NOT BETWEEN 1 AND 240 THEN RAISE EXCEPTION 'La phrase doit comporter entre 1 et 240 caractères'; END IF;
    INSERT INTO private.swe_tournament_player_comment103(tournament_id,player_id,phrase,updated_by)
    VALUES(t.id,p_player,clean,auth.uid())
    ON CONFLICT(tournament_id,player_id) DO UPDATE SET phrase=EXCLUDED.phrase,updated_by=EXCLUDED.updated_by,updated_at=now();
   ELSE
    DELETE FROM private.swe_tournament_player_comment103 WHERE tournament_id=t.id AND player_id=p_player;
   END IF;
 ELSIF p_action IS DISTINCT FROM 'list' THEN RAISE EXCEPTION 'Action inconnue'; END IF;
 IF p_action IN('list','save','reset') THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'member',p.is_group_member,'phrase',c.phrase,'fallback',CASE WHEN t.registration_comment_theme='noel_2026' THEN private.swe_noel_fallback103(p.name) ELSE NULL END) ORDER BY lower(p.name),p.id),'[]'::jsonb)
  INTO rows FROM public.players p LEFT JOIN private.swe_tournament_player_comment103 c ON c.player_id=p.id AND c.tournament_id=t.id WHERE p.workspace_id=t.workspace_id;
 END IF;
 RETURN jsonb_build_object('profile_enabled',t.registration_profile_comments_enabled,'event_enabled',t.registration_event_comments_enabled,'theme',t.registration_comment_theme,'players',rows);
END $$;
REVOKE ALL ON FUNCTION private.swe_noel_fallback103(text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.swe_recent_match_ratings103(uuid,date,uuid[]) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.admin_swe_registration_comments103(uuid,text,boolean,boolean,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_swe_registration_comments103(uuid,text,boolean,boolean,uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION private.swe_player_performance101(p_workspace uuid, p_before date, p_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS TABLE(player_id uuid, performance jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
 WHEN s.match_peak>=3 THEN format('%s bit adan menm match-la ! Fò té ni an bon makè pou tablo-a.',s.match_peak)
 WHEN s.goals>0 AND s.assists>0 THEN format('%s bit épi %s pas désiziv : ou sav matjé, ou sav fè matjé !',s.goals,s.assists)
 WHEN s.match_peak=2 THEN format('Dé bit adan menm match-la, %s antou : filè-a tranblé !',s.goals)
 WHEN s.goals>=2 THEN format('%s bit an dènié SWÉ-a : balon-an sav koté filè-a yé !',s.goals)
 WHEN s.goals=1 THEN 'An bit an dènié SWÉ-a : ou pòté fòs ba ékip-la !'
 WHEN s.assists>=2 THEN format('%s pas désiziv : ou té ka distribiyé, sé bitè-a ka di mèsi !',s.assists)
 WHEN s.assists=1 THEN 'An pas désiziv : sé ékip-la ki ka genyen !'
 WHEN s.games>=2 AND s.wins=s.games THEN format('%s match, %s viktwa : ékip-la té ka maché !',s.games,s.wins)
 WHEN s.clean_sheets>=2 THEN format('%s match san pran bit épi ékip-la : défans-lan té doubout !',s.clean_sheets)
 WHEN s.wins>=2 THEN format('%s viktwa épi ékip-la : ni pou souri toujou !',s.wins)
 WHEN s.clean_sheets=1 THEN 'An match san pran bit : sé lè nou ka défann ansanm !'
 WHEN s.wins=1 THEN 'An viktwa épi ékip-la : bon balan pou pwochen SWÉ-a !'
 ELSE format('%s match an dènié SWÉ-a : annou kontinié fè balon-an palé !',s.games)
 END AS automatic
 FROM latest l JOIN stats s ON s.player_id=l.player_id AND s.tournament_id=l.tournament_id
)
SELECT m.player_id,jsonb_build_object(
 'tournament_id',m.tournament_id,'date',m.tournament_date,'tournament_name',m.tournament_name,
 'games',m.games,'wins',m.wins,'clean_sheets',m.clean_sheets,'goals',m.goals,'assists',m.assists,
 'automatic',m.automatic,'phrase',CASE WHEN o.hidden THEN NULL ELSE coalesce(o.phrase,m.automatic) END,
 'edited',o.player_id IS NOT NULL,'hidden',coalesce(o.hidden,false))
 FROM messages m LEFT JOIN private.swe_performance_phrase101 o ON o.player_id=m.player_id AND o.tournament_id=m.tournament_id;
$function$;
CREATE OR REPLACE FUNCTION public.swe_roster42(p_tournament uuid, p_token uuid, p_show boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare wid uuid; d date; ids uuid[]; mine uuid; result jsonb; profile_enabled boolean:=true; event_enabled boolean:=true; comment_theme text;
begin
 if p_tournament is null then
  select workspace_id, array(select (x->>'id')::uuid from jsonb_array_elements(entrants) x)
  into wid,ids from private.swe_test_rosters where workspace_id=p_token and private.is_workspace_admin(p_token);
  d:=current_date+7-extract(dow from current_date)::int;
 else
  select t.workspace_id,t.tournament_date,t.registration_profile_comments_enabled,t.registration_event_comments_enabled,t.registration_comment_theme into wid,d,profile_enabled,event_enabled,comment_theme from public.tournaments t join public.workspaces w on w.id=t.workspace_id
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
 select jsonb_object_agg(p.id,jsonb_build_object('portrait',CASE WHEN profile_enabled THEN x.portrait ELSE NULL END,'monthly',CASE WHEN profile_enabled THEN x.monthly ELSE NULL END,'n',coalesce(s.n,0),'last',s.last_day,'pioneer',s.pioneer,
 'sporadic',coalesce(s.recent_played*100<s.recent_total*40,false),'recent_played',coalesce(s.recent_played,0),'recent_total',coalesce(s.recent_total,0),'games',coalesce(g.total,0),'back',r.player_id is not null,'match_rating',coalesce(mr.rating,5),'match_rating_games',coalesce(mr.games,0),'match_rating_swes',coalesce(mr.swes,0),'event_comment',CASE WHEN event_enabled THEN coalesce(ec.phrase,CASE WHEN comment_theme='noel_2026' THEN private.swe_noel_fallback103(p.name) ELSE NULL END) ELSE NULL END,'performance',CASE WHEN event_enabled AND comment_theme IS NULL AND ec.phrase IS NULL AND perf.performance->>'phrase' IS NOT NULL THEN jsonb_build_object('date',perf.performance->'date','phrase',perf.performance->'phrase') ELSE NULL END))
 into result from public.players p left join private.portraits58 x on x.player_id=p.id left join stats s on s.pid=p.id left join games g on g.player_id=p.id
 left join private.swe_player_performance101(wid,d,coalesce(ids,'{}'::uuid[])) perf on perf.player_id=p.id
 left join private.swe_recent_match_ratings103(wid,d,coalesce(ids,'{}'::uuid[])) mr on mr.pid=p.id
 left join private.swe_tournament_player_comment103 ec on ec.player_id=p.id and ec.tournament_id=p_tournament
 left join public.global_player_profiles gp on gp.id=p.global_player_id
 left join private.swe_returns42 r on r.player_id=p.id and r.tournament_id=p_tournament and r.owner_id=gp.user_id
 where p.workspace_id=wid and p.id=any(ids);
 return jsonb_build_object('mine',mine,'profile_comments_enabled',profile_enabled,'event_comments_enabled',event_enabled,'comment_theme',comment_theme,'rows',coalesce(result,'{}'::jsonb));
end $function$;
