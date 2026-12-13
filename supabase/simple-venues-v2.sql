create or replace function public.can_create_community_venue() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (coalesce(private.is_platform_super_admin(),false) or exists(
 select 1 from public.workspaces w left join public.workspace_billing b on b.workspace_id=w.id
 left join public.workspace_commercial_access c on c.workspace_id=w.id
 join public.platform_subscription_plans p on p.code=case when b.subscription_status is null then c.subscription_plan else b.plan_code end
 where w.owner_user_id=auth.uid() and p.active and not p.is_free and
 ((b.subscription_status='active' and (b.current_period_end is null or b.current_period_end>now())) or (b.subscription_status is null and c.downgraded_at is null and c.subscription_plan in ('standard','pro')))))
$$;
revoke insert,update,delete on public.community_venues from anon,authenticated;
create or replace function public.create_community_venue(p_name text,p_address text,p_latitude numeric,p_longitude numeric,p_photo_url text,p_share_on_swe boolean default true)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid; admin_user boolean:=private.is_platform_super_admin();
begin
 if not public.can_create_community_venue() then raise exception 'Un abonnement payant actif est nécessaire pour ajouter un lieu.'; end if;
 if length(trim(coalesce(p_name,''))) not between 2 and 100 or length(trim(coalesce(p_address,''))) not between 5 and 250 then raise exception 'Nom et adresse du lieu requis.'; end if;
 if p_latitude is null or p_longitude is null or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then raise exception 'Coordonnées GPS invalides.'; end if;
 insert into public.community_venues(name,address,latitude,longitude,photo_url,share_on_swe,owner_user_id,status)
 values(trim(p_name),trim(p_address),p_latitude,p_longitude,case when p_photo_url like 'https://%' then p_photo_url else '' end,coalesce(p_share_on_swe,false),auth.uid(),
 case when admin_user or not coalesce(p_share_on_swe,false) then 'active' else 'pending_review' end) returning id into result;
 return result;
end $$;
create or replace function public.manage_simple_venues_v1(p_id uuid default null,p_status text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or private.is_platform_super_admin() is not true then raise exception 'Super admin requis';end if;
 if p_id is not null then
  if p_status is null or p_status not in ('active','hidden') then raise exception 'Statut invalide';end if;
  update public.community_venues set status=p_status,updated_at=now() where id=p_id and share_on_swe;
  if not found then raise exception 'Lieu introuvable ou privé';end if;
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'address',v.address,'latitude',v.latitude,'longitude',v.longitude,'status',v.status,'shared',v.share_on_swe,'owner',coalesce(g.nickname,g.display_name,g.public_player_id::text,'Organisateur'),'created_at',v.created_at) order by (v.status='pending_review') desc,v.created_at desc) from public.community_venues v left join public.global_player_profiles g on g.user_id=v.owner_user_id),'[]'::jsonb);
end $$;
revoke all on function public.manage_simple_venues_v1(uuid,text),public.create_community_venue(text,text,numeric,numeric,text,boolean) from public,anon;
grant execute on function public.manage_simple_venues_v1(uuid,text),public.create_community_venue(text,text,numeric,numeric,text,boolean) to authenticated;
CREATE OR REPLACE FUNCTION public.create_community_swe(p_title text, p_visibility text, p_venue_kind text, p_venue_id uuid, p_start_at timestamp with time zone, p_max_players integer DEFAULT 10)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare v_profile uuid; v_id uuid; v_manual boolean; v_complex uuid; v_cv uuid;
begin
 if auth.uid() is null then raise exception 'Connexion requise'; end if;
 select id into v_profile from public.global_player_profiles where user_id=auth.uid();
 if v_profile is null then raise exception 'Crée d’abord ton ID SWÉ'; end if;
 if p_visibility not in ('public','private') then raise exception 'Visibilité invalide'; end if;
 if p_start_at<=now() then raise exception 'La date doit être future'; end if;
 if p_venue_kind='complex' then
   select id into v_complex from public.sports_complexes where id=p_venue_id and active=true and allow_community_swe=true;
   if v_complex is null then raise exception 'Complexe non disponible pour créer un SWÉ'; end if;
 elsif p_venue_kind='community' then
   select id into v_cv from public.community_venues where id=p_venue_id and ((status='active' and share_on_swe=true) or (owner_user_id=auth.uid() and public.can_create_community_venue() and status<>'hidden'));
   if v_cv is null then raise exception 'Lieu non disponible ou non partagé'; end if;
 else raise exception 'Type de lieu invalide'; end if;
 v_manual:=public.community_swe_manual_moderation_allowed();
 insert into public.community_swes(title,creator_user_id,creator_global_player_id,visibility,moderation_mode,venue_kind,complex_id,community_venue_id,start_at,max_players)
 values(trim(coalesce(nullif(p_title,''),'SWÉ')),auth.uid(),v_profile,p_visibility,case when v_manual then 'manual' else 'auto' end,p_venue_kind,v_complex,v_cv,p_start_at,greatest(2,least(coalesce(p_max_players,10),35))) returning id into v_id;
 insert into public.community_swe_participants(swe_id,global_player_id,status,responded_at) values(v_id,v_profile,'confirmed',now());
 return jsonb_build_object('id',v_id,'moderation_mode',case when v_manual then 'manual' else 'auto' end);
end $function$
;
CREATE OR REPLACE FUNCTION public.create_community_swe_v2(p_title text, p_visibility text, p_venue_kind text, p_venue_id uuid, p_start_at timestamp with time zone, p_max_players integer DEFAULT 10, p_reservation_reference text DEFAULT NULL::text, p_third_half_requested boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_profile uuid;
  v_id uuid;
  v_manual boolean;
  v_complex uuid;
  v_cv uuid;
  v_fee integer := 0;
  v_third_half boolean := false;
  v_local timestamp;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select id into v_profile from public.global_player_profiles where user_id=auth.uid();
  if v_profile is null then raise exception 'Crée d’abord ton ID SWÉ'; end if;
  if p_visibility not in ('public','private') then raise exception 'Visibilité invalide'; end if;
  if p_start_at<=now() then raise exception 'La date doit être future'; end if;
  if p_max_players is null or p_max_players not between 2 and 35 then raise exception 'Un match simple accepte entre 2 et 35 joueurs'; end if;

  if p_venue_kind='complex' then
    select id into v_complex from public.sports_complexes where id=p_venue_id and active=true and allow_community_swe=true;
    if v_complex is null then raise exception 'Complexe non disponible pour créer un SWÉ'; end if;
    v_local := p_start_at at time zone 'America/Martinique';
    select case when extract(dow from v_local)=0 then coalesce(onsite_sunday_price_cents,0) else coalesce(onsite_weekday_price_cents,0) end
      into v_fee from public.sports_complexes where id=v_complex;
  elsif p_venue_kind='community' then
    select id into v_cv from public.community_venues where id=p_venue_id and ((status='active' and share_on_swe=true) or (owner_user_id=auth.uid() and public.can_create_community_venue() and status<>'hidden'));
    if v_cv is null then raise exception 'Lieu non disponible ou non partagé'; end if;
  else
    raise exception 'Type de lieu invalide';
  end if;

  if coalesce(p_third_half_requested,false) then
    select exists(
      select 1
      from public.workspace_members wm
      join public.workspace_entitlements e on e.workspace_id=wm.workspace_id
      where wm.user_id=auth.uid() and wm.active=true and wm.role='admin' and coalesce(e.third_half_enabled,false)=true
    ) into v_third_half;
  end if;

  v_manual:=public.community_swe_manual_moderation_allowed();
  insert into public.community_swes(
    title,creator_user_id,creator_global_player_id,visibility,moderation_mode,
    venue_kind,complex_id,community_venue_id,start_at,max_players,
    reservation_reference,onsite_entry_fee_cents,third_half_active
  ) values(
    trim(coalesce(nullif(p_title,''),'SWÉ simple')),auth.uid(),v_profile,p_visibility,
    case when v_manual then 'manual' else 'auto' end,
    p_venue_kind,v_complex,v_cv,p_start_at,p_max_players,
    nullif(trim(coalesce(p_reservation_reference,'')),''),coalesce(v_fee,0),v_third_half
  ) returning id into v_id;

  insert into public.community_swe_participants(swe_id,global_player_id,status,responded_at)
  values(v_id,v_profile,'confirmed',now());

  return jsonb_build_object(
    'id',v_id,
    'moderation_mode',case when v_manual then 'manual' else 'auto' end,
    'onsite_entry_fee_cents',coalesce(v_fee,0),
    'third_half_active',v_third_half
  );
end $function$
;
CREATE OR REPLACE FUNCTION public.create_community_swe_v3(p_title text, p_visibility text, p_venue_kind text, p_venue_id uuid, p_start_at timestamp with time zone, p_max_players integer DEFAULT 10, p_reservation_reference text DEFAULT NULL::text, p_third_half_requested boolean DEFAULT false, p_invite_public_ids text[] DEFAULT '{}'::text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_profile uuid;
  v_id uuid;
  v_manual boolean;
  v_complex uuid;
  v_cv uuid;
  v_fee integer := 0;
  v_third_half boolean := false;
  v_local timestamp;
  v_invite_count integer := 0;
  v_unique_invites integer := 0;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select id into v_profile from public.global_player_profiles where user_id=auth.uid();
  if v_profile is null then raise exception 'Crée d’abord ton ID SWÉ'; end if;
  if p_visibility not in ('public','private') then raise exception 'Visibilité invalide'; end if;
  if p_start_at<=now() then raise exception 'La date doit être future'; end if;
  if p_max_players is null or p_max_players not between 2 and 35 then raise exception 'Un match simple accepte entre 2 et 35 joueurs'; end if;

  select count(distinct upper(trim(x))) into v_unique_invites
  from unnest(coalesce(p_invite_public_ids,'{}'::text[])) x
  where nullif(trim(x),'') is not null;
  if v_unique_invites > p_max_players-1 then
    raise exception 'Trop d’invitations : % maximum pour un match de % joueurs',p_max_players-1,p_max_players;
  end if;

  if p_venue_kind='complex' then
    select id into v_complex from public.sports_complexes where id=p_venue_id and active=true and allow_community_swe=true;
    if v_complex is null then raise exception 'Complexe non disponible pour créer un SWÉ'; end if;
    v_local := p_start_at at time zone 'America/Martinique';
    select case when extract(dow from v_local)=0 then coalesce(onsite_sunday_price_cents,0) else coalesce(onsite_weekday_price_cents,0) end
      into v_fee from public.sports_complexes where id=v_complex;
  elsif p_venue_kind='community' then
    select id into v_cv from public.community_venues where id=p_venue_id and ((status='active' and share_on_swe=true) or (owner_user_id=auth.uid() and public.can_create_community_venue() and status<>'hidden'));
    if v_cv is null then raise exception 'Lieu non disponible ou non partagé'; end if;
  else
    raise exception 'Type de lieu invalide';
  end if;

  if coalesce(p_third_half_requested,false) then
    select exists(
      select 1
      from public.workspace_members wm
      join public.workspace_entitlements e on e.workspace_id=wm.workspace_id
      where wm.user_id=auth.uid() and wm.active=true and wm.role='admin' and coalesce(e.third_half_enabled,false)=true
    ) into v_third_half;
  end if;

  v_manual:=public.community_swe_manual_moderation_allowed();
  insert into public.community_swes(
    title,creator_user_id,creator_global_player_id,visibility,moderation_mode,
    venue_kind,complex_id,community_venue_id,start_at,max_players,
    reservation_reference,onsite_entry_fee_cents,third_half_active
  ) values(
    trim(coalesce(nullif(p_title,''),'SWÉ simple')),auth.uid(),v_profile,p_visibility,
    case when v_manual then 'manual' else 'auto' end,
    p_venue_kind,v_complex,v_cv,p_start_at,p_max_players,
    nullif(trim(coalesce(p_reservation_reference,'')),''),coalesce(v_fee,0),v_third_half
  ) returning id into v_id;

  insert into public.community_swe_participants(swe_id,global_player_id,status,responded_at)
  values(v_id,v_profile,'confirmed',now());

  insert into public.community_swe_participants(swe_id,global_player_id,status,invited_by_user_id)
  select v_id,g.id,'invited',auth.uid()
  from public.global_player_profiles g
  join (
    select distinct upper(trim(x)) as code
    from unnest(coalesce(p_invite_public_ids,'{}'::text[])) x
    where nullif(trim(x),'') is not null
  ) q on upper(g.public_player_id)=q.code
  where g.id<>v_profile
    and coalesce(g.identity_status,'active') in ('active','confirmed')
  on conflict(swe_id,global_player_id) do nothing;
  get diagnostics v_invite_count = row_count;

  return jsonb_build_object(
    'id',v_id,
    'moderation_mode',case when v_manual then 'manual' else 'auto' end,
    'onsite_entry_fee_cents',coalesce(v_fee,0),
    'third_half_active',v_third_half,
    'invite_count',v_invite_count
  );
end
$function$
;
CREATE OR REPLACE FUNCTION public.create_community_swe_v3(p_title text, p_visibility text, p_venue_kind text, p_venue_id uuid, p_start_at timestamp with time zone, p_max_players integer DEFAULT 10, p_reservation_reference text DEFAULT NULL::text, p_third_half_requested boolean DEFAULT false, p_invite_public_ids text[] DEFAULT '{}'::text[], p_terrain_label text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_profile uuid;
  v_id uuid;
  v_manual boolean;
  v_complex uuid;
  v_cv uuid;
  v_fee integer := 0;
  v_third_half boolean := false;
  v_local timestamp;
  v_invite_count integer := 0;
  v_unique_invites integer := 0;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select id into v_profile from public.global_player_profiles where user_id=auth.uid();
  if v_profile is null then raise exception 'Crée d’abord ton ID SWÉ'; end if;
  if p_visibility not in ('public','private') then raise exception 'Visibilité invalide'; end if;
  if p_start_at<=now() then raise exception 'La date doit être future'; end if;
  if p_max_players is null or p_max_players not between 2 and 35 then raise exception 'Un match simple accepte entre 2 et 35 joueurs'; end if;

  select count(distinct upper(trim(x))) into v_unique_invites
  from unnest(coalesce(p_invite_public_ids,'{}'::text[])) x
  where nullif(trim(x),'') is not null;
  if v_unique_invites > p_max_players-1 then
    raise exception 'Trop d’invitations : % maximum pour un match de % joueurs',p_max_players-1,p_max_players;
  end if;

  if p_venue_kind='complex' then
    select id into v_complex from public.sports_complexes where id=p_venue_id and active=true and allow_community_swe=true;
    if v_complex is null then raise exception 'Complexe non disponible pour créer un SWÉ'; end if;
    v_local := p_start_at at time zone 'America/Martinique';
    v_fee := case when extract(isodow from v_local) in (6,7) then 500
      when v_local::time >= time '21:30' then 700 else 1000 end;
    if nullif(trim(coalesce(p_terrain_label,'')),'') is null then raise exception 'Choisis un terrain'; end if;
    if not exists (select 1 from public.sports_pitches sp where sp.complex_id=v_complex and sp.active=true and sp.name=p_terrain_label) then
      raise exception 'Terrain non disponible dans ce complexe'; end if;
  elsif p_venue_kind='community' then
    select id into v_cv from public.community_venues where id=p_venue_id and ((status='active' and share_on_swe=true) or (owner_user_id=auth.uid() and public.can_create_community_venue() and status<>'hidden'));
    if v_cv is null then raise exception 'Lieu non disponible ou non partagé'; end if;
  else
    raise exception 'Type de lieu invalide';
  end if;

  if p_venue_kind='community' then v_fee:=0; end if;

  if coalesce(p_third_half_requested,false) then
    select exists(
      select 1
      from public.workspace_members wm
      join public.workspace_entitlements e on e.workspace_id=wm.workspace_id
      where wm.user_id=auth.uid() and wm.active=true and wm.role='admin' and coalesce(e.third_half_enabled,false)=true
    ) into v_third_half;
  end if;

  v_manual:=public.community_swe_manual_moderation_allowed();
  insert into public.community_swes(
    title,creator_user_id,creator_global_player_id,visibility,moderation_mode,
    venue_kind,complex_id,community_venue_id,start_at,max_players,
    reservation_reference,onsite_entry_fee_cents,third_half_active,terrain_label
  ) values(
    trim(coalesce(nullif(p_title,''),'SWÉ simple')),auth.uid(),v_profile,p_visibility,
    case when v_manual then 'manual' else 'auto' end,
    p_venue_kind,v_complex,v_cv,p_start_at,p_max_players,
    nullif(trim(coalesce(p_reservation_reference,'')),''),coalesce(v_fee,0),v_third_half,
    nullif(trim(coalesce(p_terrain_label,'')),'')
  ) returning id into v_id;

  insert into public.community_swe_participants(swe_id,global_player_id,status,responded_at)
  values(v_id,v_profile,'confirmed',now());

  insert into public.community_swe_participants(swe_id,global_player_id,status,invited_by_user_id)
  select v_id,g.id,'invited',auth.uid()
  from public.global_player_profiles g
  join (
    select distinct upper(trim(x)) as code
    from unnest(coalesce(p_invite_public_ids,'{}'::text[])) x
    where nullif(trim(x),'') is not null
  ) q on upper(g.public_player_id)=q.code
  where g.id<>v_profile
    and coalesce(g.identity_status,'active') in ('active','confirmed')
  on conflict(swe_id,global_player_id) do nothing;
  get diagnostics v_invite_count = row_count;

  return jsonb_build_object(
    'id',v_id,
    'moderation_mode',case when v_manual then 'manual' else 'auto' end,
    'onsite_entry_fee_cents',coalesce(v_fee,0),
    'third_half_active',v_third_half,
    'invite_count',v_invite_count
  );
end
$function$
;
CREATE OR REPLACE FUNCTION public.get_community_swe_venues()
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
select jsonb_build_object(
 'can_create',public.can_create_community_venue(),'is_super',private.is_platform_super_admin(),'complexes',coalesce((select jsonb_agg(jsonb_build_object(
   'id',c.id,'name',c.name,'address',c.address,'city',c.city,
   'latitude',c.latitude,'longitude',c.longitude,
   'onsite_sunday_price_cents',coalesce(c.onsite_sunday_price_cents,0),
   'onsite_weekday_price_cents',coalesce(c.onsite_weekday_price_cents,0),
   'pitches',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) order by p.sort_order,p.name) from public.sports_pitches p where p.complex_id=c.id and p.active=true),'[]'::jsonb)
 ) order by c.name) from public.sports_complexes c where c.active=true and c.allow_community_swe=true),'[]'::jsonb),
 'venues',coalesce((select jsonb_agg(jsonb_build_object(
   'id',v.id,'name',v.name,'address',v.address,'latitude',v.latitude,'longitude',v.longitude,'photo_url',v.photo_url,'mine',v.owner_user_id=auth.uid(),'status',v.status,'shared',v.share_on_swe
 ) order by v.name) from public.community_venues v where (v.status='active' and v.share_on_swe=true) or (v.owner_user_id=auth.uid() and public.can_create_community_venue() and v.status<>'hidden')),'[]'::jsonb)
); $function$
;
CREATE OR REPLACE FUNCTION public.public_community_swe_details_v1(p_swe_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_swe record; v_count int;
begin
 select s.venue_kind,s.id,s.title,s.start_at,s.max_players,s.onsite_entry_fee_cents,s.terrain_label,
        case when s.venue_kind='complex' then c.name else v.name end as venue_name,
        case when s.venue_kind='complex' then coalesce(c.address,c.city) else v.address end as venue_address
 into v_swe from public.community_swes s
 left join public.sports_complexes c on c.id=s.complex_id
 left join public.community_venues v on v.id=s.community_venue_id
 where s.id=p_swe_id and s.visibility='public' and s.status='open' and s.start_at>now();
 if not found then return jsonb_build_object('available',false); end if;
 select (select count(*) from public.community_swe_participants p where p.swe_id=p_swe_id and p.status='confirmed')
      + (select count(*) from public.community_swe_guest_registrations g where g.swe_id=p_swe_id) into v_count;
 return jsonb_build_object('available',true,'venue_kind',v_swe.venue_kind,'id',v_swe.id,'title',v_swe.title,
   'start_at',v_swe.start_at,'max_players',v_swe.max_players,'confirmed',v_count,
   'remaining',greatest(0,v_swe.max_players-v_count),'terrain_label',v_swe.terrain_label,
   'venue_name',v_swe.venue_name,'venue_address',v_swe.venue_address,
   'onsite_entry_fee_cents',v_swe.onsite_entry_fee_cents);
end $function$
;
