-- Correct the match sheets reported by the Bleus for the season finale.
create temporary table bleus_finale on commit drop as
select t.id tournament_id, s.id season_id, b.id team_id,
       f.id forssa, c.id cedric
from public.tournaments t
join public.workspaces w on w.id=t.workspace_id and w.name='Tournoi du dimanche'
join public.seasons s on s.workspace_id=w.id and t.tournament_date between s.starts_on and s.ends_on
join public.teams b on b.tournament_id=t.id and b.name='Bleus'
join public.players f on f.workspace_id=w.id and f.name='Forssa'
join public.players c on c.workspace_id=w.id and c.name='Cédric'
where t.tournament_date=date '2026-11-29' and t.name='Tournoi de fin de saison'
  and t.format='conquest' and t.status='finished' and (t.season_id=s.id or t.season_id is null);

do $repair$
declare
 ctx record; orders int[]; scores jsonb;
begin
 if not exists(select from bleus_finale) then return; end if;
 select * into strict ctx from bleus_finale;
 perform 1 from public.matches where tournament_id=ctx.tournament_id and ctx.team_id in(home_team_id,away_team_id)
 order by id for update;
 select array_agg(match_order order by match_order),jsonb_object_agg(id,jsonb_build_array(home_score,away_score,status))
 into orders,scores from public.matches
 where tournament_id=ctx.tournament_id and ctx.team_id in(home_team_id,away_team_id) and status='finished';
 if orders is distinct from array[3,5,7,9] then raise exception 'Unexpected Bleus schedule'; end if;
 if (select count(*) from public.swe_wrapped_preview where season_id=ctx.season_id and player_id in(ctx.forssa,ctx.cedric))<>2
 then raise exception 'Both season archives are required'; end if;
 -- The interactive scorer guard requires a signed-in scorekeeper. Keep the
 -- archived correction exclusive and restore that trigger in the same transaction.
 lock table public.match_player_assignments in access exclusive mode;
 if not exists(select from pg_trigger where tgrelid='public.match_player_assignments'::regclass
  and tgname='trg_guard_match_assignment_player_available' and tgenabled='O') then raise exception 'Unexpected assignment guard'; end if;
 alter table public.match_player_assignments disable trigger trg_guard_match_assignment_player_available;
 update public.match_player_assignments a set player_id=ctx.cedric
 from public.matches m where m.id=a.match_id and m.tournament_id=ctx.tournament_id and m.match_order in(3,5)
 and a.team_id=ctx.team_id and a.player_id=ctx.forssa;
 update public.match_player_assignments a set team_id=case when a.player_id=ctx.forssa then ctx.team_id end
 from public.matches m where m.id=a.match_id and m.tournament_id=ctx.tournament_id and m.match_order in(7,9)
 and a.player_id in(ctx.forssa,ctx.cedric) and (a.team_id is null or a.team_id=ctx.team_id)
 and a.team_id is distinct from case when a.player_id=ctx.forssa then ctx.team_id end;
 alter table public.match_player_assignments enable trigger trg_guard_match_assignment_player_available;

 update public.matches m set substitutions=coalesce((
  select jsonb_agg(e order by ord) from jsonb_array_elements(m.substitutions) with ordinality item(e,ord)
  where not (e @> jsonb_build_object('team_id',ctx.team_id,'in_id',ctx.cedric,'out_id',ctx.forssa))
 ),'[]'::jsonb)
 where m.tournament_id=ctx.tournament_id and m.match_order in(7,9) and
 m.substitutions @> jsonb_build_array(jsonb_build_object('team_id',ctx.team_id,'in_id',ctx.cedric,'out_id',ctx.forssa));

 -- Forssa did not play this match. The scorer and the goal itself are confirmed.
 update public.goals g set assister_player_id=null, assist_decided=false
 from public.matches m,public.players scorer where m.id=g.match_id and m.tournament_id=ctx.tournament_id
 and m.match_order=3 and g.team_id=ctx.team_id and g.scorer_player_id=scorer.id and scorer.name='Andy'
 and g.assister_player_id=ctx.forssa;
 if scores is distinct from (select jsonb_object_agg(id,jsonb_build_array(home_score,away_score,status)) from public.matches
  where tournament_id=ctx.tournament_id and ctx.team_id in(home_team_id,away_team_id)) then raise exception 'Unexpected change to a result'; end if;
end $repair$;

-- Recalculate both archives with the same match grading rules as the season rebuild.
create temporary table wrapped_s1_match_grades on commit drop as
with season as (
 select id,workspace_id,starts_on,ends_on from public.seasons where id in(select season_id from bleus_finale)
), games as materialized (
 select m.*,t.tournament_date,t.name as tournament_name from public.matches m join public.tournaments t on t.id=m.tournament_id
 join season s on s.workspace_id=t.workspace_id
 where t.format<>'league' and (t.season_id=s.id or t.season_id is null and t.tournament_date between s.starts_on and s.ends_on)
 and (m.status='finished' or m.finished_at is not null or (t.status='finished' and (m.started_at is not null or m.status in ('live','playing') or m.home_score>0 or m.away_score>0 or exists(select 1 from public.goals g where g.match_id=m.id))))
), appearances as (
 select m.id as match_id,a.team_id,a.player_id,1 priority from games m join public.match_player_assignments a on a.match_id=m.id and a.team_id in(m.home_team_id,m.away_team_id)
 union all
 select m.id,(sub->>'team_id')::uuid,player::uuid,2 from games m cross join lateral jsonb_array_elements(coalesce(m.substitutions,'[]'::jsonb)) sub cross join lateral unnest(array[sub->>'in_id',sub->>'out_id']) player where player is not null and (sub->>'team_id')::uuid in(m.home_team_id,m.away_team_id)
 union all
 select m.id,tp.team_id,tp.player_id,3 from games m join public.team_players tp on tp.team_id in(m.home_team_id,m.away_team_id) where not exists(select 1 from public.match_player_assignments a where a.match_id=m.id)
), lineup as (
 select distinct on(match_id,player_id) match_id,player_id,team_id from appearances order by match_id,player_id,priority,team_id
), performance as (
 select a.player_id,a.team_id,a.match_id,m.tournament_id,m.tournament_name,m.tournament_date,m.match_order,
 case a.team_id when m.home_team_id then m.home_score else m.away_score end gf,
 case a.team_id when m.home_team_id then m.away_score else m.home_score end ga,
 case a.team_id when m.home_team_id then m.home_score-m.away_score else m.away_score-m.home_score end as margin,
 count(g.id)filter(where not coalesce(g.is_own_goal,false) and g.scorer_player_id=a.player_id) as scored,
 count(g.id)filter(where g.assister_player_id=a.player_id) as assists,count(g.id)filter(where g.is_own_goal and g.scorer_player_id=a.player_id) as own_goals
 from lineup a join games m on m.id=a.match_id join public.players p on p.id=a.player_id and p.workspace_id=(select workspace_id from season) left join public.goals g on g.match_id=m.id
 where a.player_id in (select forssa from bleus_finale union all select cedric from bleus_finale)
 group by a.player_id,a.match_id,m.tournament_name,m.tournament_id,m.tournament_date,m.match_order,a.team_id,m.home_team_id,m.home_score,m.away_score
), grades as materialized (
 select *,greatest(0,least(10,case when margin>=3 then 7 when margin>=1 then 6 when margin=0 then 5 when margin>=-2 then 4 when margin>=-5 then 3 else 2 end+scored+0.5*assists-own_goals)) as rating from performance
)
select * from grades;

create unique index on wrapped_s1_match_grades(player_id,match_id);

with totals as (
 select player_id,count(*) matches,count(*) filter(where gf>ga) wins,count(*) filter(where gf=ga) draws,
   round(avg(rating),2) average,count(distinct tournament_id) played_tournaments,min(tournament_date) first_date,max(tournament_date) last_date,
   jsonb_agg(jsonb_build_object('date',tournament_date,'tournament',tournament_name,'match',match_order,
     'gf',gf,'ga',ga,'goals',scored,'assists',assists,'rating',rating) order by tournament_date,tournament_id,match_order,match_id) history
 from wrapped_s1_match_grades group by player_id
), corrected as (
 select v.player_id,v.payload || jsonb_build_object('matches',t.matches,'wins',t.wins,'draws',t.draws,'avg_rating',t.average,'history',t.history,
  'first_date',least((v.payload->>'first_date')::date,t.first_date),'last_date',greatest((v.payload->>'last_date')::date,t.last_date),
  'participations',greatest((v.payload->>'participations')::int,t.played_tournaments)) payload
 from public.swe_wrapped_preview v join totals t on t.player_id=v.player_id where v.season_id in(select season_id from bleus_finale)
)
update public.swe_wrapped_preview v set payload=c.payload from corrected c where v.player_id=c.player_id
 and v.season_id in(select season_id from bleus_finale) and v.payload is distinct from c.payload;

do $verify$
declare ctx record; who record; actual int[];
begin
 if not exists(select from bleus_finale) then return; end if;
 select * into strict ctx from bleus_finale;
 for who in select * from (values(ctx.forssa,array[7,9]),(ctx.cedric,array[3,5])) x(pid,expected) loop
  select array_agg(match_order order by match_order) into actual from wrapped_s1_match_grades
   where tournament_id=ctx.tournament_id and player_id=who.pid;
  if actual is distinct from who.expected then raise exception 'Unexpected finale appearances'; end if;
  if not exists(select from public.swe_wrapped_preview v
    where v.season_id=ctx.season_id and v.player_id=who.pid
    and (select array_agg((h->>'match')::int order by (h->>'match')::int) from jsonb_array_elements(v.payload->'history') h
       where h->>'date'='2026-11-29')=who.expected
    and (v.payload->>'matches')::int=(select count(*) from wrapped_s1_match_grades where player_id=who.pid)
    and (v.payload->>'avg_rating')::numeric=(select round(avg(rating),2) from wrapped_s1_match_grades where player_id=who.pid)
  ) then raise exception 'Season archive differs from the match sheets'; end if;
 end loop;
end $verify$;
