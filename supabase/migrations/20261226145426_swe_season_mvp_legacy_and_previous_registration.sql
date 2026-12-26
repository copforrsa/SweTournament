-- Derive MVP titles from actual match appearances using the historical V1 scale.
-- No stored notes, scores, or match statuses are changed.
create or replace function private.swe_tournament_mvp_legacy_v1(p_tournament_id uuid)
returns table(player_id uuid,name text,avg_rating numeric,matches bigint,goals bigint,assists bigint)
language sql stable set search_path to '' as $$
with games as (
 select m.* from public.matches m join public.tournaments t on t.id=m.tournament_id
 where t.id=p_tournament_id and m.home_score is not null and m.away_score is not null
 and (m.status='finished' or (t.status='finished' and t.tournament_date=date '2026-08-30'
 and m.home_score+m.away_score>0 and (select count(*) from public.goals g where g.match_id=m.id)=m.home_score+m.away_score))
), played as (
 select a.player_id,p.name,m.id,
 case when a.team_id=m.home_team_id then m.home_score-m.away_score else m.away_score-m.home_score end diff,
 count(g.id) filter(where g.scorer_player_id=a.player_id and not coalesce(g.is_own_goal,false)) g,
 count(g.id) filter(where g.assister_player_id=a.player_id) s,
 count(g.id) filter(where g.scorer_player_id=a.player_id and g.is_own_goal) c
 from games m join public.match_player_assignments a on a.match_id=m.id and a.team_id in (m.home_team_id,m.away_team_id)
 join public.players p on p.id=a.player_id
 left join public.goals g on g.match_id=m.id
 group by a.player_id,p.name,m.id,m.home_team_id,m.home_score,m.away_score,a.team_id
)
select x.player_id,x.name,avg(greatest(0,least(10,(case when diff>2 then 7 when diff>0 then 6 when diff=0 then 5 when diff>=-2 then 4 when diff>=-5 then 3 else 2 end)+g+s*0.5-c))) avg_rating,
 count(*) matches,sum(g)::bigint goals,sum(s)::bigint assists
from played x group by x.player_id,x.name
order by avg_rating desc,goals desc,assists desc,matches desc,x.name collate "fr-x-icu",x.player_id
$$;
revoke all on function private.swe_tournament_mvp_legacy_v1(uuid) from public,anon,authenticated;

create or replace function private.swe_season_mvp_v1(p_season_id uuid)
returns jsonb language sql stable set search_path to '' as $$
with eligible as (
 select t.id,t.name,t.tournament_date from public.tournaments t join public.seasons s on s.id=t.season_id and s.workspace_id=t.workspace_id
 where s.id=p_season_id and t.status='finished' and t.format<>'league' and t.teams_published_at is not null
 and coalesce(t.rotation_state->>'completion_reason','')<>'interrupted_no_winner'
), winners as (
 select t.id tournament_id,coalesce(t.name,'SWÉ du '||to_char(t.tournament_date,'DD/MM/YYYY')) tournament,t.tournament_date,w.*
 from eligible t cross join lateral (select * from private.swe_tournament_mvp_legacy_v1(t.id) limit 1) w
), totals as (
 select player_id,name,count(*) mvp_count,jsonb_agg(jsonb_build_object('tournament_id',tournament_id,'tournament',tournament,'date',tournament_date,'average',round(avg_rating,2)) order by tournament_date) titles
 from winners group by player_id,name
)
select jsonb_build_object('season_id',p_season_id,'eligible_tournaments',(select count(*) from eligible),'rated_tournaments',(select count(*) from winners),
 'players',coalesce((select jsonb_agg(to_jsonb(totals) order by mvp_count desc,name collate "fr-x-icu",player_id) from totals),'[]'::jsonb))
$$;
revoke all on function private.swe_season_mvp_v1(uuid) from public,anon,authenticated;

-- Expose only public sporting results, through the same published workspace token.
create or replace function public.swe_season_mvp_rankings_v1(p_season_id uuid,p_token uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
 select private.swe_season_mvp_v1(s.id) from public.seasons s join public.workspaces w on w.id=s.workspace_id
 where s.id=p_season_id and w.public_enabled and w.public_token=p_token
 and exists(select 1 from public.workspace_entitlements e where e.workspace_id=w.id and e.top_player_enabled and e.match_ratings_enabled)
$$;
revoke all on function public.swe_season_mvp_rankings_v1(uuid,uuid) from public;
grant execute on function public.swe_season_mvp_rankings_v1(uuid,uuid) to anon,authenticated;

-- The existing Wrapped public profile list already defines its public S1 cohort.
create or replace function public.swe_wrapped_mvp_rankings()
returns jsonb language sql stable security definer set search_path to '' as $$
 with profiles as (select value->>'id' id from jsonb_array_elements(public.swe_wrapped_public_profiles())),
 scope as (select distinct v.season_id from public.swe_wrapped_preview v join profiles p on p.id=v.player_id::text join public.seasons s on s.id=v.season_id and s.workspace_id=v.workspace_id where s.starts_on=date '2026-08-30' and s.ends_on=date '2026-11-29')
 select private.swe_season_mvp_v1(season_id) from scope limit 1
$$;
revoke all on function public.swe_wrapped_mvp_rankings() from public;
grant execute on function public.swe_wrapped_mvp_rankings() to anon,authenticated;

create or replace function private.swe_previous_mvp_v1(p_tournament_id uuid)
returns jsonb language sql stable set search_path to '' as $$
 with previous as (
 select t.* from public.tournaments current_t join public.tournaments t on t.workspace_id=current_t.workspace_id and t.tournament_date<current_t.tournament_date
 where current_t.id=p_tournament_id and t.status='finished' and t.format<>'league' and t.teams_published_at is not null
 order by t.tournament_date desc,t.created_at desc,t.id desc limit 1
 )
 select jsonb_build_object('player_id',w.player_id,'name',w.name,'date',t.tournament_date,'average',round(w.avg_rating,2),'tournament_id',t.id)
 from previous t cross join lateral (select * from private.swe_tournament_mvp_legacy_v1(t.id) limit 1) w
 where coalesce(t.rotation_state->>'completion_reason','')<>'interrupted_no_winner'
 and exists(select 1 from public.workspace_entitlements e where e.workspace_id=t.workspace_id and e.top_player_enabled and e.match_ratings_enabled)
$$;
revoke all on function private.swe_previous_mvp_v1(uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.get_public_registration_update_v1(p_token uuid, p_tournament_id uuid, p_revision text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  space uuid;
  revision text;
  snapshot jsonb;
  paid_players jsonb;
  previous_mvp jsonb;
begin
  select w.id into space from public.workspaces w join public.tournaments t on t.workspace_id=w.id
  where w.public_enabled and w.public_token=p_token and t.id=p_tournament_id;
  if not found then return null; end if;

  previous_mvp:=private.swe_previous_mvp_v1(p_tournament_id);
  -- Only payment confirmation is public. Keep receipt and charge details private.
  select coalesce(jsonb_object_agg(s.player_id::text,true),'{}'::jsonb) into paid_players
  from public.stripe_payments s join public.tournament_players r
    on r.tournament_id=s.tournament_id and r.player_id=s.player_id and r.present
  where s.workspace_id=space and s.tournament_id=p_tournament_id and s.kind='tournament_entry' and s.status='paid';

  -- Include row identities and versions so edits, additions and removals count,
  -- even when the number of players or the score stays the same.
  with versions(kind,id,version) as (
    select 'previous_mvp','',coalesce(previous_mvp::text,'null')
    union all select 'paid_entries','',paid_players::text
    union all select 'tour',t.id::text,t.xmin::text || ':' || (t.team_review_status='pending' and
      coalesce(t.team_review_deadline<=now(),false))::text || ':' || private.swe_composition_image_valid(t.composition_image_url,t.workspace_id,t.id)::text from public.tournaments t where t.id=p_tournament_id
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
  snapshot:=public.get_public_workspace_snapshot_v2(p_token);
  if paid_players<>'{}'::jsonb then
    snapshot:=jsonb_set(snapshot,'{tournament_players}',(
      select jsonb_agg(case when row->>'tournament_id'=p_tournament_id::text and paid_players ? (row->>'player_id')
        then row||jsonb_build_object('online_paid',true) else row end order by ord)
      from jsonb_array_elements(snapshot->'tournament_players') with ordinality as rows(row,ord)
    ));
  end if;
  snapshot:=snapshot||jsonb_build_object('previous_mvp',previous_mvp);
  return jsonb_build_object('revision',revision,'snapshot',snapshot);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.swe_wrapped_open_profile(p_player uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.swe_wrapped_preview%rowtype; photo text; mvp_count bigint; a jsonb; card jsonb; w constant uuid:='3a7b90b2-46a1-4125-9e6b-f580455b5cdb';
begin
select * into v from public.swe_wrapped_preview where player_id=p_player and workspace_id=w and season_id='90968c8a-4d66-40d3-9b42-386ce96b54e0';
if not found then return jsonb_build_object('access','missing'); end if;
select coalesce((select (x->>'mvp_count')::bigint from jsonb_array_elements(private.swe_season_mvp_v1(v.season_id)->'players') x where x->>'player_id'=p_player::text),0) into mvp_count;
select coalesce(nullif(g.avatar_url,''),nullif(p.avatar_url,'')) into photo from public.players p left join public.global_player_profiles g on g.id=p.global_player_id where p.id=p_player and p.workspace_id=w;
if auth.uid() is not null and (private.is_workspace_admin(w) or private.wrapped_owns_player(w,p_player)) then return jsonb_build_object('access','private','payload',v.payload || jsonb_build_object('avatar_url',photo,'mvp_count',mvp_count)); end if;
select x into a from jsonb_array_elements(public.swe_wrapped_public_profiles()) x where x->>'id'=p_player::text;
if a is null then return jsonb_build_object('access','protected'); end if;
card:=public.swe_wrapped_public_card(p_player);
if card is not null then return jsonb_build_object('access',case when a->>'detailed'='true' then 'public' else 'preview' end,'payload',card || jsonb_build_object('avatar_url',photo,'mvp_count',mvp_count)); end if;
return jsonb_build_object('access','protected','linked',coalesce((a->>'linked')::boolean,false),'can_verify_existing',auth.uid() is not null and exists(select 1 from public.players p join public.global_player_profiles g on g.id=p.global_player_id where p.id=p_player and p.workspace_id=w and g.user_id=auth.uid() and g.identity_status='active') and not exists(select 1 from public.player_identity_link_requests r where r.player_id=p_player and r.workspace_id=w and r.status in ('pending','approved')), 'my_pending',auth.uid() is not null and exists(select 1 from public.player_identity_link_requests r where r.player_id=p_player and r.workspace_id=w and r.requested_by_user_id=auth.uid() and r.status='pending'));
end;$function$
;
