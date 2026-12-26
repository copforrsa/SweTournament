-- Simplified V2: one optional clean-sheet goalkeeper, +0.75. No per-action counters.
-- V1 is unchanged; the old private formula and unused test data are not removed.
CREATE OR REPLACE FUNCTION private.swe_match_grade_clean_v2(own_score integer,opp_score integer,g bigint,a bigint,c bigint,is_keeper boolean)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT greatest(0,least(10,5+case when own_score>opp_score then 1 when own_score=opp_score then .5 else 0 end+
 case opp_score when 0 then 1 when 1 then .5 when 2 then .25 else 0 end+
 least(3,.75*g+.5*a)+case when opp_score=0 and coalesce(is_keeper,false) then .75 else 0 end-.5*c))
$$;
REVOKE ALL ON FUNCTION private.swe_match_grade_clean_v2(integer,integer,bigint,bigint,bigint,boolean) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.swe_match_rating_guard_v2()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare parent_version smallint;
begin
 if tg_op='INSERT' then
  select rating_version into parent_version from public.tournaments where id=new.tournament_id;
  new.rating_version:=coalesce(parent_version,1);new.rating_actions:='{}';new.home_goalkeeper_id:=null;new.away_goalkeeper_id:=null;return new;
 end if;
 if new.rating_version is distinct from old.rating_version then raise exception 'Le barème du match est verrouillé';end if;
 if new.tournament_id is distinct from old.tournament_id and not exists(select 1 from public.tournaments where id=new.tournament_id and rating_version=new.rating_version) then raise exception 'Barème incompatible';end if;
 if new.rating_actions is not distinct from old.rating_actions and new.home_goalkeeper_id is not distinct from old.home_goalkeeper_id and new.away_goalkeeper_id is not distinct from old.away_goalkeeper_id then return new;end if;
 if new.rating_version<>2 then raise exception 'Ce match utilise le barème historique';end if;
 if exists(select 1 from public.tournaments where id=new.tournament_id and status='finished') then raise exception 'Tournoi terminé';end if;
 if new.rating_actions is distinct from old.rating_actions then raise exception 'La saisie des arrêts et interventions est désactivée';end if;
 if new.home_goalkeeper_id is distinct from old.home_goalkeeper_id and new.home_goalkeeper_id is not null and (new.status is distinct from 'finished' or new.away_score is distinct from 0) then raise exception 'Le gardien ne peut être désigné que pour un match terminé sans but encaissé';end if;
 if new.away_goalkeeper_id is distinct from old.away_goalkeeper_id and new.away_goalkeeper_id is not null and (new.status is distinct from 'finished' or new.home_score is distinct from 0) then raise exception 'Le gardien ne peut être désigné que pour un match terminé sans but encaissé';end if;
 if new.home_goalkeeper_id is distinct from old.home_goalkeeper_id and new.home_goalkeeper_id is not null and not exists(select 1 from public.match_player_assignments where match_id=new.id and team_id=new.home_team_id and player_id=new.home_goalkeeper_id) then raise exception 'Gardien non affecté à cette équipe';end if;
 if new.away_goalkeeper_id is distinct from old.away_goalkeeper_id and new.away_goalkeeper_id is not null and not exists(select 1 from public.match_player_assignments where match_id=new.id and team_id=new.away_team_id and player_id=new.away_goalkeeper_id) then raise exception 'Gardien non affecté à cette équipe';end if;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION private.swe_recent_match_ratings103(p_workspace uuid, p_before date, p_ids uuid[])
 RETURNS TABLE(pid uuid, rating numeric, games bigint, swes bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 WITH appearances AS (
  SELECT DISTINCT ON(a.player_id,m.id) a.player_id,m.id match_id,t.id tournament_id,t.tournament_date,t.created_at,
   CASE WHEN a.team_id=m.home_team_id THEN m.home_score-m.away_score ELSE m.away_score-m.home_score END difference,m.rating_version,(case when a.team_id=m.home_team_id then m.home_goalkeeper_id else m.away_goalkeeper_id end = a.player_id) is_keeper,case when a.team_id=m.home_team_id then m.home_score else m.away_score end own_score,case when a.team_id=m.home_team_id then m.away_score else m.home_score end opp_score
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
    case when a.rating_version=2 then private.swe_match_grade_clean_v2(a.own_score,a.opp_score,count(g.id) filter(where g.scorer_player_id=a.player_id and not coalesce(g.is_own_goal,false)),count(g.id) filter(where g.assister_player_id=a.player_id),count(g.id) filter(where g.scorer_player_id=a.player_id and coalesce(g.is_own_goal,false)),a.is_keeper) else greatest(0,least(10,(CASE WHEN a.difference>2 THEN 7 WHEN a.difference>0 THEN 6 WHEN a.difference=0 THEN 5 WHEN a.difference>=-2 THEN 4 WHEN a.difference>=-5 THEN 3 ELSE 2 END)
      +count(g.id) FILTER(WHERE g.scorer_player_id=a.player_id AND coalesce(g.is_own_goal,false)=false)
      +0.5*count(g.id) FILTER(WHERE g.assister_player_id=a.player_id)
      -count(g.id) FILTER(WHERE g.scorer_player_id=a.player_id AND coalesce(g.is_own_goal,false)=true))) end AS grade
  FROM ranked a LEFT JOIN public.goals g ON g.match_id=a.match_id AND (g.scorer_player_id=a.player_id OR g.assister_player_id=a.player_id)
  WHERE a.recency<=3
  GROUP BY a.player_id,a.tournament_id,a.match_id,a.difference,a.rating_version,a.is_keeper,a.own_score,a.opp_score
 )
 SELECT player_id,round(avg(grade),1),count(*),count(DISTINCT tournament_id)
 FROM graded GROUP BY player_id
$function$;

CREATE OR REPLACE FUNCTION private.swe_tournament_mvp_v2(p_tournament_id uuid)
 RETURNS TABLE(player_id uuid, name text, avg_rating numeric, matches bigint, goals bigint, assists bigint)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
 if not exists(select 1 from public.tournaments t where t.id=p_tournament_id and t.rating_version=2) then
  return query select * from private.swe_tournament_mvp_legacy_v1(p_tournament_id);return;
 end if;
 return query
 with games as (select m.* from public.matches m where m.tournament_id=p_tournament_id and m.status='finished' and m.home_score is not null and m.away_score is not null),
 team_games as (select side.team_id,count(*) n from games m cross join lateral (values(m.home_team_id),(m.away_team_id)) side(team_id) group by side.team_id),
 appearances as (select distinct on(a.match_id,a.player_id) a.match_id,a.player_id,a.team_id from public.match_player_assignments a join games m on m.id=a.match_id and a.team_id in(m.home_team_id,m.away_team_id) order by a.match_id,a.player_id,a.team_id),
 played as (
 select a.player_id,p.name,tg.n,
  private.swe_match_grade_clean_v2(case when a.team_id=m.home_team_id then m.home_score else m.away_score end,case when a.team_id=m.home_team_id then m.away_score else m.home_score end,e.g,e.s,e.c,(case when a.team_id=m.home_team_id then m.home_goalkeeper_id else m.away_goalkeeper_id end = a.player_id)) grade,e.g,e.s
 from appearances a join games m on m.id=a.match_id join public.players p on p.id=a.player_id join team_games tg on tg.team_id=a.team_id
 cross join lateral(select count(*) filter(where g.scorer_player_id=a.player_id and not coalesce(g.is_own_goal,false)) g,count(*) filter(where g.assister_player_id=a.player_id) s,count(*) filter(where g.scorer_player_id=a.player_id and coalesce(g.is_own_goal,false)) c from public.goals g where g.match_id=m.id) e
 )
 select x.player_id,x.name,avg(x.grade),count(*),sum(x.g)::bigint,sum(x.s)::bigint from played x group by x.player_id,x.name having count(*)*2>=max(x.n)
 order by avg(x.grade) desc,sum(x.g) desc,sum(x.s) desc,count(*) desc,x.name collate "fr-x-icu",x.player_id;
end $function$;

CREATE OR REPLACE FUNCTION public.get_my_coorganizer_season_stats_v1(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'auth', 'pg_temp'
AS $function$
declare
  v_player uuid;
  v_season uuid;
  v_total integer:=0;
  v_present integer:=0;
  v_rated integer:=0;
  v_met integer:=0;
  v_rows jsonb:='[]'::jsonb;
  v_match_rating numeric:=null;
begin
  if not private.is_workspace_coorganizer(p_workspace_id) then raise exception 'Accès co-gestionnaire requis'; end if;
  select wm.linked_player_id into v_player from public.workspace_members wm
   where wm.workspace_id=p_workspace_id and wm.user_id=(select auth.uid()) and wm.active=true;
  if v_player is null then
    select p.id into v_player from public.global_player_profiles gp join public.players p on p.global_player_id=gp.id
     where gp.user_id=(select auth.uid()) and p.workspace_id=p_workspace_id and p.active=true limit 1;
  end if;
  select s.id into v_season from public.seasons s where s.workspace_id=p_workspace_id and s.is_active=true order by s.created_at desc limit 1;
  select count(*) into v_rated from public.player_skill_ratings r where r.workspace_id=p_workspace_id and r.evaluator_user_id=(select auth.uid());
  if v_player is not null then
    select count(*) into v_total from public.tournaments t where t.workspace_id=p_workspace_id and t.season_id=v_season and t.status='finished';
    select count(distinct tp.tournament_id) into v_present from public.tournament_players tp join public.tournaments t on t.id=tp.tournament_id
      where tp.player_id=v_player and tp.present=true and coalesce(tp.registration_status,'')<>'waitlist' and t.season_id=v_season and t.status='finished';

    with rated_matches as (
      select case when m.rating_version=2 then private.swe_match_grade_clean_v2(case when a.team_id=m.home_team_id then m.home_score else m.away_score end,case when a.team_id=m.home_team_id then m.away_score else m.home_score end,(select count(*) from public.goals g where g.match_id=m.id and g.scorer_player_id=v_player and not coalesce(g.is_own_goal,false)),(select count(*) from public.goals g where g.match_id=m.id and g.assister_player_id=v_player),(select count(*) from public.goals g where g.match_id=m.id and g.scorer_player_id=v_player and coalesce(g.is_own_goal,false)),(case when a.team_id=m.home_team_id then m.home_goalkeeper_id else m.away_goalkeeper_id end = v_player)) else least(10::numeric,
        case
          when a.team_id=m.home_team_id and m.home_score-m.away_score>2 then 7
          when a.team_id=m.away_team_id and m.away_score-m.home_score>2 then 7
          when a.team_id=m.home_team_id and m.home_score>m.away_score then 6
          when a.team_id=m.away_team_id and m.away_score>m.home_score then 6
          when m.home_score=m.away_score then 5
          when a.team_id=m.home_team_id and m.home_score-m.away_score>=-2 then 4
          when a.team_id=m.away_team_id and m.away_score-m.home_score>=-2 then 4
          when a.team_id=m.home_team_id and m.home_score-m.away_score>=-5 then 3
          when a.team_id=m.away_team_id and m.away_score-m.home_score>=-5 then 3
          else 2
        end
        + (select count(*) from public.goals g where g.match_id=m.id and g.scorer_player_id=v_player and not coalesce(g.is_own_goal,false))
        + .5 * (select count(*) from public.goals g where g.match_id=m.id and g.assister_player_id=v_player)
      ) end score
      from public.match_player_assignments a
      join public.matches m on m.id=a.match_id
      join public.tournaments t on t.id=m.tournament_id
      where a.player_id=v_player and a.team_id is not null and m.status in ('live','finished') and t.season_id=v_season and (m.rating_version=1 or m.status='finished')
        and (a.team_id=m.home_team_id or a.team_id=m.away_team_id)
    )
    select round(avg(score),1) into v_match_rating from rated_matches;

    with my_matches as (
      select distinct a.match_id,m.tournament_id from public.match_player_assignments a join public.matches m on m.id=a.match_id
       where a.player_id=v_player and a.team_id is not null and m.status in ('live','finished')
    ), together as (
      select a.player_id,array_agg(distinct coalesce(t.name,'SWÉ du '||to_char(t.tournament_date,'DD/MM/YYYY')) order by coalesce(t.name,'SWÉ du '||to_char(t.tournament_date,'DD/MM/YYYY'))) tournaments
      from my_matches mm join public.match_player_assignments a on a.match_id=mm.match_id and a.player_id<>v_player and a.team_id is not null
      join public.tournaments t on t.id=mm.tournament_id group by a.player_id
    )
    select count(*),coalesce(jsonb_agg(jsonb_build_object('player_id',p.id,'player_name',p.name,'tournaments',t.tournaments,
      'rated',r.player_id is not null,'rating',r.rating) order by lower(p.name)),'[]'::jsonb)
      into v_met,v_rows from together t join public.players p on p.id=t.player_id
      left join public.player_skill_ratings r on r.player_id=p.id and r.evaluator_user_id=(select auth.uid());
  end if;
  return jsonb_build_object('linked_player_id',v_player,'profile_linked',v_player is not null,'season_id',v_season,
    'season_tournaments',v_total,'season_attended',v_present,'season_presence_percent',case when v_total>0 then round(v_present*100.0/v_total) else 0 end,
    'season_match_rating',v_match_rating,
    'players_met',v_met,'players_rated',v_rated,'players_unrated',coalesce((select count(*) from jsonb_array_elements(v_rows) as x(value) where coalesce((x.value->>'rated')::boolean,false)=false),0),
    'teammates',v_rows);
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_workspace_swe_player_ratings_v1(p_workspace_id uuid)
 RETURNS TABLE(player_id uuid, academy_avg_5 numeric, match_avg_10 numeric, swe_avg_10 numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
begin
  if not (private.is_workspace_admin(p_workspace_id) or private.is_workspace_coorganizer(p_workspace_id)) then raise exception 'Accès refusé'; end if;
  return query
  with local_players as (
    select p.id,p.global_player_id from public.players p where p.workspace_id=p_workspace_id and p.active=true
  ), academy as (
    select lp.id player_id, avg(r.rating)::numeric academy_avg
    from local_players lp
    join public.players px on coalesce(px.global_player_id,px.id)=coalesce(lp.global_player_id,lp.id)
    join public.player_skill_ratings r on r.player_id=px.id
    group by lp.id
  ), perf as (
    select a.player_id,
      avg(case when a.rating_version=2 then private.swe_match_grade_clean_v2(own_score,opp_score,goals,assists,csc,a.is_keeper) else least(10::numeric,
        case
          when own_score>opp_score and own_score-opp_score>2 then 7
          when own_score>opp_score then 6
          when own_score=opp_score then 5
          when opp_score-own_score between 1 and 2 then 4
          when opp_score-own_score between 3 and 5 then 3
          else 2
        end
        + goals::numeric + assists::numeric*0.5
      ) end)::numeric match_avg
    from (
      select m.id match_id,mpa.player_id,mpa.team_id,m.rating_version,(case when mpa.team_id=m.home_team_id then m.home_goalkeeper_id else m.away_goalkeeper_id end = mpa.player_id) is_keeper, (select count(*) from public.goals g where g.match_id=m.id and g.scorer_player_id=mpa.player_id and coalesce(g.is_own_goal,false)) csc,
        case when mpa.team_id=m.home_team_id then coalesce(m.home_score,0) else coalesce(m.away_score,0) end own_score,
        case when mpa.team_id=m.home_team_id then coalesce(m.away_score,0) else coalesce(m.home_score,0) end opp_score,
        (select count(*) from public.goals g where g.match_id=m.id and g.scorer_player_id=mpa.player_id and coalesce(g.is_own_goal,false)=false) goals,
        (select count(*) from public.goals g where g.match_id=m.id and g.assister_player_id=mpa.player_id) assists
      from public.match_player_assignments mpa
      join public.matches m on m.id=mpa.match_id
      join public.tournaments t on t.id=m.tournament_id
      where t.workspace_id=p_workspace_id and mpa.team_id is not null and (m.rating_version=1 or (m.status='finished' and mpa.team_id in(m.home_team_id,m.away_team_id)))
    ) a
    group by a.player_id
  )
  select lp.id,
    round(ac.academy_avg,2),
    round(pf.match_avg,2),
    round(case when ac.academy_avg is not null and pf.match_avg is not null then (ac.academy_avg*2)*0.70 + pf.match_avg*0.30 when ac.academy_avg is not null then ac.academy_avg*2 when pf.match_avg is not null then pf.match_avg else null end,2)
  from local_players lp
  left join academy ac on ac.player_id=lp.id
  left join perf pf on pf.player_id=lp.id;
end $function$;
