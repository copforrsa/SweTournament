-- Grading policy v2, immutable per tournament/match. Historical data is not re-rated.
alter table public.tournaments add column rating_version smallint not null default 1 check(rating_version in(1,2));
alter table public.matches add column rating_version smallint not null default 1 check(rating_version in(1,2)), add column rating_actions jsonb not null default '{}'::jsonb check(jsonb_typeof(rating_actions)='object'), add column home_goalkeeper_id uuid, add column away_goalkeeper_id uuid;
update public.tournaments t set rating_version=2 where t.tournament_date>=date '2026-12-27' and t.format is distinct from 'league' and t.status='draft' and not exists(select 1 from public.matches m where m.tournament_id=t.id);
create function private.swe_tournament_rating_version_v2() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
 new.rating_version:=case when new.tournament_date>=date '2026-12-27' and new.format is distinct from 'league' then 2 else 1 end;
 elsif new.rating_version is distinct from old.rating_version then raise exception 'Le barème du tournoi est verrouillé'; end if;
 return new;
end $$;
create trigger swe_tournament_rating_version_v2 before insert or update of rating_version on public.tournaments for each row execute function private.swe_tournament_rating_version_v2();
create function private.swe_match_rating_guard_v2() returns trigger language plpgsql set search_path='' as $$
declare v record; parent_version smallint; pid uuid;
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
 if new.home_goalkeeper_id is distinct from old.home_goalkeeper_id and new.home_goalkeeper_id is not null and not exists(select 1 from public.match_player_assignments where match_id=new.id and team_id=new.home_team_id and player_id=new.home_goalkeeper_id) then raise exception 'Gardien non affecté à cette équipe';end if;
 if new.away_goalkeeper_id is distinct from old.away_goalkeeper_id and new.away_goalkeeper_id is not null and not exists(select 1 from public.match_player_assignments where match_id=new.id and team_id=new.away_team_id and player_id=new.away_goalkeeper_id) then raise exception 'Gardien non affecté à cette équipe';end if;
 for v in select key,value from jsonb_each(new.rating_actions) where value is distinct from old.rating_actions->key loop
  pid:=v.key::uuid;
  if jsonb_typeof(v.value)<>'object' or v.value - 'saves' - 'defense'<>'{}'::jsonb or coalesce(v.value->>'saves','0') !~ '^[0-9]{1,2}$' or coalesce(v.value->>'defense','0') !~ '^[0-9]{1,2}$' then raise exception 'Action invalide';end if;
  if not exists(select 1 from public.match_player_assignments where match_id=new.id and player_id=pid and team_id in(new.home_team_id,new.away_team_id)) then raise exception 'Joueur non affecté au match';end if;
 end loop;
 return new;
end $$;
create trigger swe_match_rating_guard_v2 before insert or update of rating_version,rating_actions,home_goalkeeper_id,away_goalkeeper_id,tournament_id on public.matches for each row execute function private.swe_match_rating_guard_v2();
create function public.swe_record_rating_action_v2(p_match_id uuid,p_player_id uuid,p_kind text,p_delta integer) returns jsonb language plpgsql security invoker set search_path='' as $$
declare m public.matches; a jsonb; n int;
begin
 if p_kind not in ('saves','defense') or p_delta not in (-1,1) then raise exception 'Action invalide';end if;
 select * into m from public.matches where id=p_match_id for update;
 if not found or m.rating_version<>2 then raise exception 'Match indisponible';end if;
 if not exists(select 1 from public.match_player_assignments where match_id=m.id and player_id=p_player_id and team_id in(m.home_team_id,m.away_team_id)) then raise exception 'Joueur absent du match';end if;
 a:=coalesce(m.rating_actions->p_player_id::text,'{"saves":0,"defense":0}'::jsonb);n:=greatest(0,least(99,coalesce((a->>p_kind)::int,0)+p_delta));
 a:=jsonb_set(a,array[p_kind],to_jsonb(n),true);
 update public.matches set rating_actions=jsonb_set(m.rating_actions,array[p_player_id::text],a,true) where id=m.id returning * into m;
 if not found then raise exception 'Action non enregistrée';end if;return m.rating_actions;
end $$;
revoke all on function public.swe_record_rating_action_v2(uuid,uuid,text,integer) from public,anon;
grant execute on function public.swe_record_rating_action_v2(uuid,uuid,text,integer) to authenticated;
create function private.swe_match_grade_v2(own_score integer,opp_score integer,g bigint,a bigint,c bigint,actions jsonb) returns numeric language sql immutable set search_path='' as $$
 select greatest(0,least(10,5+case when own_score>opp_score then 1 when own_score=opp_score then .5 else 0 end+
 case opp_score when 0 then 1 when 1 then .5 when 2 then .25 else 0 end+
 least(3,.75*g+.5*a+.75*coalesce((actions->>'saves')::int,0)+.75*coalesce((actions->>'defense')::int,0))-.5*c))
$$;
create function private.swe_tournament_mvp_v2(p_tournament_id uuid)
returns table(player_id uuid,name text,avg_rating numeric,matches bigint,goals bigint,assists bigint)
language plpgsql stable set search_path='' as $$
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
  private.swe_match_grade_v2(case when a.team_id=m.home_team_id then m.home_score else m.away_score end,case when a.team_id=m.home_team_id then m.away_score else m.home_score end,e.g,e.s,e.c,m.rating_actions->a.player_id::text) grade,e.g,e.s
 from appearances a join games m on m.id=a.match_id join public.players p on p.id=a.player_id join team_games tg on tg.team_id=a.team_id
 cross join lateral(select count(*) filter(where g.scorer_player_id=a.player_id and not coalesce(g.is_own_goal,false)) g,count(*) filter(where g.assister_player_id=a.player_id) s,count(*) filter(where g.scorer_player_id=a.player_id and coalesce(g.is_own_goal,false)) c from public.goals g where g.match_id=m.id) e
 )
 select x.player_id,x.name,avg(x.grade),count(*),sum(x.g)::bigint,sum(x.s)::bigint from played x group by x.player_id,x.name having count(*)*2>=max(x.n)
 order by avg(x.grade) desc,sum(x.g) desc,sum(x.s) desc,count(*) desc,x.name collate "fr-x-icu",x.player_id;
end $$;
revoke all on function private.swe_tournament_mvp_v2(uuid),private.swe_match_grade_v2(integer,integer,bigint,bigint,bigint,jsonb),private.swe_match_rating_guard_v2(),private.swe_tournament_rating_version_v2() from public,anon,authenticated;
CREATE OR REPLACE FUNCTION private.swe_season_mvp_v1(p_season_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with eligible as (
 select t.id,t.name,t.tournament_date from public.tournaments t join public.seasons s on s.id=t.season_id and s.workspace_id=t.workspace_id
 where s.id=p_season_id and t.status='finished' and t.format<>'league' and t.teams_published_at is not null
 and coalesce(t.rotation_state->>'completion_reason','')<>'interrupted_no_winner'
), winners as (
 select t.id tournament_id,coalesce(t.name,'SWÉ du '||to_char(t.tournament_date,'DD/MM/YYYY')) tournament,t.tournament_date,w.*
 from eligible t cross join lateral (select * from private.swe_tournament_mvp_v2(t.id) limit 1) w
), totals as (
 select player_id,name,count(*) mvp_count,jsonb_agg(jsonb_build_object('tournament_id',tournament_id,'tournament',tournament,'date',tournament_date,'average',round(avg_rating,2)) order by tournament_date) titles
 from winners group by player_id,name
)
select jsonb_build_object('season_id',p_season_id,'eligible_tournaments',(select count(*) from eligible),'rated_tournaments',(select count(*) from winners),
 'players',coalesce((select jsonb_agg(to_jsonb(totals) order by mvp_count desc,name collate "fr-x-icu",player_id) from totals),'[]'::jsonb))
$function$
;
CREATE OR REPLACE FUNCTION private.swe_previous_mvp_v1(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with previous as (
 select t.* from public.tournaments current_t join public.tournaments t on t.workspace_id=current_t.workspace_id and t.tournament_date<current_t.tournament_date
 where current_t.id=p_tournament_id and t.status='finished' and t.format<>'league' and t.teams_published_at is not null
 order by t.tournament_date desc,t.created_at desc,t.id desc limit 1
 )
 select jsonb_build_object('player_id',w.player_id,'name',w.name,'date',t.tournament_date,'average',round(w.avg_rating,2),'tournament_id',t.id)
 from previous t cross join lateral (select * from private.swe_tournament_mvp_v2(t.id) limit 1) w
 where coalesce(t.rotation_state->>'completion_reason','')<>'interrupted_no_winner'
 and exists(select 1 from public.workspace_entitlements e where e.workspace_id=t.workspace_id and e.top_player_enabled and e.match_ratings_enabled)
$function$
;
CREATE OR REPLACE FUNCTION private.swe_recent_match_ratings103(p_workspace uuid, p_before date, p_ids uuid[])
 RETURNS TABLE(pid uuid, rating numeric, games bigint, swes bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 WITH appearances AS (
  SELECT DISTINCT ON(a.player_id,m.id) a.player_id,m.id match_id,t.id tournament_id,t.tournament_date,t.created_at,
   CASE WHEN a.team_id=m.home_team_id THEN m.home_score-m.away_score ELSE m.away_score-m.home_score END difference,m.rating_version,m.rating_actions,case when a.team_id=m.home_team_id then m.home_score else m.away_score end own_score,case when a.team_id=m.home_team_id then m.away_score else m.home_score end opp_score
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
    case when a.rating_version=2 then private.swe_match_grade_v2(a.own_score,a.opp_score,count(g.id) filter(where g.scorer_player_id=a.player_id and not coalesce(g.is_own_goal,false)),count(g.id) filter(where g.assister_player_id=a.player_id),count(g.id) filter(where g.scorer_player_id=a.player_id and coalesce(g.is_own_goal,false)),a.rating_actions->a.player_id::text) else greatest(0,least(10,(CASE WHEN a.difference>2 THEN 7 WHEN a.difference>0 THEN 6 WHEN a.difference=0 THEN 5 WHEN a.difference>=-2 THEN 4 WHEN a.difference>=-5 THEN 3 ELSE 2 END)
      +count(g.id) FILTER(WHERE g.scorer_player_id=a.player_id AND coalesce(g.is_own_goal,false)=false)
      +0.5*count(g.id) FILTER(WHERE g.assister_player_id=a.player_id)
      -count(g.id) FILTER(WHERE g.scorer_player_id=a.player_id AND coalesce(g.is_own_goal,false)=true))) end AS grade
  FROM ranked a LEFT JOIN public.goals g ON g.match_id=a.match_id AND (g.scorer_player_id=a.player_id OR g.assister_player_id=a.player_id)
  WHERE a.recency<=3
  GROUP BY a.player_id,a.tournament_id,a.match_id,a.difference,a.rating_version,a.rating_actions,a.own_score,a.opp_score
 )
 SELECT player_id,round(avg(grade),1),count(*),count(DISTINCT tournament_id)
 FROM graded GROUP BY player_id
$function$
;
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
      avg(case when a.rating_version=2 then private.swe_match_grade_v2(own_score,opp_score,goals,assists,csc,a.rating_actions->a.player_id::text) else least(10::numeric,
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
      select m.id match_id,mpa.player_id,mpa.team_id,m.rating_version,m.rating_actions, (select count(*) from public.goals g where g.match_id=m.id and g.scorer_player_id=mpa.player_id and coalesce(g.is_own_goal,false)) csc,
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
end $function$
;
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
      select case when m.rating_version=2 then private.swe_match_grade_v2(case when a.team_id=m.home_team_id then m.home_score else m.away_score end,case when a.team_id=m.home_team_id then m.away_score else m.home_score end,(select count(*) from public.goals g where g.match_id=m.id and g.scorer_player_id=v_player and not coalesce(g.is_own_goal,false)),(select count(*) from public.goals g where g.match_id=m.id and g.assister_player_id=v_player),(select count(*) from public.goals g where g.match_id=m.id and g.scorer_player_id=v_player and coalesce(g.is_own_goal,false)),m.rating_actions->v_player::text) else least(10::numeric,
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
$function$
;
CREATE OR REPLACE FUNCTION public.get_public_live_tournament_v1(p_token uuid, p_tournament_id uuid, p_revision text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tour public.tournaments;
  review_enabled boolean;
  mvp_enabled boolean;
  snapshot jsonb;
  revision text;
begin
  select t.* into tour from public.tournaments t join public.workspaces w on w.id=t.workspace_id
    where t.id=p_tournament_id and w.public_enabled and w.public_token=p_token;
  if not found then return null; end if;
  review_enabled:=public.team_review_entitled(tour.workspace_id);
  select coalesce(e.player_ratings_enabled,false) and coalesce(e.top_player_enabled,false) into mvp_enabled from public.workspace_entitlements e where e.workspace_id=tour.workspace_id;
  mvp_enabled:=coalesce(mvp_enabled,false);
  if review_enabled and tour.team_review_status='pending' and not tour.draw_room_first_enabled then
    perform public.finalize_tournament_team_review(tour.id);
    select * into tour from public.tournaments where id=p_tournament_id;
  end if;
  with visible_teams as materialized (
    select t.* from public.teams t where t.tournament_id=tour.id and tour.teams_published_at is not null
  ), members as materialized (
    select r.* from public.team_players r join visible_teams t on t.id=r.team_id
  ), team_stats as (
    select t.id,t.tournament_id,t.name,t.color,t.created_at,count(r.player_id) as members,
      coalesce(avg(case when p.is_group_member=false then 2.5 else coalesce(r.rating_at_join,public.get_effective_player_rating(p.id)) end),0) as score,
      (private.team_coorganizer_rating_summary(t.id)->>'score')::numeric as coorg_team_score
    from visible_teams t left join members r on r.team_id=t.id left join public.players p on p.id=r.player_id
    group by t.id,t.tournament_id,t.name,t.color,t.created_at
  ), games as materialized (
    select m.id,m.tournament_id,m.home_team_id,m.away_team_id,m.match_order,m.status,m.home_score,m.away_score,
      m.started_at,m.finished_at,m.pitch,m.round_label,m.rotation_role,m.tie_break_winner_team_id,m.competition_type,m.format_stage,m.format_slot,m.rating_version,m.rating_actions,m.home_goalkeeper_id,m.away_goalkeeper_id
    from public.matches m where m.tournament_id=tour.id and tour.teams_published_at is not null
  ), events as materialized (
    select g.id,g.match_id,g.team_id,g.scorer_player_id,g.assister_player_id,g.is_own_goal,g.created_at
    from public.goals g join games m on m.id=g.match_id
  ), assignments as materialized (
    select a.match_id,a.player_id,a.team_id from public.match_player_assignments a join games m on m.id=a.match_id
    where mvp_enabled and (m.status='finished' or (tour.status='finished' and tour.tournament_date=date '2026-08-30' and m.home_score+m.away_score>0 and (select count(*) from events g where g.match_id=m.id)=m.home_score+m.away_score)) and a.team_id in(m.home_team_id,m.away_team_id)
  ), registered as materialized (
    select r.tournament_id,r.player_id,r.present,r.is_substitute,r.registration_status from public.tournament_players r where r.tournament_id=tour.id
  ), displayed_players as (
    select player_id from members union select player_id from registered
    union select scorer_player_id from events union select assister_player_id from events union select player_id from assignments
  )
  select jsonb_build_object(
    'mvp_enabled',mvp_enabled,
    'match_player_assignments',coalesce((select jsonb_agg(to_jsonb(a) order by a.match_id,a.player_id,a.team_id) from assignments a),'[]'::jsonb),
    'tournaments',jsonb_build_array(jsonb_build_object('id',tour.id,'name',tour.name,'status',tour.status,'format',tour.format,
      'rating_version',tour.rating_version,'tournament_date',tour.tournament_date,'rotation_mode',tour.rotation_mode,'king_pitch_id',tour.king_pitch_id,'teams_published_at',tour.teams_published_at,'rotation_state',case when tour.teams_published_at is not null then tour.rotation_state else null end)),
    'teams',coalesce((select jsonb_agg(jsonb_build_object('id',id,'tournament_id',tournament_id,'name',name,'color',color,
      'team_score',round(score,2),'coorg_team_score',coorg_team_score,'mention',case when members=0 then 'À composer'
        when score>=4.25 then 'Excellent' when score>=3.50 then 'Très solide' when score>=2.75 then 'Solide'
        when score>=2.00 then 'Équilibrée' else 'À renforcer' end) order by created_at,id) from team_stats),'[]'::jsonb),
    'team_players',coalesce((select jsonb_agg(jsonb_build_object('team_id',r.team_id,'player_id',r.player_id) order by r.team_id,r.player_id) from members r),'[]'::jsonb),
    'players',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'is_group_member',p.is_group_member) order by p.id)
      from public.players p join displayed_players x on x.player_id=p.id where p.workspace_id=tour.workspace_id),'[]'::jsonb),
    'tournament_players',coalesce((select jsonb_agg(to_jsonb(r) order by r.player_id) from registered r),'[]'::jsonb),
    'matches',coalesce((select jsonb_agg(to_jsonb(m) order by m.match_order,m.id) from games m),'[]'::jsonb),
    'goals',coalesce((select jsonb_agg(to_jsonb(g) order by g.created_at,g.id) from events g),'[]'::jsonb)
  ) into snapshot;
  revision:=md5(snapshot::text);
  if revision=p_revision then return jsonb_build_object('revision',revision); end if;
  return jsonb_build_object('revision',revision,'snapshot',snapshot);
end;
$function$
;
