alter table public.players add column if not exists guest_creation_blocked boolean not null default false;
comment on column public.players.guest_creation_blocked is 'Public guest creation restricted by workspace administrator; existing guests can still be invited.';
create or replace function private.assert_guest_creation_allowed_v1(p_workspace uuid,p_host uuid)
returns void language plpgsql security invoker set search_path to '' as $$
declare blocked boolean;
begin
 select guest_creation_blocked into blocked from public.players where id=p_host and workspace_id=p_workspace for share;
 if blocked then
  raise exception 'La création de nouveaux invités est désactivée pour ce profil. Sélectionne un joueur déjà enregistré ou contacte l’administrateur.';
 end if;
end $$;
revoke all on function private.assert_guest_creation_allowed_v1(uuid,uuid) from public,anon,authenticated;

create or replace function public.admin_set_guest_creation_blocked_v1(p_player_id uuid,p_blocked boolean)
returns boolean language plpgsql security definer set search_path to '' as $$
declare v_workspace uuid;
begin
 select workspace_id into v_workspace from public.players where id=p_player_id and is_group_member=true;
 if v_workspace is null then raise exception 'Membre introuvable'; end if;
 if auth.uid() is null or not private.is_workspace_admin(v_workspace) then raise exception 'Seul l’administrateur peut modifier ce droit'; end if;
 if p_blocked is null then raise exception 'Choisis un statut valide'; end if;
 update public.players set guest_creation_blocked=p_blocked where id=p_player_id and workspace_id=v_workspace;
 insert into public.audit_logs(workspace_id,user_id,action,entity_type,entity_id,details)
 values(v_workspace,auth.uid(),'set_guest_creation_blocked','player',p_player_id,jsonb_build_object('blocked',p_blocked));
 return p_blocked;
end $$;
revoke all on function public.admin_set_guest_creation_blocked_v1(uuid,boolean) from public,anon,authenticated;
grant execute on function public.admin_set_guest_creation_blocked_v1(uuid,boolean) to authenticated;

create or replace function public.public_guest_creation_status_v1(p_token uuid,p_tournament_id uuid,p_host_player_id uuid)
returns boolean language sql stable security definer set search_path to '' as $$
 select p.guest_creation_blocked
 from public.workspaces w join public.tournaments t on t.workspace_id=w.id
 join public.players p on p.workspace_id=w.id
 where w.public_token=p_token and w.public_enabled and t.id=p_tournament_id
 and t.status<>'finished' and t.registration_open and p.id=p_host_player_id and p.active and p.is_group_member
$$;
revoke all on function public.public_guest_creation_status_v1(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.public_guest_creation_status_v1(uuid,uuid,uuid) to anon,authenticated;

CREATE OR REPLACE FUNCTION public.public_register_tournament_guest(p_token uuid, p_tournament_id uuid, p_host_player_id uuid, p_guest_name text, p_phone_number text DEFAULT NULL::text, p_add_as_member boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
 w_id uuid; t public.tournaments%rowtype; v_guest_name text; v_phone text; guest_id uuid; new_status text; guest_count integer; v_is_sub boolean; v_position integer; v_sub_position integer;
begin
 select id into w_id from public.workspaces where public_token=p_token and public_enabled=true;
 if w_id is null then raise exception 'Lien public invalide ou désactivé'; end if;
 select * into t from public.tournaments where id=p_tournament_id and workspace_id=w_id;
 if not found then raise exception 'Tournoi introuvable'; end if;
 if t.status='finished' then raise exception 'Ce tournoi est terminé'; end if;
 if not t.registration_open then raise exception 'Les inscriptions sont fermées'; end if;
 if not exists(select 1 from public.players where id=p_host_player_id and workspace_id=w_id and active=true and is_group_member=true) then raise exception 'Membre du groupe introuvable'; end if;
 perform private.assert_guest_creation_allowed_v1(w_id,p_host_player_id);
 v_guest_name:=btrim(coalesce(p_guest_name,'')); v_phone:=nullif(btrim(coalesce(p_phone_number,'')),'');
 if char_length(v_guest_name)<2 then raise exception 'Entre le nom de ton invité'; end if;
 if char_length(v_guest_name)>60 then raise exception 'Nom trop long'; end if;
 if p_add_as_member and v_phone is null then raise exception 'Le numéro de mobile est requis pour ajouter cet invité comme membre'; end if;
 select count(*) into guest_count from public.tournament_players tp join public.players p on p.id=tp.player_id where tp.tournament_id=t.id and tp.registered_by_player_id=p_host_player_id and p.is_group_member=false and tp.present=true;
 if not p_add_as_member and guest_count>=5 then raise exception 'Maximum de 5 invités par joueur pour ce tournoi'; end if;
 select p.id into guest_id from public.players p where p.workspace_id=w_id and lower(p.name)=lower(v_guest_name) order by p.created_at desc limit 1;
 if guest_id is null then insert into public.players(workspace_id,name,active,is_group_member,guest_of_player_id,skill_level) values(w_id,v_guest_name,true,p_add_as_member,case when p_add_as_member then null else p_host_player_id end,2) returning id into guest_id;
 else update public.players set active=true,is_group_member=case when p_add_as_member then true else is_group_member end,guest_of_player_id=case when p_add_as_member then null else coalesce(guest_of_player_id,p_host_player_id) end where id=guest_id; end if;
 if v_phone is not null then insert into public.player_private_contacts(player_id,workspace_id,phone_number) values(guest_id,w_id,v_phone) on conflict(player_id) do update set phone_number=excluded.phone_number,updated_at=now(); end if;
 insert into public.tournament_players(tournament_id,player_id,present,registration_status,is_substitute,registered_at,deregistered_at,registered_by_player_id)
 values(t.id,guest_id,true,'confirmed',false,now(),null,case when p_add_as_member then null else p_host_player_id end)
 on conflict(tournament_id,player_id) do update set present=true,registration_status='confirmed',is_substitute=false,registered_at=now(),deregistered_at=null,registered_by_player_id=case when p_add_as_member then public.tournament_players.registered_by_player_id else coalesce(public.tournament_players.registered_by_player_id,p_host_player_id) end;
 perform public.rebalance_tournament_registration_statuses(t.id);
 select registration_status,coalesce(is_substitute,false) into new_status,v_is_sub from public.tournament_players where tournament_id=t.id and player_id=guest_id;
 select pos into v_position from (select player_id,row_number() over(order by registered_at asc nulls last,player_id)::integer pos from public.tournament_players where tournament_id=t.id and present=true) q where player_id=guest_id;
 if v_is_sub then select pos into v_sub_position from (select player_id,row_number() over(order by registered_at asc nulls last,player_id)::integer pos from public.tournament_players where tournament_id=t.id and present=true and registration_status='confirmed' and is_substitute=true) q where player_id=guest_id; end if;
 return jsonb_build_object('status',new_status,'is_substitute',v_is_sub,'player_id',guest_id,'name',v_guest_name,'member',p_add_as_member,'position',v_position,'substitute_position',v_sub_position);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.register_existing_guest_core(p_existing uuid, p_token uuid, p_tournament_id uuid, p_host_player_id uuid, p_guest_name text, p_phone_number text DEFAULT NULL::text, p_add_as_member boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
 w_id uuid; t public.tournaments%rowtype; v_guest_name text; v_phone text; guest_id uuid; new_status text; guest_count integer; v_is_sub boolean; v_position integer; v_sub_position integer;
begin
 select id into w_id from public.workspaces where public_token=p_token and public_enabled=true;
 if w_id is null then raise exception 'Lien public invalide ou désactivé'; end if;
 select * into t from public.tournaments where id=p_tournament_id and workspace_id=w_id;
 if not found then raise exception 'Tournoi introuvable'; end if;
 if t.status='finished' then raise exception 'Ce tournoi est terminé'; end if;
 if not t.registration_open then raise exception 'Les inscriptions sont fermées'; end if;
 if not exists(select 1 from public.players where id=p_host_player_id and workspace_id=w_id and active=true and is_group_member=true) then raise exception 'Membre du groupe introuvable'; end if;
 if p_add_as_member then perform private.assert_guest_creation_allowed_v1(w_id,p_host_player_id); end if;
 v_guest_name:=btrim(coalesce(p_guest_name,'')); v_phone:=nullif(btrim(coalesce(p_phone_number,'')),'');
 if char_length(v_guest_name)<2 then raise exception 'Entre le nom de ton invité'; end if;
 if char_length(v_guest_name)>60 then raise exception 'Nom trop long'; end if;
 if p_add_as_member and v_phone is null then raise exception 'Le numéro de mobile est requis pour ajouter cet invité comme membre'; end if;
 select count(*) into guest_count from public.tournament_players tp join public.players p on p.id=tp.player_id where tp.tournament_id=t.id and tp.registered_by_player_id=p_host_player_id and p.is_group_member=false and tp.present=true;
 if not p_add_as_member and guest_count>=5 then raise exception 'Maximum de 5 invités par joueur pour ce tournoi'; end if;
 select p.id into guest_id from public.players p where p.workspace_id=w_id and p.id=p_existing and not p.is_group_member and lower(p.name)=lower(v_guest_name) order by p.created_at desc limit 1;
 if guest_id is null then raise exception 'Cet invité n’est plus disponible.'; end if;
 if exists(select 1 from public.players where id=p_host_player_id and workspace_id=w_id and guest_creation_blocked) and not exists(select 1 from public.players where id=guest_id and active) then raise exception 'Cette fiche n’est plus active. Choisis la fiche actuelle ou contacte l’administrateur.'; end if;
 perform 1 from public.players where id=guest_id for update;
 if exists(select from public.tournament_players where tournament_id=t.id and player_id=guest_id and present and registration_status<>'cancelled') then raise exception 'Cet invité est déjà inscrit.'; end if;
 if guest_id is null then insert into public.players(workspace_id,name,active,is_group_member,guest_of_player_id,skill_level) values(w_id,v_guest_name,true,p_add_as_member,case when p_add_as_member then null else p_host_player_id end,2) returning id into guest_id;
 else update public.players set active=true,is_group_member=case when p_add_as_member then true else is_group_member end,guest_of_player_id=case when p_add_as_member then null else coalesce(guest_of_player_id,p_host_player_id) end where id=guest_id; end if;
 if v_phone is not null then insert into public.player_private_contacts(player_id,workspace_id,phone_number) values(guest_id,w_id,v_phone) on conflict(player_id) do update set phone_number=excluded.phone_number,updated_at=now(); end if;
 insert into public.tournament_players(tournament_id,player_id,present,registration_status,is_substitute,registered_at,deregistered_at,registered_by_player_id)
 values(t.id,guest_id,true,'confirmed',false,now(),null,case when p_add_as_member then null else p_host_player_id end)
 on conflict(tournament_id,player_id) do update set present=true,registration_status='confirmed',is_substitute=false,registered_at=now(),deregistered_at=null,registered_by_player_id=case when p_add_as_member then public.tournament_players.registered_by_player_id else p_host_player_id end;
 perform public.rebalance_tournament_registration_statuses(t.id);
 select registration_status,coalesce(is_substitute,false) into new_status,v_is_sub from public.tournament_players where tournament_id=t.id and player_id=guest_id;
 select pos into v_position from (select player_id,row_number() over(order by registered_at asc nulls last,player_id)::integer pos from public.tournament_players where tournament_id=t.id and present=true) q where player_id=guest_id;
 if v_is_sub then select pos into v_sub_position from (select player_id,row_number() over(order by registered_at asc nulls last,player_id)::integer pos from public.tournament_players where tournament_id=t.id and present=true and registration_status='confirmed' and is_substitute=true) q where player_id=guest_id; end if;
 return jsonb_build_object('status',new_status,'is_substitute',v_is_sub,'player_id',guest_id,'name',v_guest_name,'member',p_add_as_member,'position',v_position,'substitute_position',v_sub_position);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.public_create_team_with_member_code_v2(p_token uuid, p_tournament_id uuid, p_player_id uuid, p_code text, p_team_name text, p_team_color text, p_player_ids uuid[] DEFAULT '{}'::uuid[], p_guest_names text[] DEFAULT '{}'::text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_workspace uuid; v_team uuid; v_name text:=trim(coalesce(p_team_name,'')); v_color text:=lower(trim(coalesce(p_team_color,'')));
  v_ids uuid[]; v_pid uuid; v_guest text; v_guest_id uuid; v_capacity integer; v_confirmed integer; v_status text; v_team_size integer;
  v_existing_count integer; v_pending_count integer; v_new_count integer; v_total_after integer;
begin
  select id into v_workspace from public.workspaces where public_token=p_token and public_enabled=true;
  if v_workspace is null then raise exception 'Lien public invalide'; end if;
  select max_players,greatest(2,least(11,coalesce(team_size,5))) into v_capacity,v_team_size from public.tournaments where id=p_tournament_id and workspace_id=v_workspace and status<>'finished' and registration_open=true;
  if not found then raise exception 'Tournoi indisponible ou inscriptions fermées'; end if;
  if not exists(select 1 from public.players where id=p_player_id and workspace_id=v_workspace and active=true and is_group_member=true) then raise exception 'Membre invalide'; end if;
  if coalesce(cardinality(p_guest_names),0)>0 then perform private.assert_guest_creation_allowed_v1(v_workspace,p_player_id); end if;
  if not exists(select 1 from public.player_team_codes where player_id=p_player_id and workspace_id=v_workspace and enabled=true and code=trim(coalesce(p_code,''))) then raise exception 'Code équipe incorrect ou non autorisé. Demande ton code à l’administrateur.'; end if;
  if v_color not in ('#111827','#2563eb','#f8fafc','#dc2626','#16a34a','#eab308','#f97316','#7c3aed','#ec4899','#78350f','#64748b') then raise exception 'Choisis une couleur de maillot valide'; end if;
  select array_agg(distinct x) into v_ids from unnest(coalesce(p_player_ids,'{}'::uuid[])) x where x<>p_player_id;
  select id into v_team from public.teams where tournament_id=p_tournament_id and created_by_player_id=p_player_id and is_preformed=true order by created_at limit 1;
  if v_team is null then
    if char_length(v_name)<2 or char_length(v_name)>30 then raise exception 'Le nom de l’équipe doit contenir 2 à 30 caractères'; end if;
    if exists(select 1 from public.teams where tournament_id=p_tournament_id and lower(name)=lower(v_name)) then raise exception 'Ce nom d’équipe existe déjà'; end if;
    insert into public.teams(tournament_id,name,color,is_preformed,created_by_player_id) values(p_tournament_id,v_name,v_color,true,p_player_id) returning id into v_team;
    select count(*) into v_confirmed from public.tournament_players where tournament_id=p_tournament_id and present=true and coalesce(registration_status,'confirmed')<>'waitlist';
    v_status:=case when v_confirmed<coalesce(v_capacity,20) then 'confirmed' else 'waitlist' end;
    insert into public.tournament_players(tournament_id,player_id,present,registration_status,registered_at,registered_by_player_id) values(p_tournament_id,p_player_id,true,v_status,now(),null)
    on conflict(tournament_id,player_id) do update set present=true,registration_status=case when public.tournament_players.registration_status='waitlist' and v_status='confirmed' then 'confirmed' else public.tournament_players.registration_status end;
    insert into public.team_players(team_id,player_id) values(v_team,p_player_id) on conflict do nothing;
  else
    if not exists(select 1 from public.team_players where team_id=v_team and player_id=p_player_id) then insert into public.team_players(team_id,player_id) values(v_team,p_player_id); end if;
  end if;
  select count(*) into v_existing_count from public.team_players where team_id=v_team;
  select count(*) into v_pending_count from public.team_player_invitations where team_id=v_team and status='pending';
  v_new_count:=coalesce(array_length(v_ids,1),0)+coalesce(array_length(p_guest_names,1),0); v_total_after:=v_existing_count+v_pending_count+v_new_count;
  if v_total_after>v_team_size then raise exception 'Cette équipe ne peut pas dépasser % places, invitations en attente comprises',v_team_size; end if;
  foreach v_pid in array coalesce(v_ids,'{}'::uuid[]) loop
    if not exists(select 1 from public.players p where p.id=v_pid and p.workspace_id=v_workspace and ((p.active=true and p.is_group_member=true) or exists(select 1 from public.tournament_players r where r.player_id=p.id and r.tournament_id=p_tournament_id and r.present=true and coalesce(r.registration_status,'confirmed')='confirmed'))) then raise exception 'Le joueur doit être un membre actif ou un joueur confirmé de ce tournoi'; end if;
    -- Membership invitation is allowed before tournament registration; registration happens on acceptance.
    if exists(select 1 from public.team_players tp join public.teams t on t.id=tp.team_id where t.tournament_id=p_tournament_id and tp.player_id=v_pid) then raise exception 'Un joueur choisi appartient déjà à une équipe'; end if;
    if exists(select 1 from public.team_player_invitations i where i.tournament_id=p_tournament_id and i.player_id=v_pid and i.status in ('pending','accepted')) then raise exception 'Un joueur choisi a déjà une proposition d’équipe'; end if;
    insert into public.team_player_invitations(tournament_id,team_id,player_id,invited_by_player_id,status) values(p_tournament_id,v_team,v_pid,p_player_id,'pending') on conflict(tournament_id,player_id) do update set team_id=excluded.team_id,invited_by_player_id=excluded.invited_by_player_id,status='pending',created_at=now(),responded_at=null;
  end loop;
  foreach v_guest in array coalesce(p_guest_names,'{}'::text[]) loop
    v_guest:=trim(v_guest); if char_length(v_guest)<2 or char_length(v_guest)>60 then raise exception 'Chaque nom d’invité doit contenir 2 à 60 caractères'; end if;
    select id into v_guest_id from public.players where workspace_id=v_workspace and lower(name)=lower(v_guest) limit 1;
    if v_guest_id is null then insert into public.players(workspace_id,name,active,is_group_member,guest_of_player_id,skill_level) values(v_workspace,v_guest,true,false,p_player_id,2) returning id into v_guest_id;
    else if exists(select 1 from public.team_players tp join public.teams t on t.id=tp.team_id where t.tournament_id=p_tournament_id and tp.player_id=v_guest_id) then raise exception 'L’invité % appartient déjà à une équipe',v_guest; end if; update public.players set active=true where id=v_guest_id; end if;
    select count(*) into v_confirmed from public.tournament_players where tournament_id=p_tournament_id and present=true and coalesce(registration_status,'confirmed')<>'waitlist';
    v_status:=case when v_confirmed<coalesce(v_capacity,20) then 'confirmed' else 'waitlist' end;
    insert into public.tournament_players(tournament_id,player_id,present,registration_status,registered_at,registered_by_player_id) values(p_tournament_id,v_guest_id,true,v_status,now(),p_player_id)
      on conflict(tournament_id,player_id) do update set present=true,registered_by_player_id=coalesce(public.tournament_players.registered_by_player_id,p_player_id);
    insert into public.team_players(team_id,player_id) values(v_team,v_guest_id) on conflict do nothing; v_guest_id:=null;
  end loop;
  return v_team;
end $function$
;

CREATE OR REPLACE FUNCTION public.public_create_team_with_member_code(p_token uuid, p_tournament_id uuid, p_player_id uuid, p_code text, p_team_name text, p_player_ids uuid[] DEFAULT '{}'::uuid[], p_guest_names text[] DEFAULT '{}'::text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_workspace uuid;
  v_team uuid;
  v_name text:=trim(coalesce(p_team_name,''));
  v_ids uuid[];
  v_pid uuid;
  v_guest text;
  v_guest_id uuid;
  v_total integer;
  v_capacity integer;
  v_confirmed integer;
  v_status text;
begin
  select id into v_workspace from public.workspaces where public_token=p_token and public_enabled=true;
  if v_workspace is null then raise exception 'Lien public invalide'; end if;

  select max_players into v_capacity
  from public.tournaments
  where id=p_tournament_id and workspace_id=v_workspace and status<>'finished' and registration_open=true;
  if not found then raise exception 'Tournoi indisponible ou inscriptions fermées'; end if;

  if not exists(select 1 from public.players where id=p_player_id and workspace_id=v_workspace and active=true and is_group_member=true) then
    raise exception 'Membre invalide';
  end if;

  if coalesce(cardinality(p_guest_names),0)>0 then perform private.assert_guest_creation_allowed_v1(v_workspace,p_player_id); end if;
  if not exists(select 1 from public.player_team_codes where player_id=p_player_id and workspace_id=v_workspace and enabled=true and code=trim(coalesce(p_code,''))) then
    raise exception 'Code équipe incorrect ou non autorisé';
  end if;

  if char_length(v_name)<2 or char_length(v_name)>30 then raise exception 'Le nom de l’équipe doit contenir 2 à 30 caractères'; end if;
  if exists(select 1 from public.teams where tournament_id=p_tournament_id and lower(name)=lower(v_name)) then raise exception 'Ce nom d’équipe existe déjà'; end if;

  select array_agg(distinct x) into v_ids
  from unnest(array_append(coalesce(p_player_ids,'{}'::uuid[]),p_player_id)) x;

  v_total:=coalesce(array_length(v_ids,1),0)+coalesce(array_length(p_guest_names,1),0);
  if v_total<1 or v_total>5 then raise exception 'Une équipe peut contenir jusqu’à 5 joueurs au total'; end if;

  foreach v_pid in array coalesce(v_ids,'{}'::uuid[]) loop
    if not exists(select 1 from public.players where id=v_pid and workspace_id=v_workspace and active=true and is_group_member=true) then
      raise exception 'Tous les joueurs du groupe choisis doivent être actifs';
    end if;
    if exists(
      select 1 from public.team_players tp join public.teams t on t.id=tp.team_id
      where t.tournament_id=p_tournament_id and tp.player_id=v_pid
    ) then raise exception 'Un joueur choisi appartient déjà à une équipe'; end if;
  end loop;

  insert into public.teams(tournament_id,name,color) values(p_tournament_id,v_name,null) returning id into v_team;

  foreach v_pid in array coalesce(v_ids,'{}'::uuid[]) loop
    select count(*) into v_confirmed
    from public.tournament_players
    where tournament_id=p_tournament_id and present=true and coalesce(registration_status,'confirmed')<>'waitlist';
    v_status:=case when v_confirmed < coalesce(v_capacity,20) then 'confirmed' else 'waitlist' end;
    insert into public.tournament_players(tournament_id,player_id,present,registration_status,registered_at,registered_by_player_id)
    values(p_tournament_id,v_pid,true,v_status,now(),case when v_pid=p_player_id then null else p_player_id end)
    on conflict (tournament_id,player_id) do update set present=true, registration_status=case when public.tournament_players.registration_status='waitlist' and v_status='confirmed' then 'confirmed' else public.tournament_players.registration_status end;
    insert into public.team_players(team_id,player_id) values(v_team,v_pid);
  end loop;

  foreach v_guest in array coalesce(p_guest_names,'{}'::text[]) loop
    v_guest:=trim(v_guest);
    if char_length(v_guest)<2 or char_length(v_guest)>60 then raise exception 'Chaque nom d’invité doit contenir 2 à 60 caractères'; end if;
    if exists(select 1 from unnest(coalesce(p_guest_names,'{}'::text[])) g where lower(trim(g))=lower(v_guest) group by lower(trim(g)) having count(*)>1) then
      raise exception 'Un même invité ne peut pas être ajouté deux fois';
    end if;
    select id into v_guest_id from public.players where workspace_id=v_workspace and lower(name)=lower(v_guest) limit 1;
    if v_guest_id is null then
      insert into public.players(workspace_id,name,active,is_group_member,guest_of_player_id,skill_level)
      values(v_workspace,v_guest,true,false,p_player_id,2)
      returning id into v_guest_id;
    else
      if exists(select 1 from public.team_players tp join public.teams t on t.id=tp.team_id where t.tournament_id=p_tournament_id and tp.player_id=v_guest_id) then
        raise exception 'L’invité % appartient déjà à une équipe',v_guest;
      end if;
      update public.players set active=true where id=v_guest_id;
    end if;
    select count(*) into v_confirmed
    from public.tournament_players
    where tournament_id=p_tournament_id and present=true and coalesce(registration_status,'confirmed')<>'waitlist';
    v_status:=case when v_confirmed < coalesce(v_capacity,20) then 'confirmed' else 'waitlist' end;
    insert into public.tournament_players(tournament_id,player_id,present,registration_status,registered_at,registered_by_player_id)
    values(p_tournament_id,v_guest_id,true,v_status,now(),p_player_id)
    on conflict (tournament_id,player_id) do update set present=true,registered_by_player_id=coalesce(public.tournament_players.registered_by_player_id,p_player_id);
    insert into public.team_players(team_id,player_id) values(v_team,v_guest_id);
    v_guest_id:=null;
  end loop;

  return v_team;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.previous_registration_guests(p_token uuid, p_host uuid)
 RETURNS TABLE(id uuid, name text, own boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select p.id,p.name,coalesce(p.guest_of_player_id=h.id,false) or exists(select from public.tournament_players r where r.player_id=p.id and r.registered_by_player_id=h.id)
 from public.workspaces w join public.players h on h.workspace_id=w.id and h.id=p_host and h.is_group_member join public.players p on p.workspace_id=w.id and not p.is_group_member
 where p.id <> '424e024a-c6b3-4715-865b-f14c1cef5762'::uuid and p.id <> 'e7ca3ea6-3254-4b72-9dda-56a8dbb1db68'::uuid and (not h.guest_creation_blocked or p.active) and w.public_enabled and w.public_token=p_token and (p.guest_of_player_id is not null or exists(select from public.tournament_players r where r.player_id=p.id))
 order by 3 desc,p.name,p.id
$function$
;
