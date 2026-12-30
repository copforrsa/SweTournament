-- Read-only player history. All identity/scope checks happen on the server.
create or replace function private.swe_my_tournament_history_v143()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  perform private.require_player_account_access_v4469();
  with mine as materialized (
    select p.id,p.workspace_id from public.players p join public.global_player_profiles gp on gp.id=p.global_player_id
    where gp.user_id=auth.uid()
  ), events as materialized (
    select t.id,t.workspace_id,t.season_id,t.name,t.tournament_date,t.start_time,t.venue,t.status,t.format,t.rating_version,t.teams_published_at,t.expired81,
      coalesce(t.rotation_state->>'completion_reason','') completion_reason,w.name workspace_name,
      coalesce(e.match_ratings_enabled,false) notes_enabled,coalesce(e.top_player_enabled and e.match_ratings_enabled,false) awards_enabled
    from public.tournaments t join public.workspaces w on w.id=t.workspace_id
    left join public.workspace_entitlements e on e.workspace_id=w.id
    where t.format<>'league' and exists (
      select 1 from mine p where p.workspace_id=t.workspace_id and (
        exists(select 1 from public.tournament_players tp where tp.tournament_id=t.id and tp.player_id=p.id and tp.registration_status='confirmed')
        or exists(select 1 from public.team_players tp join public.teams tm on tm.id=tp.team_id where tm.tournament_id=t.id and tp.player_id=p.id and t.teams_published_at is not null)
        or exists(select 1 from public.match_player_assignments a join public.matches m on m.id=a.match_id where m.tournament_id=t.id and a.player_id=p.id and m.status='finished' and t.teams_published_at is not null)
      )
    )
  ), snapshots as (
    select t.tournament_date,t.start_time,t.id,
    jsonb_build_object(
      'tournament',jsonb_build_object('id',t.id,'name',t.name,'tournament_date',t.tournament_date,'start_time',t.start_time,'venue',t.venue,'workspace_name',t.workspace_name,'season_id',t.season_id,'status',t.status,'format',t.format,'rating_version',t.rating_version,'teams_published_at',t.teams_published_at,'expired81',t.expired81,'rotation_state',jsonb_build_object('completion_reason',t.completion_reason)),
      'my_player_ids',coalesce((select jsonb_agg(p.id) from mine p where p.workspace_id=t.workspace_id),'[]'::jsonb),
      'notes_enabled',t.notes_enabled,'awards_enabled',t.awards_enabled,
      'teams',case when t.teams_published_at is not null then coalesce((select jsonb_agg(jsonb_build_object('id',tm.id,'tournament_id',tm.tournament_id,'name',tm.name,'color',tm.color) order by tm.created_at,tm.id) from public.teams tm where tm.tournament_id=t.id),'[]'::jsonb) else '[]'::jsonb end,
      'roster',case when t.teams_published_at is not null then coalesce((select jsonb_agg(jsonb_build_object('team_id',tp.team_id,'player_id',tp.player_id) order by p.name,p.id) from public.team_players tp join public.teams tm on tm.id=tp.team_id join public.players p on p.id=tp.player_id where tm.tournament_id=t.id and p.workspace_id=t.workspace_id),'[]'::jsonb) else '[]'::jsonb end,
      'players',case when t.teams_published_at is not null then coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name)) from public.players p where p.workspace_id=t.workspace_id and (exists(select 1 from public.team_players tp join public.teams tm on tm.id=tp.team_id where tm.tournament_id=t.id and tp.player_id=p.id) or exists(select 1 from public.match_player_assignments a join public.matches m on m.id=a.match_id where m.tournament_id=t.id and a.player_id=p.id))),'[]'::jsonb) else '[]'::jsonb end,
      'matches',case when t.teams_published_at is not null and t.notes_enabled then coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'tournament_id',m.tournament_id,'home_team_id',m.home_team_id,'away_team_id',m.away_team_id,'match_order',m.match_order,'status',m.status,'pitch',m.pitch,'home_score',m.home_score,'away_score',m.away_score,'rating_version',m.rating_version,'home_goalkeeper_id',m.home_goalkeeper_id,'away_goalkeeper_id',m.away_goalkeeper_id) order by m.match_order,m.id) from public.matches m where m.tournament_id=t.id),'[]'::jsonb) else '[]'::jsonb end,
      'assignments',case when t.teams_published_at is not null and t.notes_enabled then coalesce((select jsonb_agg(jsonb_build_object('match_id',a.match_id,'player_id',a.player_id,'team_id',a.team_id) order by a.match_id,a.player_id,a.team_id) from public.match_player_assignments a join public.matches m on m.id=a.match_id join public.players p on p.id=a.player_id where m.tournament_id=t.id and p.workspace_id=t.workspace_id and (a.player_id in(select id from mine) or (t.awards_enabled and a.player_id in(m.home_goalkeeper_id,m.away_goalkeeper_id)))),'[]'::jsonb) else '[]'::jsonb end,
      'goals',case when t.teams_published_at is not null and t.notes_enabled then coalesce((select jsonb_agg(jsonb_build_object('match_id',g.match_id,'team_id',g.team_id,'scorer_player_id',g.scorer_player_id,'assister_player_id',g.assister_player_id,'is_own_goal',g.is_own_goal)) from public.goals g join public.matches m on m.id=g.match_id where m.tournament_id=t.id and (t.tournament_date=date '2026-08-30' or g.scorer_player_id in(select id from mine) or g.assister_player_id in(select id from mine))),'[]'::jsonb) else '[]'::jsonb end,
      'top',case when t.teams_published_at is not null and t.awards_enabled and t.status='finished' and t.completion_reason<>'interrupted_no_winner' then coalesce((select jsonb_agg(to_jsonb(x) order by x.avg_rating desc,x.goals desc,x.assists desc,x.matches desc,x.name collate "fr-x-icu",x.player_id) from (select * from private.swe_tournament_mvp_v2(t.id) limit 5) x),'[]'::jsonb) else '[]'::jsonb end
    ) item from events t
  ), scoped_seasons as (
    select s.id,s.name,s.starts_on,s.ends_on,s.is_active,s.workspace_id,w.name workspace_name,
      coalesce(e.rankings_enabled,false) rankings_enabled,coalesce(e.top_player_enabled and e.match_ratings_enabled,false) mvp_enabled
    from public.seasons s join public.workspaces w on w.id=s.workspace_id left join public.workspace_entitlements e on e.workspace_id=w.id
    where (exists(select 1 from events t where t.season_id=s.id and t.workspace_id=s.workspace_id) or (s.is_active and exists(select 1 from mine p where p.workspace_id=s.workspace_id)))
      and (coalesce(e.rankings_enabled,false) or coalesce(e.top_player_enabled and e.match_ratings_enabled,false))
  ), season_rows as (
    select s.starts_on,s.id,jsonb_build_object('id',s.id,'name',s.name,'workspace_name',s.workspace_name,'starts_on',s.starts_on,'ends_on',s.ends_on,'is_active',s.is_active,
      'my_player_ids',coalesce((select jsonb_agg(p.id) from mine p where p.workspace_id=s.workspace_id),'[]'::jsonb),
      'rankings_enabled',s.rankings_enabled,'mvp_enabled',s.mvp_enabled,
      'mvp',case when s.mvp_enabled then private.swe_season_mvp_v1(s.id) else null end,
      'players',case when s.rankings_enabled then coalesce((select jsonb_agg(to_jsonb(x) order by x.g desc,x.a desc,x.name,x.id)
        from (select p.id,p.name,count(g.id) filter(where g.scorer_player_id=p.id) g,count(g.id) filter(where g.assister_player_id=p.id) a
          from public.players p join public.goals g on (g.scorer_player_id=p.id or g.assister_player_id=p.id) and not coalesce(g.is_own_goal,false)
          join public.matches m on m.id=g.match_id join public.tournaments t on t.id=m.tournament_id
          where p.workspace_id=s.workspace_id and t.season_id=s.id and t.workspace_id=s.workspace_id and t.format<>'league' and t.teams_published_at is not null
          group by p.id,p.name) x),'[]'::jsonb) else '[]'::jsonb end
    ) item from scoped_seasons s
  )
  select jsonb_build_object('tournaments',coalesce((select jsonb_agg(item order by tournament_date desc,start_time desc,id) from snapshots),'[]'::jsonb),
    'seasons',coalesce((select jsonb_agg(item order by starts_on desc,id) from season_rows),'[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function private.swe_my_tournament_history_v143() from public,anon;
grant execute on function private.swe_my_tournament_history_v143() to authenticated;
create or replace function public.get_my_tournament_history_v143()
returns jsonb language sql stable security invoker set search_path = '' as $$ select private.swe_my_tournament_history_v143() $$;
revoke all on function public.get_my_tournament_history_v143() from public,anon;
grant execute on function public.get_my_tournament_history_v143() to authenticated;
