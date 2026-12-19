-- Explicit publication of tournament teams (all public read paths).
alter table public.tournaments add column if not exists teams_published_at timestamptz;
-- Preserve history and existing official collaborative publications, but not draft compositions.
alter table public.tournaments disable trigger fast_conquest_tournament_guard;
update public.tournaments t set teams_published_at=coalesce(
 (select max(p.published_at) from public.team_draw_room_proposals p where p.tournament_id=t.id),now())
where t.teams_published_at is null and (t.status='finished' or
 exists(select 1 from public.matches m where m.tournament_id=t.id and (m.started_at is not null or m.finished_at is not null or m.status in ('started','live','in_progress','finished') or coalesce(m.home_score,0)<>0 or coalesce(m.away_score,0)<>0)) or
 exists(select 1 from public.team_draw_room_proposals p where p.tournament_id=t.id and p.published_at is not null and p.is_current));
alter table public.tournaments enable trigger fast_conquest_tournament_guard;

create or replace function public.admin_set_tournament_teams_publication_v94(p_tournament_id uuid,p_publish boolean)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare t public.tournaments%rowtype;
begin
 select * into t from public.tournaments where id=p_tournament_id for update;
 if not found or auth.uid() is null or not private.is_workspace_admin(t.workspace_id) then raise exception 'Accès administrateur requis'; end if;
 if p_publish is null then raise exception 'Choix de publication requis'; end if;
 if p_publish then
  if t.teams_published_at is not null then return jsonb_build_object('published_at',t.teams_published_at); end if;
  if not exists(select 1 from public.teams tm join public.team_players tp on tp.team_id=tm.id where tm.tournament_id=t.id) then raise exception 'Compose les équipes avant de les publier'; end if;
  if t.team_review_status in ('pending','redraw_requested') then raise exception 'Valide la composition dans le salon ou la validation collaborative avant de la publier'; end if;
  update public.tournaments set teams_published_at=now() where id=t.id returning * into t;
 else
  if t.status='finished' or exists(select 1 from public.matches m where m.tournament_id=t.id and (m.started_at is not null or m.finished_at is not null or m.status in ('started','live','in_progress','finished') or coalesce(m.home_score,0)<>0 or coalesce(m.away_score,0)<>0)) then raise exception 'Impossible de retirer la publication après le début des matchs'; end if;
  update public.tournaments set teams_published_at=null where id=t.id returning * into t;
 end if;
 return jsonb_build_object('published_at',t.teams_published_at);
end $$;
revoke all on function public.admin_set_tournament_teams_publication_v94(uuid,boolean) from public,anon,authenticated;
grant execute on function public.admin_set_tournament_teams_publication_v94(uuid,boolean) to authenticated;

-- Prevent an operational co-manager from publishing by updating the column directly.
create or replace function private.swe_publication_admin_guard94() returns trigger language plpgsql security definer set search_path to '' as $$
begin
 if new.teams_published_at is not null and (TG_OP='INSERT' or new.teams_published_at is distinct from old.teams_published_at)
 and auth.uid() is not null and not private.is_workspace_admin(new.workspace_id) then raise exception 'Publication réservée à l’administrateur';end if;
 return new;
end $$;
revoke all on function private.swe_publication_admin_guard94() from public,anon,authenticated;
drop trigger if exists swe_publication_admin_guard94 on public.tournaments;
create trigger swe_publication_admin_guard94 before insert or update of teams_published_at on public.tournaments for each row execute function private.swe_publication_admin_guard94();

-- Any roster/name/color change before actual kickoff returns a published draft to private.
create or replace function private.swe_hide_changed_teams94() returns trigger language plpgsql security definer set search_path to '' as $$
declare ids uuid[];
begin
 if TG_TABLE_NAME='teams' then
  if TG_OP='UPDATE' and (old.tournament_id,old.name,old.color) is not distinct from (new.tournament_id,new.name,new.color) then return null; end if;
  ids:=array[case when TG_OP<>'INSERT' then old.tournament_id end,case when TG_OP<>'DELETE' then new.tournament_id end];
 else
  if TG_OP='UPDATE' and (old.team_id,old.player_id) is not distinct from (new.team_id,new.player_id) then return null; end if;
  select array_agg(distinct tm.tournament_id) into ids from public.teams tm where tm.id in (case when TG_OP<>'INSERT' then old.team_id end,case when TG_OP<>'DELETE' then new.team_id end);
 end if;
 update public.tournaments t set teams_published_at=null where t.id=any(ids)
  and t.teams_published_at is not null and t.status<>'finished'
  and not exists(select 1 from public.matches m where m.tournament_id=t.id and (m.started_at is not null or m.finished_at is not null or m.status in ('started','live','in_progress','finished') or coalesce(m.home_score,0)<>0 or coalesce(m.away_score,0)<>0));
 return null;
end $$;
revoke all on function private.swe_hide_changed_teams94() from public,anon,authenticated;
drop trigger if exists swe_hide_changed_teams94 on public.teams;
create trigger swe_hide_changed_teams94 after insert or update or delete on public.teams for each row execute function private.swe_hide_changed_teams94();
drop trigger if exists swe_hide_changed_teams94 on public.team_players;
create trigger swe_hide_changed_teams94 after insert or update or delete on public.team_players for each row execute function private.swe_hide_changed_teams94();

CREATE OR REPLACE FUNCTION public.get_public_workspace_snapshot(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare w public.workspaces%rowtype;
begin
  select * into w from public.workspaces where public_token=p_token and public_enabled=true;
  if not found then return null; end if;
  return jsonb_build_object(
    'workspace',jsonb_build_object('id',w.id,'name',w.name),
    'features',coalesce((select jsonb_build_object('rankings_enabled',coalesce(e.rankings_enabled,true),'player_ratings_enabled',coalesce(e.player_ratings_enabled,false)) from public.workspace_entitlements e where e.workspace_id=w.id),jsonb_build_object('rankings_enabled',true,'player_ratings_enabled',false)),
    'players',coalesce((select jsonb_agg(to_jsonb(p)-'workspace_id'-'skill_level') from public.players p where p.workspace_id=w.id),'[]'::jsonb),
    'tournament_group_levels',coalesce((select jsonb_agg(jsonb_build_object('tournament_id',g.tournament_id,'avg_rating',g.avg_rating)) from (select q.tournament_id,round(avg(q.player_avg)::numeric,1) avg_rating from (select distinct tp.tournament_id,tp.player_id,pr.player_avg from public.tournament_players tp join public.tournaments t on t.id=tp.tournament_id and t.workspace_id=w.id join (select r.player_id,avg(r.rating)::numeric player_avg from public.player_skill_ratings r where r.workspace_id=w.id and r.rating is not null group by r.player_id) pr on pr.player_id=tp.player_id where coalesce(tp.present,false)=true and coalesce(tp.registration_status,'')<>'waitlist') q group by q.tournament_id) g),'[]'::jsonb),
    'seasons',coalesce((select jsonb_agg(to_jsonb(s)-'workspace_id') from public.seasons s where s.workspace_id=w.id),'[]'::jsonb),
    'leagues',coalesce((select jsonb_agg(to_jsonb(l)-'workspace_id'-'created_by') from public.leagues l where l.workspace_id=w.id),'[]'::jsonb),
    'league_players',coalesce((select jsonb_agg(to_jsonb(lp)) from public.league_players lp join public.leagues l on l.id=lp.league_id where l.workspace_id=w.id),'[]'::jsonb),
    'tournaments',coalesce((select jsonb_agg((to_jsonb(t)-'workspace_id'-'created_by'-'venue_address'-'venue_latitude'-'venue_longitude') || case when coalesce(t.share_location,false) then jsonb_build_object('venue_address',t.venue_address,'venue_latitude',t.venue_latitude,'venue_longitude',t.venue_longitude,'share_location',true) else jsonb_build_object('share_location',false) end || case when t.teams_published_at is null then jsonb_build_object('composition_display_mode','site','composition_image_url',null,'rotation_state',null) else '{}'::jsonb end) from public.tournaments t where t.workspace_id=w.id),'[]'::jsonb),
    'tournament_players',coalesce((select jsonb_agg(to_jsonb(tp)) from public.tournament_players tp join public.tournaments t on t.id=tp.tournament_id where t.workspace_id=w.id),'[]'::jsonb),
    'teams',coalesce((select jsonb_agg(to_jsonb(tm)) from public.teams tm join public.tournaments t on t.id=tm.tournament_id where t.workspace_id=w.id and (t.teams_published_at is not null or (coalesce(tm.is_preformed,false) and t.registration_open and coalesce(t.generated_team_count,0)=0 and not exists(select 1 from public.teams generated where generated.tournament_id=t.id and not coalesce(generated.is_preformed,false))))),'[]'::jsonb),
    'team_players',coalesce((select jsonb_agg(to_jsonb(tp)-'rating_at_join') from public.team_players tp join public.teams tm on tm.id=tp.team_id join public.tournaments t on t.id=tm.tournament_id where t.workspace_id=w.id and (t.teams_published_at is not null or (coalesce(tm.is_preformed,false) and t.registration_open and coalesce(t.generated_team_count,0)=0 and not exists(select 1 from public.teams generated where generated.tournament_id=t.id and not coalesce(generated.is_preformed,false))))),'[]'::jsonb),
    'team_player_invitations',coalesce((select jsonb_agg(to_jsonb(i)) from public.team_player_invitations i join public.tournaments t on t.id=i.tournament_id where t.workspace_id=w.id),'[]'::jsonb),
    'matches',coalesce((select jsonb_agg(to_jsonb(m)) from public.matches m join public.tournaments t on t.id=m.tournament_id where t.workspace_id=w.id and t.teams_published_at is not null),'[]'::jsonb),
    'goals',coalesce((select jsonb_agg(to_jsonb(g)-'created_by') from public.goals g join public.matches m on m.id=g.match_id join public.tournaments t on t.id=m.tournament_id where t.workspace_id=w.id and t.teams_published_at is not null),'[]'::jsonb),
    'match_player_assignments',coalesce((select jsonb_agg(to_jsonb(a)-'updated_by') from public.match_player_assignments a join public.matches m on m.id=a.match_id join public.tournaments t on t.id=m.tournament_id where t.workspace_id=w.id and t.teams_published_at is not null),'[]'::jsonb),
    'sports_complexes',coalesce((select jsonb_agg(to_jsonb(c) order by c.sort_order,c.name) from public.sports_complexes c where c.active=true),'[]'::jsonb),
    'sports_pitches',coalesce((select jsonb_agg(to_jsonb(p) order by p.sort_order,p.name) from public.sports_pitches p where p.active=true),'[]'::jsonb)
  );
end $function$;

CREATE OR REPLACE FUNCTION public.get_public_workspace_snapshot_v2(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_base jsonb; v_workspace_id uuid; v_third boolean; v_top boolean; v_match boolean; v_review boolean; r record;
begin
  v_base:=public.get_public_workspace_snapshot(p_token);
  if v_base is null then return null; end if;
  select w.id into v_workspace_id from public.workspaces w where w.public_token=p_token and w.public_enabled=true;
  select coalesce(e.third_half_enabled,false),coalesce(e.top_player_enabled,false),coalesce(e.match_ratings_enabled,false)
    into v_third,v_top,v_match from public.workspace_entitlements e where e.workspace_id=v_workspace_id;
  v_third:=coalesce(v_third,false);v_top:=coalesce(v_top,false);v_match:=coalesce(v_match,false);
  v_review:=public.team_review_entitled(v_workspace_id);

  if v_review then
    for r in select id from public.tournaments where workspace_id=v_workspace_id and team_review_status='pending' loop
      perform public.finalize_tournament_team_review(r.id);
    end loop;
  end if;

  v_base:=jsonb_set(v_base,'{teams}',coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at)
    from (
      select tm.*,round(coalesce(avg(case when p.is_group_member=false then 2.5 else coalesce(tp.rating_at_join,public.get_effective_player_rating(p.id)) end),0),2) team_score,
        case when count(tp.player_id)=0 then 'À composer'
          when avg(case when p.is_group_member=false then 2.5 else coalesce(tp.rating_at_join,public.get_effective_player_rating(p.id)) end)>=4.25 then 'Excellent'
          when avg(case when p.is_group_member=false then 2.5 else coalesce(tp.rating_at_join,public.get_effective_player_rating(p.id)) end)>=3.50 then 'Très solide'
          when avg(case when p.is_group_member=false then 2.5 else coalesce(tp.rating_at_join,public.get_effective_player_rating(p.id)) end)>=2.75 then 'Solide'
          when avg(case when p.is_group_member=false then 2.5 else coalesce(tp.rating_at_join,public.get_effective_player_rating(p.id)) end)>=2.00 then 'Équilibrée' else 'À renforcer' end mention,
        nullif(private.team_coorganizer_rating_summary(tm.id)->>'score','')::numeric coorg_team_score,
        coalesce((private.team_coorganizer_rating_summary(tm.id)->>'rating_count')::bigint,0) coorg_rating_count
      from public.teams tm
      join public.tournaments t on t.id=tm.tournament_id
      left join public.team_players tp on tp.team_id=tm.id
      left join public.players p on p.id=tp.player_id
      where t.workspace_id=v_workspace_id
        and (t.teams_published_at is not null or (coalesce(tm.is_preformed,false) and t.registration_open and coalesce(t.generated_team_count,0)=0 and not exists(select 1 from public.teams generated where generated.tournament_id=t.id and not coalesce(generated.is_preformed,false))))
      group by tm.id
    ) x
  ),'[]'::jsonb),true);

  v_base:=jsonb_set(v_base,'{team_players}',coalesce((
    select jsonb_agg(to_jsonb(tp)-'rating_at_join')
    from public.team_players tp
    join public.teams tm on tm.id=tp.team_id
    join public.tournaments t on t.id=tm.tournament_id
    where t.workspace_id=v_workspace_id
      and (t.teams_published_at is not null or (coalesce(tm.is_preformed,false) and t.registration_open and coalesce(t.generated_team_count,0)=0 and not exists(select 1 from public.teams generated where generated.tournament_id=t.id and not coalesce(generated.is_preformed,false))))
  ),'[]'::jsonb),true);

  v_base:=jsonb_set(v_base,'{team_review_states}',coalesce((
    select jsonb_agg(jsonb_build_object('tournament_id',t.id,'status',t.team_review_status,'deadline',t.team_review_deadline))
    from public.tournaments t where t.workspace_id=v_workspace_id
  ),'[]'::jsonb),true);

  return jsonb_set(
    jsonb_set(v_base,'{features}',coalesce(v_base->'features','{}'::jsonb)||jsonb_build_object(
      'third_half_enabled',v_third,'top_player_enabled',v_top,'match_ratings_enabled',v_match,'team_review_enabled',v_review
    ),true),
    '{workspace}',coalesce(v_base->'workspace','{}'::jsonb)||jsonb_build_object('third_half_enabled',v_third,'top_player_enabled',v_top),true
  );
end $function$;

CREATE OR REPLACE FUNCTION public.get_public_live_tournament_v1(p_token uuid, p_tournament_id uuid, p_revision text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      m.started_at,m.finished_at,m.pitch,m.round_label,m.rotation_role,m.tie_break_winner_team_id,m.competition_type,m.format_stage,m.format_slot
    from public.matches m where m.tournament_id=tour.id and tour.teams_published_at is not null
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
      'tournament_date',tour.tournament_date,'rotation_mode',tour.rotation_mode,'king_pitch_id',tour.king_pitch_id,'teams_published_at',tour.teams_published_at,'rotation_state',case when tour.teams_published_at is not null then tour.rotation_state else null end)),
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
$function$;

CREATE OR REPLACE FUNCTION public.league_watch66(key66 uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('title',t.name,'date',t.tournament_date,'size',t.team_size,'time',t.start_time,'capacity',t.max_players,'teams_published_at',t.teams_published_at,'players',(
 select jsonb_agg(jsonb_build_object('name',p.name,'side',case when a.registration_status='waitlist' then 'Liste d’attente' when t.teams_published_at is null then null when a.is_substitute and b.name is null then 'Remplaçants' else b.name end) order by a.registered_at nulls last,a.player_id)
 from public.tournament_players a join public.players p on p.id=a.player_id and p.workspace_id=t.workspace_id
 left join (select tp.player_id,tm.name from public.teams tm join public.team_players tp on tp.team_id=tm.id where tm.tournament_id=t.id and t.teams_published_at is not null) b on b.player_id=a.player_id
 where a.tournament_id=t.id and a.present))
 from private.league_share66 s join public.tournaments t on t.id=s.tid where s.token=key66 and t.format='league'
$function$;

CREATE OR REPLACE FUNCTION private.swe_notify_team_assignment_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_team uuid;
 v_player uuid;
 v_workspace uuid;
 v_tname text;
 v_name text;
 v_tour uuid;
 v_action text;
 v_draw_first boolean;
 v_review text;
 v_published timestamptz;
begin
 v_team:=coalesce(new.team_id,old.team_id);
 v_player:=coalesce(new.player_id,old.player_id);
 select t.workspace_id,t.name,te.name,t.id,t.draw_room_first_enabled,t.team_review_status,t.teams_published_at
 into v_workspace,v_tname,v_name,v_tour,v_draw_first,v_review,v_published
 from public.teams te
 join public.tournaments t on t.id=te.tournament_id
 where te.id=v_team;
 if v_workspace is null then return null; end if;

 -- Before publication, team draw proposals are ephemeral and can be regenerated.
 -- Do not notify every provisional insert/delete as if the squad were final.
 if v_published is null then
   return null;
 end if;

 v_action:=case when TG_OP='DELETE' then 'retiré de' else 'affecté à' end;
 insert into public.swe_organizer_notifications_v54(
   recipient_user_id,workspace_id,tournament_id,event_type,title,body
 )
 select distinct wm.user_id,v_workspace,v_tour,
        'team_assignment','⚽ Mon équipe · '||coalesce(v_tname,'SWÉ'),
        'Tu es '||v_action||' l’équipe '||coalesce(v_name,'')||'.'
 from public.workspace_members wm
 where wm.workspace_id=v_workspace
   and wm.linked_player_id=v_player and wm.active=true;
 return null;
end
$function$;

CREATE OR REPLACE FUNCTION private.swe_notify_team_validation_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if new.teams_published_at is not null and old.teams_published_at is null then
  insert into public.swe_organizer_notifications_v54(recipient_user_id,workspace_id,tournament_id,event_type,title,body)
  select distinct wm.user_id,new.workspace_id,new.id,'teams_approved','✅ Équipes publiées',coalesce(new.name,'Tournoi SWÉ')||' : la composition officielle est disponible.'
  from public.workspace_members wm where wm.workspace_id=new.workspace_id and wm.active=true
  and exists(select 1 from public.tournament_players tp where tp.tournament_id=new.id and tp.present=true and tp.player_id=wm.linked_player_id);
 end if;
 return null;
end $function$;

CREATE OR REPLACE FUNCTION public.team_draw_room_publish_v1(p_tournament_id uuid, p_proposal_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare v_t public.tournaments%rowtype; v_snapshot jsonb; v_team record; v_player record; v_team_id uuid;
begin
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'Tournoi introuvable'; end if;
  if not private.is_workspace_admin(v_t.workspace_id) then raise exception 'Seul l’administrateur peut publier la composition'; end if;
  if v_t.status='finished' or v_t.team_review_status not in ('pending','redraw_requested') then raise exception 'Le salon est fermé'; end if;
  if exists(select 1 from public.matches where tournament_id=v_t.id) then raise exception 'Impossible de modifier les équipes après la création des matchs'; end if;
  select snapshot into v_snapshot from public.team_draw_room_proposals where id=p_proposal_id and tournament_id=v_t.id;
  if v_snapshot is null then raise exception 'Proposition introuvable'; end if;
  if not exists(select 1 from public.team_draw_room_proposals where id=p_proposal_id and is_current) then
    delete from public.team_players tp using public.teams tm where tm.id=tp.team_id and tm.tournament_id=v_t.id and tm.is_preformed and not private.is_locked_team_player_v4465(tp.team_id,tp.player_id);
    delete from public.teams where tournament_id=v_t.id and coalesce(is_preformed,false)=false;
    for v_team in select * from jsonb_to_recordset(coalesce(v_snapshot->'teams','[]'::jsonb)) as x(team_id uuid,name text,color text,is_preformed boolean,players jsonb) loop
      if coalesce(v_team.is_preformed,false) then
        select id into v_team_id from public.teams where tournament_id=v_t.id and is_preformed and (id=v_team.team_id or (v_team.team_id is null and name=v_team.name)) limit 1;
        if v_team_id is null then raise exception 'Équipe préconstituée modifiée : relance le tirage'; end if;
        if exists(select 1 from public.team_players tp where tp.team_id=v_team_id and private.is_locked_team_player_v4465(tp.team_id,tp.player_id) and not exists(select 1 from jsonb_array_elements(v_team.players) p where p->>'id'=tp.player_id::text)) then raise exception 'Les membres confirmés ont changé : relance le tirage'; end if;
        delete from public.team_players where team_id=v_team_id and not private.is_locked_team_player_v4465(team_id,player_id);
      else
      insert into public.teams(tournament_id,name,color,is_preformed) values(v_t.id,coalesce(v_team.name,'Équipe'),v_team.color,false) returning id into v_team_id;
      end if;
      for v_player in select * from jsonb_to_recordset(coalesce(v_team.players,'[]'::jsonb)) as y(id uuid,name text) loop
        if exists(select 1 from public.tournament_players tp where tp.tournament_id=v_t.id and tp.player_id=v_player.id and tp.present and coalesce(tp.registration_status,'confirmed')<>'waitlist') then
          insert into public.team_players(team_id,player_id) values(v_team_id,v_player.id) on conflict do nothing;
        end if;
      end loop;
    end loop;
    update public.tournament_players set is_substitute=false where tournament_id=v_t.id;
    update public.tournament_players set is_substitute=true where tournament_id=v_t.id and player_id in (
      select value::uuid from jsonb_array_elements_text(coalesce(v_snapshot->'substitute_player_ids','[]'::jsonb)) value
    );
  end if;
  update public.team_draw_room_proposals set is_current=false where tournament_id=v_t.id and is_current;
  update public.team_draw_room_proposals set is_current=true,published_at=now() where tournament_id=v_t.id and id=p_proposal_id;
  update public.tournaments set team_review_status='approved',team_review_deadline=null,teams_published_at=now() where id=v_t.id;
  return jsonb_build_object('published',true,'proposal_id',p_proposal_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_cancel_tournament_team_generation(p_tournament_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare t public.tournaments%rowtype;
begin
  select * into t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'Tournoi introuvable'; end if;
  if not private.is_workspace_admin(t.workspace_id) then raise exception 'Accès administrateur requis'; end if;
  delete from public.matches where tournament_id=t.id;
  delete from public.teams where tournament_id=t.id and coalesce(is_preformed,false)=false;
  update public.tournament_players set is_substitute=false where tournament_id=t.id;
  delete from public.tournament_team_reviews where tournament_id=t.id;
  update public.tournaments set teams_published_at=null,generated_team_count=0,recommended_pitch_count=null,match_duration_minutes=10,odd_team_rotation_rule=false,team_review_status='cancelled',team_review_started_at=null,team_review_deadline=null,team_redraws_used=0 where id=t.id;
end $function$;
drop trigger if exists swe_teams_validated_push_v1 on public.tournaments;
create trigger swe_teams_validated_push_v1 after update of teams_published_at on public.tournaments for each row execute function private.swe_notify_team_validation_v1();
notify pgrst,'reload schema';
