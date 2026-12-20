-- Historical roster correction. No score, tournament status or payment is changed.
create or replace function private.swe_roster_correction_actor98()
returns boolean language sql stable security definer set search_path='' as $$
 select (auth.uid() is not null and private.is_platform_super_admin())
    or (session_user='postgres' and current_setting('role',true) in ('none','postgres'))
$$;
revoke all on function private.swe_roster_correction_actor98() from public,anon,authenticated;
create or replace function private.swe_roster_correction_context98(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(current_setting('swe.roster_correction98',true)=p_id::text,false)
 and private.swe_roster_correction_actor98() and exists(select 1 from public.tournaments where id=p_id and status='finished')
$$;
revoke all on function private.swe_roster_correction_context98(uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION private.guard_quick_match_player_available()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  wid uuid;
  tid uuid;
  v_trusted_seed boolean := false;
begin
  select t.workspace_id,t.id into wid,tid
    from public.matches m
    join public.tournaments t on t.id=m.tournament_id
    where m.id=new.match_id;

  -- Only the nested match-insert -> roster-seeding trigger may use this path.
  -- All teams and players must match the stored official generated fixture.
  if pg_trigger_depth()>=2 then
    select exists(
      select 1
      from public.matches m
      join public.tournaments t on t.id=m.tournament_id
      join public.team_players tp
        on tp.team_id=new.team_id and tp.player_id=new.player_id
      where m.id=new.match_id
        and t.format='king_of_pitch'
        and t.rotation_mode='king_of_pitch'
        and coalesce((t.rotation_state->>'initialized')::boolean,false)
        and coalesce((t.rotation_state->>'version')::int,0)=2
        and m.rotation_generated=true
        and m.rotation_role in ('king','middle','stream')
        and new.team_id in (m.home_team_id,m.away_team_id)
    ) into v_trusted_seed;
  end if;

  -- Dedicated audited correction of historical rosters, independent of present-day injury status.
  if private.swe_roster_correction_context98(tid)
     and exists(select 1 from public.players where id=new.player_id and workspace_id=wid)
     and (new.team_id is null or exists(select 1 from public.matches m where m.id=new.match_id and new.team_id in (m.home_team_id,m.away_team_id))) then
    return new;
  end if;
  -- A platform administrator may reconcile an archived alias on a finished fixture.
  if tg_op='UPDATE' and private.is_platform_super_admin() and
     new.match_id=old.match_id and new.team_id is not distinct from old.team_id and
     exists(select 1 from private.player_identity_aliases a
       join public.players s on s.id=a.source_player_id and not s.active
       join public.players d on d.id=a.canonical_player_id and d.active
       join public.tournaments t on t.workspace_id=a.workspace_id and t.id=tid and t.status='finished'
       where a.source_player_id=old.player_id and a.canonical_player_id=new.player_id
         and s.workspace_id=wid and d.workspace_id=wid) then
    return new;
  end if;
  if not v_trusted_seed then
    if auth.uid() is null then raise exception 'Connexion requise'; end if;
    if not (private.is_workspace_operational_admin(wid)
            or private.coorganizer_can_edit_tournament(tid)) then
      raise exception 'Droit de saisie des scores requis';
    end if;
  end if;

  -- Injury restrictions remain enforced for both automated and manual entries.
  if new.team_id is not null and exists(
    select 1 from public.players p
    join public.player_unavailability u on u.global_player_id=p.global_player_id
    where p.id=new.player_id and u.active=true
      and u.availability_mode='injured_unavailable'
      and (u.unavailable_until is null or u.unavailable_until>=current_date)
  ) then
    raise exception 'Ce joueur est indisponible';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.fast_conquest_team_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare tid uuid; t public.tournaments%rowtype; begin
 if tg_op='UPDATE' and tg_table_name='team_players' then
  if old.team_id=new.team_id and exists(select 1 from public.teams tm where tm.id=new.team_id and private.swe_roster_correction_context98(tm.tournament_id)) then return new; end if;
  if exists(select 1 from public.teams x join public.tournaments y on y.id=x.tournament_id join private.fast_conquest_sessions s on s.tournament_id=y.id where x.id=old.team_id and y.format='fast_conquest' and (s.locked or s.state is not null or s.vote_open)) then raise exception 'Équipe source verrouillée'; end if;
 end if;
 if tg_table_name='teams' then tid:=case when tg_op='DELETE' then old.tournament_id else new.tournament_id end; else select tournament_id into tid from public.teams where id=case when tg_op='DELETE' then old.team_id else new.team_id end; end if;
 select * into t from public.tournaments where id=tid;
 if t.format='fast_conquest' then
  if not private.fast_admin(t.workspace_id) then raise exception 'Composition réservée à l’organisateur'; end if;
  if exists(select 1 from private.fast_conquest_sessions where tournament_id=tid and (locked or state is not null or vote_open)) then raise exception 'Équipes verrouillées ou vote ouvert'; end if;
 end if;
 return case when tg_op='DELETE' then old else new end;
end $function$;

CREATE OR REPLACE FUNCTION private.fast_conquest_event_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.matches%rowtype; t public.tournaments%rowtype;
begin
  if tg_op='UPDATE' and new.match_id<>old.match_id and exists(
    select 1 from public.matches x join public.tournaments y on y.id=x.tournament_id
    where x.id=old.match_id and y.format='fast_conquest'
  ) then
    raise exception 'Réaffectation Fast Conquête interdite';
  end if;
  select * into m from public.matches where id=case when tg_op='DELETE' then old.match_id else new.match_id end;
  if not found then return case when tg_op='DELETE' then old else new end; end if;
  select * into t from public.tournaments where id=m.tournament_id;
  if t.format<>'fast_conquest' or current_setting('swe.fast_commit',true)='on' then
    return case when tg_op='DELETE' then old else new end;
  end if;
  if private.swe_roster_correction_context98(t.id) then return case when tg_op='DELETE' then old else new end; end if;
  -- Le Super Admin peut rectifier un but ou une passe après la clôture du tournoi.
  -- Les organisateurs et co-gestionnaires restent soumis aux règles de terrain habituelles.
  if private.is_platform_super_admin() then
    return case when tg_op='DELETE' then old else new end;
  end if;
  if not private.swe_workspace_full_access(t.workspace_id)
     or not (private.fast_admin(t.workspace_id) or private.fast_designated(t.id) and private.coorganizer_can_edit_tournament(t.id)) then
    raise exception 'Droit de saisie requis';
  end if;
  if m.pitch is null or m.status='finished' then raise exception 'Match à venir ou déjà terminé'; end if;
  if tg_op='UPDATE' and new.match_id is distinct from old.match_id then raise exception 'Réaffectation interdite'; end if;
  if tg_table_name='match_player_assignments' then
    if tg_op<>'DELETE' and exists(
      select 1 from private.fast_conquest_sub_refusals
      where tournament_id=t.id and team_id=new.team_id and player_id=new.player_id
    ) then raise exception 'Cette équipe refuse ce remplaçant'; end if;
  end if;
  return case when tg_op='DELETE' then old else new end;
end
$function$;

CREATE OR REPLACE FUNCTION private.fast_conquest_tournament_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if tg_op='DELETE' then
  if old.format='fast_conquest' and not private.fast_admin(old.workspace_id) then raise exception 'Suppression réservée à l’administrateur autorisé'; end if;
  return old;
 end if;
 if tg_op='UPDATE' and private.swe_roster_correction_context98(old.id)
    and (to_jsonb(new)-'composition_image_url'-'composition_display_mode')=(to_jsonb(old)-'composition_image_url'-'composition_display_mode') then return new; end if;
 if tg_op='UPDATE' and old.format='fast_conquest' and (new.format<>old.format or new.workspace_id<>old.workspace_id or new.fast_team_mode<>old.fast_team_mode) and exists(select 1 from private.fast_conquest_sessions where tournament_id=old.id and (locked or state is not null)) then raise exception 'Format et mode verrouillés'; end if;
 if new.format='fast_conquest' then
  if (current_setting('swe.fast_commit',true) is distinct from 'on' and not private.fast_admin(new.workspace_id)) or not private.swe_workspace_full_access(new.workspace_id) then raise exception 'Abonnement Organisateur actif et droit de création requis'; end if;
  if cardinality(new.reserved_pitch_ids)<>3 then raise exception 'Sélectionne exactement trois terrains pour Fast Conquête'; end if;
  if tg_op='UPDATE' and current_setting('swe.fast_commit',true) is distinct from 'on' and (new.rotation_state is distinct from old.rotation_state or new.rotation_mode is distinct from old.rotation_mode or new.status is distinct from old.status) then raise exception 'Utilise les commandes Fast Conquête pour lancer ou terminer le tournoi'; end if;
 end if;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION private.recalculate_tournament_substitute_flags(p_tournament_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_confirmed integer := 0;
  v_core integer := 0;
  v_substitutes integer := 0;
begin
  if private.swe_roster_correction_context98(p_tournament_id) then
    return (select count(*)::integer from public.tournament_players where tournament_id=p_tournament_id and present and is_substitute);
  end if;
  -- Halloween tournament preserves the organizer-selected starter/substitute roster.
  if p_tournament_id = '9d38369a-499d-4757-bc6a-911186448271'::uuid then
    return (select count(*)::integer from public.tournament_players where tournament_id=p_tournament_id and present and is_substitute);
  end if;
  -- Fast Conquête keeps explicitly designated shared substitutes unchanged.
  if exists(select 1 from public.tournaments where id=p_tournament_id and format='fast_conquest') then
    return (select count(*)::integer from public.tournament_players where tournament_id=p_tournament_id and present and is_substitute);
  end if;
  select count(*) into v_confirmed
  from public.tournament_players
  where tournament_id = p_tournament_id
    and present
    and coalesce(registration_status,'confirmed') <> 'waitlist';

  -- Players remain available until a full 5-player team can be formed.
  -- At 10/15/20/25/30/35 confirmed players, nobody is a substitute.
  v_core := case
    when v_confirmed < 10 then v_confirmed
    else floor(v_confirmed::numeric / 5)::integer * 5
  end;

  with ordered as (
    select player_id,
           row_number() over(order by registered_at nulls last, player_id) as position
    from public.tournament_players
    where tournament_id = p_tournament_id
      and present
      and coalesce(registration_status,'confirmed') <> 'waitlist'
  )
  update public.tournament_players registration
  set is_substitute = (candidate.position > v_core)
  from ordered candidate
  where registration.tournament_id = p_tournament_id
    and registration.player_id = candidate.player_id
    and registration.is_substitute is distinct from (candidate.position > v_core);

  select count(*) into v_substitutes
  from public.tournament_players
  where tournament_id = p_tournament_id
    and present
    and coalesce(registration_status,'confirmed') <> 'waitlist'
    and is_substitute;

  return v_substitutes;
end;
$function$;

CREATE OR REPLACE FUNCTION private.notify_swe_new_registration_v54()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare wid uuid; tournament_name text; player_name text;
begin
 if private.swe_roster_correction_context98(new.tournament_id) then return new; end if;
 if (TG_OP='UPDATE' and not ((old.registration_status is distinct from new.registration_status or old.present is distinct from new.present) and new.present=true and new.registration_status='confirmed')) then return new;end if;
 if new.registration_status<>'confirmed' or not new.present then return new;end if;
 select t.workspace_id,t.name into wid,tournament_name from public.tournaments t where t.id=new.tournament_id;
 select p.name into player_name from public.players p where p.id=new.player_id;
 insert into public.swe_organizer_notifications_v54(recipient_user_id,workspace_id,tournament_id,event_type,title,body)
 select distinct wm.user_id,wid,new.tournament_id,'registration','Nouvelle inscription · '||coalesce(tournament_name,'SWÉ'),coalesce(player_name,'Un joueur')||' vient de confirmer sa participation'
 from public.workspace_members wm where wm.workspace_id=wid and wm.active and wm.role in ('admin','coorganizer');
 return new;
end $function$;

CREATE OR REPLACE FUNCTION private.promoted74()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if private.swe_roster_correction_context98(new.tournament_id) then return new; end if;
 insert into public.swe_organizer_notifications_v54(recipient_user_id,workspace_id,tournament_id,event_type,title,body)
 select g.user_id,t.workspace_id,t.id,'league_promoted','Ta place est confirmée !','Une place s’est libérée pour '||coalesce(t.name,'le SWÉ')||'. Tu es inscrit pour le '||to_char(t.tournament_date,'DD/MM/YYYY')||coalesce(' à '||left(t.start_time::text,5),'')||'.'
 from public.tournaments t join public.players p on p.workspace_id=t.workspace_id and p.id=new.player_id join public.global_player_profiles g on g.id=p.global_player_id
 where t.id=new.tournament_id and t.format='league' and g.user_id is not null;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION private.enforce_withdrawal_cooler()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c private.withdrawal_coolers%rowtype; was_active boolean:=false; active_now boolean:=false;
begin
  if private.swe_roster_correction_context98(case when tg_op='DELETE' then old.tournament_id else new.tournament_id end) then return null; end if;
  if tg_op<>'INSERT' then
    was_active:=(old.present and coalesce(old.registration_status,'') not in ('cancelled','late_withdrawal'))
      or coalesce(old.registration_status,'') in ('waitlist','payment_pending');
  end if;
  if tg_op<>'DELETE' then
    active_now:=(new.present and coalesce(new.registration_status,'') not in ('cancelled','late_withdrawal'))
      or coalesce(new.registration_status,'') in ('waitlist','payment_pending');
  end if;
  if was_active and (not active_now or old.player_id<>new.player_id or old.tournament_id<>new.tournament_id) then
    -- If the player withdraws, the next signup must ask again.
    update private.withdrawal_coolers set tournament_id=null,confirmed_at=null,request_id=null,
      commitment_id=gen_random_uuid() where player_id=old.player_id and tournament_id=old.tournament_id;
  elsif was_active then
    return null;
  end if;
  if not active_now then return null; end if;
  select * into c from private.withdrawal_coolers where player_id=new.player_id and tournament_id is null for update;
  if not found then return null; end if;
  if not exists(select from public.global_player_tournament_requests r join public.players p
      on p.global_player_id=r.global_player_id and p.workspace_id=r.workspace_id
      where r.id=c.request_id and r.tournament_id=new.tournament_id and r.status='pending' and p.id=new.player_id) then
    perform private.require_withdrawal_cooler(new.player_id,c.commitment_id);
  end if;
  update private.withdrawal_coolers set tournament_id=new.tournament_id,confirmed_at=clock_timestamp(),
    request_id=null where player_id=new.player_id;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION private.check_control59()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare pid59 uuid; uid59 uuid;
begin
 if tg_table_name='tournament_players' then
  if private.swe_roster_correction_context98(new.tournament_id) then return new; end if;
  if new.registration_status='cancelled' or (tg_op='UPDATE' and new.present is not true and new.registration_status is distinct from 'waitlist') then return new;end if;
  pid59:=new.player_id;
  select g.user_id into uid59 from public.players p join public.global_player_profiles g on g.id=p.global_player_id where p.id=pid59;
 elsif tg_table_name='players' then
  if new.global_player_id is not distinct from old.global_player_id then return new;end if;
  pid59:=new.id;
  if new.global_player_id is null and exists(select from private.controls59 where pid=pid59 and mode='deleted') then return new;end if;
  select user_id into uid59 from public.global_player_profiles where id=new.global_player_id;
 else
  if new.status::text not in ('accepted','confirmed','requested','joined','pending','registered') then return new;end if;
  select user_id into uid59 from public.global_player_profiles where id=new.global_player_id;
 end if;
 if exists(select from private.controls59 where (pid=pid59 or uid=uid59) and (expiry is null or expiry>now())) then raise exception 'Inscription indisponible pour ce joueur. Contacte le gestionnaire.';end if;
 return new;
end $function$;
create or replace function private.swe_admin_finished_rosters98(p_tournament_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.tournaments%rowtype;
begin
 if not private.swe_roster_correction_actor98() then raise exception 'Accès Super Admin requis'; end if;
 if p_tournament_id is null then
  return coalesce((select jsonb_agg(x order by x.tournament_date desc,x.name) from (
   select t.id,t.name,t.tournament_date,t.format,w.name workspace_name,
     (select count(*) from public.teams tm where tm.tournament_id=t.id) team_count
   from public.tournaments t join public.workspaces w on w.id=t.workspace_id
   where t.status='finished' and exists(select 1 from public.teams tm where tm.tournament_id=t.id)
  ) x),'[]'::jsonb);
 end if;
 select * into t from public.tournaments where id=p_tournament_id and status='finished';
 if not found then raise exception 'Tournoi terminé introuvable'; end if;
 return jsonb_build_object('id',t.id,'name',t.name,'date',t.tournament_date,
  'teams',coalesce((select jsonb_agg(jsonb_build_object('id',tm.id,'name',tm.name,'color',tm.color,'players',
    coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'matches',
      (select count(*) from public.match_player_assignments a join public.matches m on m.id=a.match_id where m.tournament_id=t.id and a.player_id=p.id and a.team_id is not null),
      'events',(select count(*) from public.goals g join public.matches m on m.id=g.match_id where m.tournament_id=t.id and p.id in(g.scorer_player_id,g.assister_player_id))) order by p.name)
      from public.team_players tp join public.players p on p.id=tp.player_id where tp.team_id=tm.id),'[]'::jsonb)) order by tm.name)
    from public.teams tm where tm.tournament_id=t.id),'[]'::jsonb),
  'candidates',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'active',p.active) order by p.name)
   from public.players p where p.workspace_id=t.workspace_id
    and not exists(select 1 from public.team_players tp join public.teams tm on tm.id=tp.team_id where tm.tournament_id=t.id and tp.player_id=p.id)
    and not exists(select 1 from public.match_player_assignments ma join public.matches m on m.id=ma.match_id where m.tournament_id=t.id and ma.player_id=p.id)),'[]'::jsonb));
end $$;
create or replace function public.super_admin_finished_rosters98(p_tournament_id uuid default null)
returns jsonb language sql security invoker set search_path='' as $$
 select private.swe_admin_finished_rosters98(p_tournament_id)
$$;
revoke all on function private.swe_admin_finished_rosters98(uuid) from public,anon,authenticated;
grant execute on function private.swe_admin_finished_rosters98(uuid) to authenticated;
revoke all on function public.super_admin_finished_rosters98(uuid) from public,anon,authenticated;
grant execute on function public.super_admin_finished_rosters98(uuid) to authenticated;

create or replace function private.swe_admin_replace_finished_player98(p_tournament_id uuid,p_team_id uuid,p_outgoing uuid,p_incoming uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.tournaments%rowtype; v_matches int; v_score jsonb; v_score_after jsonb; v_old_context text; v_reason text:=btrim(coalesce(p_reason,'')); v_old_count int; v_new_count int;
begin
 if not private.swe_roster_correction_actor98() then raise exception 'Accès Super Admin requis'; end if;
 if p_outgoing is null or p_incoming is null or p_outgoing=p_incoming then raise exception 'Sélectionne deux joueurs différents'; end if;
 if char_length(v_reason)<5 or char_length(v_reason)>500 then raise exception 'Indique un motif de correction (5 à 500 caractères)'; end if;
 select * into t from public.tournaments where id=p_tournament_id and status='finished' for update;
 if not found then raise exception 'Ce tournoi doit être terminé'; end if;
 if not exists(select 1 from public.teams where id=p_team_id and tournament_id=t.id) then raise exception 'Équipe hors tournoi'; end if;
 if (select count(*) from public.players where workspace_id=t.workspace_id and id in(p_outgoing,p_incoming))<>2 then raise exception 'Joueur hors du groupe'; end if;
 if not exists(select 1 from public.team_players where team_id=p_team_id and player_id=p_outgoing) or
    (select count(*) from public.team_players tp join public.teams tm on tm.id=tp.team_id where tm.tournament_id=t.id and tp.player_id=p_outgoing)<>1 then raise exception 'Le joueur à remplacer ne figure plus dans cette composition ou appartient à plusieurs équipes'; end if;
 if exists(select 1 from public.team_players tp join public.teams tm on tm.id=tp.team_id where tm.tournament_id=t.id and tp.player_id=p_incoming)
 or exists(select 1 from public.match_player_assignments ma join public.matches m on m.id=ma.match_id where m.tournament_id=t.id and ma.player_id=p_incoming) then raise exception 'Le remplaçant figure déjà dans une composition de ce tournoi'; end if;
 -- Goals and assists are deliberately not silently reassigned. The existing match centre handles these explicit corrections.
 if exists(select 1 from public.goals g join public.matches m on m.id=g.match_id where m.tournament_id=t.id and p_outgoing in(g.scorer_player_id,g.assister_player_id)) then
  raise exception 'Des buts ou passes sont attribués au joueur sortant. Corrige-les d’abord dans Tous les matchs, puis relance le remplacement. Les scores ne seront pas modifiés.';
 end if;
 perform 1 from public.matches where tournament_id=t.id for update;
 select jsonb_agg(jsonb_build_array(id,status,home_score,away_score) order by id) into v_score from public.matches where tournament_id=t.id;
 select count(*) into v_old_count from public.tournament_players where tournament_id=t.id and present;
 v_old_context:=current_setting('swe.roster_correction98',true);
 perform set_config('swe.roster_correction98',t.id::text,true);
 update public.tournament_players set present=false,attendance_status='absent',attendance_note=left(concat_ws(' · ',nullif(attendance_note,''),'Correction Super Admin : '||v_reason),1000),attendance_updated_at=now(),attendance_updated_by=auth.uid(),is_substitute=false
 where tournament_id=t.id and player_id=p_outgoing;
 insert into public.tournament_players(tournament_id,player_id,present,registration_status,is_substitute,attendance_status,attendance_note,attendance_updated_at,attendance_updated_by)
 values(t.id,p_incoming,true,'confirmed',false,'expected','Correction Super Admin : '||v_reason,now(),auth.uid())
 on conflict(tournament_id,player_id) do update set present=true,registration_status='confirmed',is_substitute=false,
 attendance_status=case when tournament_players.attendance_status in ('on_time','late') then tournament_players.attendance_status else 'expected' end,
 deregistered_at=null,attendance_note=left(concat_ws(' · ',nullif(tournament_players.attendance_note,''),'Correction Super Admin : '||v_reason),1000),attendance_updated_at=now(),attendance_updated_by=auth.uid();
 update public.team_players set player_id=p_incoming where team_id=p_team_id and player_id=p_outgoing;
 update public.match_player_assignments ma set player_id=p_incoming,updated_at=now(),updated_by=auth.uid()
 from public.matches m where ma.match_id=m.id and m.tournament_id=t.id and ma.player_id=p_outgoing;
 get diagnostics v_matches=row_count;
 -- A historical image cannot reflect the new composition. Keep publication and the image file; display the current roster.
 update public.tournaments set composition_display_mode='site',composition_image_url=null
 where id=t.id and (composition_display_mode='image' or composition_image_url is not null);
 select jsonb_agg(jsonb_build_array(id,status,home_score,away_score) order by id) into v_score_after from public.matches where tournament_id=t.id;
 if v_score is distinct from v_score_after then raise exception 'Les résultats ont changé : correction annulée'; end if;
 select count(*) into v_new_count from public.tournament_players where tournament_id=t.id and present;
 insert into public.security_audit_log(workspace_id,actor_user_id,actor_type,action,target_type,target_id,metadata)
 values(t.workspace_id,auth.uid(),case when auth.uid() is null then 'system' else 'authenticated' end,'super_admin.historical_roster_correction','tournaments',t.id::text,
 jsonb_build_object('team_id',p_team_id,'outgoing_player',p_outgoing,'incoming_player',p_incoming,'reason',v_reason,'match_assignments_corrected',v_matches,'previous_image_url',t.composition_image_url,'previous_display_mode',t.composition_display_mode,'present_before',v_old_count,'present_after',v_new_count));
 perform set_config('swe.roster_correction98',coalesce(v_old_context,''),true);
 return jsonb_build_object('tournament_id',t.id,'team_id',p_team_id,'matches_corrected',v_matches,'present_before',v_old_count,'present_after',v_new_count,'scores_unchanged',true);
end $$;
create or replace function public.super_admin_replace_finished_player98(p_tournament_id uuid,p_team_id uuid,p_outgoing uuid,p_incoming uuid,p_reason text)
returns jsonb language sql security invoker set search_path='' as $$
 select private.swe_admin_replace_finished_player98(p_tournament_id,p_team_id,p_outgoing,p_incoming,p_reason)
$$;
revoke all on function private.swe_admin_replace_finished_player98(uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function private.swe_admin_replace_finished_player98(uuid,uuid,uuid,uuid,text) to authenticated;
revoke all on function public.super_admin_replace_finished_player98(uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.super_admin_replace_finished_player98(uuid,uuid,uuid,uuid,text) to authenticated;
