-- Rebuild the archived grade and its underlying match list from the scored sheets.
create temporary table wrapped_s1_match_grades on commit drop as
with season as (
 select id,workspace_id,starts_on,ends_on from public.seasons where id='90968c8a-4d66-40d3-9b42-386ce96b54e0'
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
 group by a.player_id,a.match_id,m.tournament_name,m.tournament_id,m.tournament_date,m.match_order,a.team_id,m.home_team_id,m.home_score,m.away_score
), grades as materialized (
 select *,greatest(0,least(10,case when margin>=3 then 7 when margin>=1 then 6 when margin=0 then 5 when margin>=-2 then 4 when margin>=-5 then 3 else 2 end+scored+0.5*assists-own_goals)) as rating from performance
)
select * from grades;

create unique index on wrapped_s1_match_grades(player_id,match_id);

do $$
declare sid constant uuid:='90968c8a-4d66-40d3-9b42-386ce96b54e0';
begin
 perform 1 from public.swe_wrapped_preview where season_id=sid order by player_id for update;
 if (select count(*) from wrapped_s1_match_grades where tournament_date='2026-11-29')<>113 or
    (select count(distinct player_id) from wrapped_s1_match_grades where tournament_date='2026-11-29')<>27 then raise exception 'Unexpected final tournament sheets'; end if;
 if exists(select from wrapped_s1_match_grades g where not exists(select from public.swe_wrapped_preview v where v.season_id=sid and v.player_id=g.player_id)) then raise exception 'Missing archive'; end if;
 -- A historical line must be identifiable before updating its fields.
 if exists(select from public.swe_wrapped_preview v cross join lateral jsonb_array_elements(v.payload->'history') h
  where v.season_id=sid and not exists(select from wrapped_s1_match_grades g where g.player_id=v.player_id and g.tournament_date=(h->>'date')::date and g.match_order=(h->>'match')::int)) then raise exception 'Unmatched archived match'; end if;
end $$;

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
 from public.swe_wrapped_preview v join totals t on t.player_id=v.player_id where v.season_id='90968c8a-4d66-40d3-9b42-386ce96b54e0'
)
update public.swe_wrapped_preview v set payload=c.payload from corrected c where v.player_id=c.player_id
 and v.season_id='90968c8a-4d66-40d3-9b42-386ce96b54e0' and v.payload is distinct from c.payload;

-- Complete the corresponding tournament/team entries; use the existing Wrapped
-- standings rules (Conquête finalists, then points, difference and goals scored).
with fixtures as (
 select m.* from (select distinct tournament_id,match_id from wrapped_s1_match_grades
   where tournament_date in(date '2026-11-08',date '2026-11-29')) g join public.matches m on m.id=g.match_id
), sides as (
 select m.id match_id,m.tournament_id,m.rotation_role,m.pitch,m.format_stage,m.round_label,m.tie_break_winner_team_id,
  x.team_id,x.gf,x.ga,t.name tournament,t.tournament_date,t.rotation_mode,t.format
 from fixtures m join public.tournaments t on t.id=m.tournament_id cross join lateral
 (values(m.home_team_id,m.home_score,m.away_score),(m.away_team_id,m.away_score,m.home_score)) x(team_id,gf,ga)
), teams as (
 select s.tournament_id,s.tournament,s.tournament_date,tm.id team_id,tm.name team,count(*) played,sum(s.gf) gf,sum(s.ga) ga,
   sum(case when s.gf>s.ga then case when (s.format='king_of_pitch' or s.rotation_mode='king_of_pitch') and (s.rotation_role='king' or lower(trim(s.pitch))='carrefour') then 4 else 3 end when s.gf=s.ga then 1 else 0 end) pts,
   min(case when s.format_stage='final' then case when s.gf>s.ga or (s.gf=s.ga and s.tie_break_winner_team_id=s.team_id) then 1 else 2 end else 999 end) priority
 from sides s join public.teams tm on tm.id=s.team_id group by s.tournament_id,s.tournament,s.tournament_date,tm.id,tm.name
), ranked as (
 select *,row_number() over(partition by tournament_id order by priority,pts desc,gf-ga desc,gf desc,team,team_id) place,count(*) over(partition by tournament_id) teams from teams
), participations as (
 select distinct player_id,tournament_id,team_id from wrapped_s1_match_grades where tournament_date=date '2026-11-29'
 or (tournament_date=date '2026-11-08' and player_id='88c9e867-716d-4584-91ff-dd25d3416eb5')
), missing as (
 select g.player_id,r.tournament_date,r.team_id,jsonb_build_object('team',r.team,'team_id',r.team_id,'tournament',r.tournament,
   'tournament_id',r.tournament_id,'tournament_date',r.tournament_date,'place',r.place,'teams',r.teams,'gf',r.gf,'ga',r.ga,'played',r.played,
   'roster',(select jsonb_agg(p.name order by p.name,p.id) from public.team_players tp join public.players p on p.id=tp.player_id where tp.team_id=r.team_id)) entry
 from participations g join ranked r using(tournament_id,team_id) join public.swe_wrapped_preview v on v.player_id=g.player_id and v.season_id='90968c8a-4d66-40d3-9b42-386ce96b54e0'
 where not exists(select from jsonb_array_elements(v.payload->'tournament_history') h where h->>'tournament_id'=r.tournament_id::text and h->>'team_id'=r.team_id::text)
), added as (
 select player_id,jsonb_agg(entry order by tournament_date,team_id) entries from missing group by player_id
)
update public.swe_wrapped_preview v set payload=jsonb_set(v.payload,'{tournament_history}',coalesce(v.payload->'tournament_history','[]')||a.entries)
from added a where v.player_id=a.player_id and v.season_id='90968c8a-4d66-40d3-9b42-386ce96b54e0';
do $$
declare sid constant uuid:='90968c8a-4d66-40d3-9b42-386ce96b54e0';
begin
 if exists(select from public.swe_wrapped_preview v left join lateral
  (select round(avg(g.rating),2) avg_grade,count(*) n from wrapped_s1_match_grades g where g.player_id=v.player_id) g on true
  where v.season_id=sid and ((v.payload->>'avg_rating')::numeric is distinct from g.avg_grade
    or jsonb_array_length(coalesce(v.payload->'history','[]'))<>g.n)) then raise exception 'Archived ratings or match counts disagree'; end if;
 if (select count(*) from public.swe_wrapped_preview v cross join lateral jsonb_array_elements(v.payload->'history') h
  where v.season_id=sid and h->>'date'='2026-11-29')<>113 then raise exception 'Incomplete November 29 history'; end if;
end $$;
