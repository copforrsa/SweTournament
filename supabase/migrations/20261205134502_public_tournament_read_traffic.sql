-- The registration page needs season history when it opens. Its idle checks only
-- need to know whether the data on the current tournament sheet have changed.
create or replace function public.get_public_registration_update_v1(
  p_token uuid, p_tournament_id uuid, p_revision text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  space uuid;
  revision text;
begin
  select w.id into space from public.workspaces w join public.tournaments t on t.workspace_id=w.id
  where w.public_enabled and w.public_token=p_token and t.id=p_tournament_id;
  if not found then return null; end if;

  -- Include row identities and versions so edits, additions and removals count,
  -- even when the number of players or the score stays the same.
  with versions(kind,id,version) as (
    select 'tour',t.id::text,t.xmin::text || ':' || (t.team_review_status='pending' and
      coalesce(t.team_review_deadline<=now(),false))::text from public.tournaments t where t.id=p_tournament_id
    union all select 'workspace',w.id::text,w.xmin::text from public.workspaces w where w.id=space
    union all select 'entitlement','',e.xmin::text from public.workspace_entitlements e where e.workspace_id=space
    union all select 'plan','',c.xmin::text from public.workspace_commercial_access c where c.workspace_id=space
    union all select 'player',p.id::text,p.xmin::text from public.players p where p.workspace_id=space
    union all select 'registration',r.player_id::text,r.xmin::text from public.tournament_players r where r.tournament_id=p_tournament_id
    union all select 'team',t.id::text,t.xmin::text from public.teams t where t.tournament_id=p_tournament_id
    union all select 'member',p.team_id::text || p.player_id::text,p.xmin::text from public.team_players p join public.teams t on t.id=p.team_id where t.tournament_id=p_tournament_id
    union all select 'invitation',i.id::text,i.xmin::text from public.team_player_invitations i where i.tournament_id=p_tournament_id
    union all select 'match',m.id::text,m.xmin::text from public.matches m where m.tournament_id=p_tournament_id
    union all select 'goal',g.id::text,g.xmin::text from public.goals g join public.matches m on m.id=g.match_id where m.tournament_id=p_tournament_id
    union all select 'assignment',a.match_id::text || a.player_id::text,a.xmin::text from public.match_player_assignments a join public.matches m on m.id=a.match_id where m.tournament_id=p_tournament_id
    union all select 'rating',r.player_id::text,r.xmin::text from public.player_skill_ratings r where r.workspace_id=space
    union all select 'review',r.user_id::text,r.xmin::text from public.tournament_team_reviews r where r.tournament_id=p_tournament_id
    union all select 'role',wm.user_id::text,wm.xmin::text from public.workspace_members wm where wm.workspace_id=space and wm.role='coorganizer'
  )
  select md5(string_agg(kind || ':' || id || ':' || coalesce(version,''),'|' order by kind,id,version)) into revision from versions;
  if p_revision=revision then return jsonb_build_object('revision',revision); end if;
  return jsonb_build_object('revision',revision,'snapshot',public.get_public_workspace_snapshot_v2(p_token));
end;
$$;
revoke all on function public.get_public_registration_update_v1(uuid,uuid,text) from public;
grant execute on function public.get_public_registration_update_v1(uuid,uuid,text) to anon,authenticated;

-- Live only uses the requested tournament, its teams and the players in it.
create or replace function public.get_public_live_tournament_v1(
  p_token uuid, p_tournament_id uuid, p_revision text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  tour public.tournaments;
  review_enabled boolean;
  snapshot jsonb;
  revision text;
begin
  select t.* into tour from public.tournaments t join public.workspaces w on w.id=t.workspace_id
    where t.id=p_tournament_id and w.public_enabled and w.public_token=p_token;
  if not found then return null; end if;
  review_enabled:=public.team_review_entitled(tour.workspace_id);
  if review_enabled and tour.team_review_status='pending' and not tour.draw_room_first_enabled then
    perform public.finalize_tournament_team_review(tour.id);
    select * into tour from public.tournaments where id=p_tournament_id;
  end if;
  with visible_teams as materialized (
    select t.* from public.teams t where t.tournament_id=tour.id and
      (t.is_preformed or not review_enabled or not coalesce(tour.team_review_requested,false)
       or coalesce(tour.generated_team_count,0)=0 or tour.team_review_status='approved')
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
      m.started_at,m.finished_at,m.pitch,m.round_label,m.rotation_role,m.tie_break_winner_team_id,m.competition_type,m.format_stage,m.format_slot
    from public.matches m where m.tournament_id=tour.id
  ), events as materialized (
    select g.id,g.match_id,g.team_id,g.scorer_player_id,g.assister_player_id,g.created_at
    from public.goals g join games m on m.id=g.match_id
  ), registered as materialized (
    select r.tournament_id,r.player_id,r.present,r.is_substitute,r.registration_status from public.tournament_players r where r.tournament_id=tour.id
  ), displayed_players as (
    select player_id from members union select player_id from registered
    union select scorer_player_id from events union select assister_player_id from events
  )
  select jsonb_build_object(
    'tournaments',jsonb_build_array(jsonb_build_object('id',tour.id,'name',tour.name,'status',tour.status,'format',tour.format,
      'tournament_date',tour.tournament_date,'rotation_mode',tour.rotation_mode,'king_pitch_id',tour.king_pitch_id,'rotation_state',tour.rotation_state)),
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
$$;
revoke all on function public.get_public_live_tournament_v1(uuid,uuid,text) from public;
grant execute on function public.get_public_live_tournament_v1(uuid,uuid,text) to anon,authenticated;
