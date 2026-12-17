create table private.link78(sid uuid primary key references public.community_swes on delete cascade, secret uuid not null default gen_random_uuid());
revoke all on private.link78 from public,anon,authenticated;
alter table public.community_swe_participants drop constraint community_swe_participants_status_check,add constraint community_swe_participants_status_check check(status in ('invited','requested','confirmed','declined','withdrawn','rejected','expired','waiting'));
create function public.mode78(sid78 uuid,mode78 text) returns uuid language plpgsql security definer set search_path='' as $$
declare k uuid;
begin
 perform 1 from public.community_swes where id=sid78 and creator_user_id=auth.uid() and status='open' and start_at>now() for update;
 if not found or mode78 is null or mode78 not in ('public','manual','private','link') then raise exception 'Modification impossible';end if;
 update public.community_swes set visibility=case when mode78 in ('public','manual') then 'public' else 'private' end,moderation_mode=case when mode78='manual' then 'manual' else 'auto' end where id=sid78;
 delete from private.link78 where sid=sid78;
 if mode78='link' then insert into private.link78(sid) values(sid78) returning secret into k;end if;
 return k;
end $$;
revoke all on function public.mode78(uuid,text) from public,anon;
grant execute on function public.mode78(uuid,text) to authenticated;
CREATE OR REPLACE FUNCTION public.create_community_swe_v4(p_title text, p_visibility text, p_venue_kind text, p_venue_id uuid, p_start_at timestamp with time zone, p_max_players integer DEFAULT 10, p_reservation_reference text DEFAULT NULL::text, p_third_half_requested boolean DEFAULT false, p_invite_public_ids text[] DEFAULT '{}'::text[], p_terrain_label text DEFAULT NULL::text, p_payment_url text DEFAULT NULL::text)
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
  if p_visibility not in ('public','private','manual','link') then raise exception 'Visibilité invalide'; end if;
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

  v_manual:=p_visibility='manual';
  p_payment_url:=nullif(btrim(p_payment_url),'');
  if p_payment_url is not null and (length(p_payment_url)>2048 or p_payment_url !~ '^https://([a-zA-Z0-9-]+[.])+[a-zA-Z]{2,63}([/?#][^[:space:][:cntrl:]]*)?$' or position(chr(92) in p_payment_url)>0) then
    raise exception 'Lien de paiement HTTPS invalide';
  end if;
  insert into public.community_swes(
    title,creator_user_id,creator_global_player_id,visibility,moderation_mode,
    venue_kind,complex_id,community_venue_id,start_at,max_players,
    reservation_reference,onsite_entry_fee_cents,third_half_active,terrain_label,payment_url
  ) values(
    trim(coalesce(nullif(p_title,''),'SWÉ simple')),auth.uid(),v_profile,case when p_visibility in ('link','private') then 'private' else 'public' end,
    case when v_manual then 'manual' else 'auto' end,
    p_venue_kind,v_complex,v_cv,p_start_at,p_max_players,
    nullif(trim(coalesce(p_reservation_reference,'')),''),coalesce(v_fee,0),v_third_half,
    nullif(trim(coalesce(p_terrain_label,'')),''),p_payment_url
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
  if p_visibility='link' then insert into private.link78(sid) values(v_id);end if;

  return jsonb_build_object(
    'id',v_id,'key78',(select secret from private.link78 where sid=v_id),
    'moderation_mode',case when v_manual then 'manual' else 'auto' end,
    'onsite_entry_fee_cents',coalesce(v_fee,0),
    'third_half_active',v_third_half,
    'invite_count',v_invite_count
  );
end
$function$;
CREATE OR REPLACE FUNCTION public.get_my_community_swes_v2()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_gp uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select id into v_gp from public.global_player_profiles where user_id=auth.uid();
  return jsonb_build_object(
    'can_invite_available',private.swe_available_invites_entitled_v1(),
    'simple_late_count',(select count(*) from public.community_swe_withdrawals where global_player_id=v_gp and is_late),
    'created',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',s.id,'title',s.title,'visibility',s.visibility,'moderation_mode',s.moderation_mode,'key78',(select secret from private.link78 where sid=s.id),'queue78',(select count(*) from public.community_swe_participants where swe_id=s.id and status='waiting'),
        'start_at',s.start_at,'status',s.status,'max_players',s.max_players,
        'confirmed',((select count(*) from public.community_swe_participants p where p.swe_id=s.id and p.status='confirmed') + (select count(*) from public.community_swe_guest_registrations g where g.swe_id=s.id)),
        'roster',coalesce((select jsonb_agg(jsonb_build_object(
           'name',coalesce(nullif(trim(g.nickname),''),nullif(trim(g.first_name),''),'Joueur SWÉ'),
           'status',p.status,
           'late',(select count(*) from public.community_swe_withdrawals w where w.global_player_id=g.id and w.is_late)
             +(select count(*) from public.player_withdrawal_events e where e.global_player_id=g.id and e.reason='late_withdrawal')
          ) order by g.nickname) from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id where p.swe_id=s.id and p.status in ('confirmed','requested')),'[]'::jsonb),
        'generated_teams',s.generated_teams, 'guest_names',coalesce((select jsonb_agg(g.display_name order by g.created_at) from public.community_swe_guest_registrations g where g.swe_id=s.id),'[]'::jsonb),
        'invitees',coalesce((select jsonb_agg(jsonb_build_object('name',coalesce(nullif(trim(g.nickname),''),nullif(trim(g.display_name),''),nullif(trim(g.first_name),''),g.public_player_id,'Joueur SWÉ'),'status',p.status) order by p.requested_at)
        from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id
        where p.swe_id=s.id and g.user_id is distinct from s.creator_user_id and (p.status='invited' or p.invited_by_user_id=s.creator_user_id)),'[]'::jsonb),
        'invited',(select count(*) from public.community_swe_participants p where p.swe_id=s.id and p.status='invited'),
        'requests',(select count(*) from public.community_swe_participants p where p.swe_id=s.id and p.status='requested'),
        'venue_kind',s.venue_kind,
        'venue_id',case when s.venue_kind='complex' then s.complex_id else s.community_venue_id end,
        'venue_name',case when s.venue_kind='complex' then c.name else cv.name end,
        'venue_address',case when s.venue_kind='complex' then coalesce(c.address,c.city) else cv.address end,
        'terrain_label',s.terrain_label,
        'reservation_reference',s.reservation_reference,
        'onsite_entry_fee_cents',s.onsite_entry_fee_cents,
        'third_half_active',s.third_half_active
      ) order by s.start_at)
      from public.community_swes s
      left join public.sports_complexes c on c.id=s.complex_id
      left join public.community_venues cv on cv.id=s.community_venue_id
      where s.creator_user_id=auth.uid()
    ),'[]'::jsonb),
    'participations',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',s.id,'title',s.title,'start_at',s.start_at,'visibility',s.visibility,'status',p.status,'match_status',s.status,'max_players',s.max_players,
        'venue_name',case when s.venue_kind='complex' then c.name else cv.name end,
        'terrain_label',s.terrain_label
      ) order by s.start_at)
      from public.community_swe_participants p
      join public.community_swes s on s.id=p.swe_id
      left join public.sports_complexes c on c.id=s.complex_id
      left join public.community_venues cv on cv.id=s.community_venue_id
      where p.global_player_id=v_gp
    ),'[]'::jsonb)
  );
end
$function$;
create function private.full78(sid uuid) returns boolean language sql set search_path='' as $$
select (select count(*) from public.community_swe_participants where swe_id=sid and status='confirmed')+(select count(*) from public.community_swe_guest_registrations where swe_id=sid)>=(select max_players from public.community_swes where id=sid)
$$;
create function private.seat78() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status<>'confirmed' or (tg_op='UPDATE' and old.status='confirmed') then return new;end if;
 perform 1 from public.community_swes where id=new.swe_id for update;
 if private.full78(new.swe_id) then new.status:='waiting';new.requested_at:=clock_timestamp();end if;
 return new;
end $$;
create trigger seat78 before insert or update of status on public.community_swe_participants for each row execute function private.seat78();
create function private.change78() returns trigger language plpgsql security definer set search_path='' as $$
declare s public.community_swes;uid uuid;label text;sid uuid;departed boolean:=false;
begin
 if tg_op='DELETE' then sid:=old.swe_id;departed:=true;
 else
 sid:=new.swe_id;
 if tg_op='UPDATE' and old.status=new.status then return new;end if;
 departed:=tg_op='UPDATE' and old.status='confirmed' and new.status='withdrawn';
 end if;
 select * into s from public.community_swes where id=sid and status='open' and start_at>now() for update;
 if not found then return null;end if;
 if departed then
 if not private.full78(sid) then
 update public.community_swe_participants set status='confirmed',responded_at=now() where swe_id=sid and global_player_id=(select global_player_id from public.community_swe_participants where swe_id=sid and status='waiting' order by requested_at,global_player_id limit 1 for update);
 end if;
 uid:=s.creator_user_id;label:='Désistement · Vérifie la liste des joueurs';
 elsif new.status='requested' then uid:=s.creator_user_id;label:='Nouvelle demande à valider';
 elsif new.status in ('confirmed','waiting','rejected') then
 select user_id into uid from public.global_player_profiles where id=new.global_player_id;
 label:=case when new.status='waiting' then 'Tu es sur la liste d’attente' when new.status='rejected' then 'Demande refusée' when tg_op='UPDATE' and old.status='waiting' then 'Une place se libère, tu es inscrit !' else 'Inscription confirmée' end;
 if uid=s.creator_user_id then return null;end if;
 end if;
 if uid is not null then insert into public.swe_organizer_notifications_v54(recipient_user_id,community_id,event_type,title,body) values(uid,sid,'seat78',label,s.title||' · '||to_char(s.start_at at time zone 'America/Martinique','DD/MM à HH24:MI'));end if;
 return null;
end $$;
create trigger change78 after insert or update of status on public.community_swe_participants for each row execute function private.change78();
create trigger guest78 after delete on public.community_swe_guest_registrations for each row execute function private.change78();
CREATE OR REPLACE FUNCTION public.details78(p_swe_id uuid, key78 uuid, p_token uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_swe record; v_count int;
begin
 select s.moderation_mode,s.visibility,s.status,s.third_half_active,s.cooler_cents,s.cooler_url,s.creator_user_id,s.payment_url,coalesce(nullif(trim(g.nickname),''),nullif(trim(g.display_name),''),'Organisateur SWÉ') as organizer_name,s.venue_kind,s.id,s.title,s.start_at,s.max_players,s.onsite_entry_fee_cents,s.terrain_label,
        case when s.venue_kind='complex' then c.name else v.name end as venue_name,
        case when s.venue_kind='complex' then coalesce(c.address,c.city) else v.address end as venue_address,
        case when s.venue_kind='complex' then c.latitude when v.share_on_swe then v.latitude else null end as venue_latitude,
        case when s.venue_kind='complex' then c.longitude when v.share_on_swe then v.longitude else null end as venue_longitude
 into v_swe from public.community_swes s
 left join public.global_player_profiles g on g.id=s.creator_global_player_id
 left join public.sports_complexes c on c.id=s.complex_id
 left join public.community_venues v on v.id=s.community_venue_id
 where s.id=p_swe_id and (s.visibility='public' or exists(select from private.link78 where sid=s.id and secret=key78) or exists(select from public.community_swe_guest_registrations where swe_id=s.id and cancel_hash=sha256(convert_to(p_token::text,'UTF8'))) or s.creator_user_id=auth.uid() or exists(select from public.community_swe_participants p join public.global_player_profiles gp on gp.id=p.global_player_id where p.swe_id=s.id and gp.user_id=auth.uid() and p.status in ('confirmed','invited','expired','waiting','requested'))) and s.status in ('open','finished');
 if not found then return jsonb_build_object('available',false,'private_only',exists(select from public.community_swes where id=p_swe_id and visibility='private' and status='open' and start_at>now())); end if;
 if v_swe.status='finished' or v_swe.start_at<=now() then
 return jsonb_build_object('available',false,'closed',true,'title',v_swe.title,'start_at',v_swe.start_at,'finished',v_swe.status='finished','review',(select n.id from public.swe_organizer_notifications_v54 n where n.community_id=p_swe_id and n.recipient_user_id=auth.uid() and n.has_review limit 1));end if;
 select (select count(*) from public.community_swe_participants p where p.swe_id=p_swe_id and p.status='confirmed')
      + (select count(*) from public.community_swe_guest_registrations g where g.swe_id=p_swe_id) into v_count;
 return jsonb_build_object('available',true,'mode78',case when v_swe.visibility='public' then v_swe.moderation_mode when exists(select from private.link78 where sid=p_swe_id and secret=key78) then 'link' else 'private' end,
 'waiting78',(select count(*) from public.community_swe_participants where swe_id=p_swe_id and status='waiting'),
 'rank78',(select pos from (select global_player_id,row_number() over(order by requested_at,global_player_id) pos from public.community_swe_participants where swe_id=p_swe_id and status='waiting') q join public.global_player_profiles gp on gp.id=q.global_player_id where gp.user_id=auth.uid()),'private_only',v_swe.visibility='private','my_status',(select p.status from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id where p.swe_id=p_swe_id and g.user_id=auth.uid()),
   'my_guest',exists(select 1 from public.community_swe_guest_registrations where swe_id=p_swe_id and cancel_hash=sha256(convert_to(p_token::text,'UTF8'))),
   'late_if_leave',v_count>=v_swe.max_players and v_swe.start_at<=now()+interval '2 hours',
   'players',coalesce((select jsonb_agg(q.label order by q.label) from (
     select coalesce(nullif(trim(g.nickname),''),nullif(trim(g.first_name),''),'Joueur SWÉ') label from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id where p.swe_id=p_swe_id and p.status='confirmed'
     union all select display_name from public.community_swe_guest_registrations where swe_id=p_swe_id
   ) q),'[]'::jsonb),

 'owner',v_swe.creator_user_id=auth.uid(),
 'cooler',case when v_swe.third_half_active or private.swe_cooler_test_enabled(p_swe_id) then private.cooler_state(p_swe_id,p_token) || jsonb_build_object('cents',v_swe.cooler_cents,'url',v_swe.cooler_url,
 'joined',case when auth.uid() is not null then exists(select from public.community_swe_participants p join public.global_player_profiles g on p.global_player_id=g.id where g.user_id=auth.uid() and p.swe_id=p_swe_id and p.status='confirmed' and p.joins_cooler)
 else exists(select from public.community_swe_guest_registrations where swe_id=p_swe_id and cancel_hash=sha256(convert_to(p_token::text,'UTF8')) and joins_cooler) end) end,
 'organizer_name',v_swe.organizer_name,'payment_url',v_swe.payment_url,'venue_kind',v_swe.venue_kind,'id',v_swe.id,'title',v_swe.title,
   'start_at',v_swe.start_at,'max_players',v_swe.max_players,'confirmed',v_count,
   'remaining',greatest(0,v_swe.max_players-v_count),'terrain_label',v_swe.terrain_label,
   'venue_name',v_swe.venue_name,'venue_address',v_swe.venue_address,
   'venue_latitude',v_swe.venue_latitude,'venue_longitude',v_swe.venue_longitude,
   'onsite_entry_fee_cents',v_swe.onsite_entry_fee_cents);
end $function$;
CREATE OR REPLACE FUNCTION public.guest78(p_swe_id uuid,key78 uuid, p_display_name text, p_token uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_swe public.community_swes%rowtype; v_name text; v_count int;
begin
 if p_token is null then raise exception 'Code manquant';end if;
 if auth.uid() is not null then raise exception 'Connecte-toi comme membre pour t’inscrire'; end if;
 v_name:=btrim(regexp_replace(coalesce(p_display_name,''),'[[:space:]]+',' ','g'));
 if char_length(v_name)<2 or char_length(v_name)>80 or v_name ~ '[[:cntrl:]<>]' then
   raise exception 'Indique ton nom (2 à 80 caractères)'; end if;
 select * into v_swe from public.community_swes where id=p_swe_id for update;
 if not found or (v_swe.visibility<>'public' and not exists(select from private.link78 where sid=p_swe_id and secret=key78)) or v_swe.moderation_mode='manual' or v_swe.status<>'open' or v_swe.start_at<=now()
 then raise exception 'Ce SWÉ n’accepte plus les inscriptions'; end if;
 if exists(select 1 from public.community_swe_guest_registrations where swe_id=p_swe_id and normalized_name=lower(v_name))
 then raise exception 'Ce nom est déjà inscrit à ce SWÉ'; end if;
 select (select count(*) from public.community_swe_participants where swe_id=p_swe_id and status='confirmed')
       +(select count(*) from public.community_swe_guest_registrations where swe_id=p_swe_id) into v_count;
 if v_count >= v_swe.max_players then raise exception 'Ce SWÉ est complet'; end if;
 insert into public.community_swe_guest_registrations(swe_id,display_name,cancel_hash) values(p_swe_id,v_name,sha256(convert_to(p_token::text,'UTF8')));
 return 'registered';
end $function$;
CREATE OR REPLACE FUNCTION public.public_join_community_swe_guest_v1(p_swe_id uuid, p_display_name text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_swe public.community_swes%rowtype; v_name text; v_count int;
begin
 if auth.uid() is not null then raise exception 'Connecte-toi comme membre pour t’inscrire'; end if;
 v_name:=btrim(regexp_replace(coalesce(p_display_name,''),'[[:space:]]+',' ','g'));
 if char_length(v_name)<2 or char_length(v_name)>80 or v_name ~ '[[:cntrl:]<>]' then
   raise exception 'Indique ton nom (2 à 80 caractères)'; end if;
 select * into v_swe from public.community_swes where id=p_swe_id for update;
 if not found or v_swe.visibility<>'public' or v_swe.moderation_mode='manual' or v_swe.status<>'open' or v_swe.start_at<=now()
 then raise exception 'Ce SWÉ n’accepte plus les inscriptions'; end if;
 if exists(select 1 from public.community_swe_guest_registrations where swe_id=p_swe_id and normalized_name=lower(v_name))
 then raise exception 'Ce nom est déjà inscrit à ce SWÉ'; end if;
 select (select count(*) from public.community_swe_participants where swe_id=p_swe_id and status='confirmed')
       +(select count(*) from public.community_swe_guest_registrations where swe_id=p_swe_id) into v_count;
 if v_count >= v_swe.max_players then raise exception 'Ce SWÉ est complet'; end if;
 insert into public.community_swe_guest_registrations(swe_id,display_name) values(p_swe_id,v_name);
 return 'registered';
end $function$;
CREATE OR REPLACE FUNCTION public.public_join_community_swe_guest_v2(p_swe_id uuid, p_display_name text, p_token uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_swe public.community_swes%rowtype; v_name text; v_count int;
begin
 if p_token is null then raise exception 'Code manquant';end if;
 if auth.uid() is not null then raise exception 'Connecte-toi comme membre pour t’inscrire'; end if;
 v_name:=btrim(regexp_replace(coalesce(p_display_name,''),'[[:space:]]+',' ','g'));
 if char_length(v_name)<2 or char_length(v_name)>80 or v_name ~ '[[:cntrl:]<>]' then
   raise exception 'Indique ton nom (2 à 80 caractères)'; end if;
 select * into v_swe from public.community_swes where id=p_swe_id for update;
 if not found or v_swe.visibility<>'public' or v_swe.moderation_mode='manual' or v_swe.status<>'open' or v_swe.start_at<=now()
 then raise exception 'Ce SWÉ n’accepte plus les inscriptions'; end if;
 if exists(select 1 from public.community_swe_guest_registrations where swe_id=p_swe_id and normalized_name=lower(v_name))
 then raise exception 'Ce nom est déjà inscrit à ce SWÉ'; end if;
 select (select count(*) from public.community_swe_participants where swe_id=p_swe_id and status='confirmed')
       +(select count(*) from public.community_swe_guest_registrations where swe_id=p_swe_id) into v_count;
 if v_count >= v_swe.max_players then raise exception 'Ce SWÉ est complet'; end if;
 insert into public.community_swe_guest_registrations(swe_id,display_name,cancel_hash) values(p_swe_id,v_name,sha256(convert_to(p_token::text,'UTF8')));
 return 'registered';
end $function$;
CREATE OR REPLACE FUNCTION public.leave_swe_guest_v1(p_swe_id uuid, p_token uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.community_swes%rowtype; late boolean; guest text;
begin
 select * into s from public.community_swes where id=p_swe_id for update;
 if not found or s.status<>'open' or s.start_at<=now() then raise exception 'Désinscription fermée';end if;
 p_reason:=btrim(regexp_replace(coalesce(p_reason,''),'[[:space:]]+',' ','g'));
 if length(p_reason) not between 1 and 300 then raise exception 'Motif obligatoire';end if;
 late:=private.swe_late_if_full(s);
 delete from public.community_swe_guest_registrations where swe_id=s.id and cancel_hash=sha256(convert_to(p_token::text,'UTF8')) returning display_name into guest;
 if not found then raise exception 'Inscription introuvable sur cet appareil';end if;
 insert into private.swe_guest_departures(swe_id,reason,is_late) values(s.id,p_reason,late);
 if late then
 insert into public.community_swe_organizer_alerts_v1(swe_id,recipient_user_id,player_name,minutes_before_start)
 values(s.id,s.creator_user_id,guest,floor(extract(epoch from (s.start_at-now()))/60)::int);
 end if;
 return jsonb_build_object('status','withdrawn','late',late);
end $function$;
CREATE OR REPLACE FUNCTION public.member78(p_swe_id uuid,key78 uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_swe public.community_swes%rowtype; v_profile uuid; v_count int; v_existing text;
begin
 if auth.uid() is null then raise exception 'Connecte-toi pour t’inscrire'; end if;
 select id into v_profile from public.global_player_profiles where user_id=auth.uid();
 if v_profile is null then raise exception 'Crée ton profil joueur SWÉ avant de t’inscrire'; end if;
 select * into v_swe from public.community_swes where id=p_swe_id for update;
 if not found or (v_swe.visibility<>'public' and not exists(select from private.link78 where sid=p_swe_id and secret=key78)) or v_swe.status<>'open' or v_swe.start_at<=now()
 then raise exception 'Ce SWÉ n’accepte plus les inscriptions'; end if;
 select status into v_existing from public.community_swe_participants where swe_id=p_swe_id and global_player_id=v_profile;
 if v_existing='waiting' then return 'waiting';end if;
 if v_existing in ('confirmed','requested') then
   return case when v_existing='confirmed' then 'already_registered' else 'already_pending' end;
 end if;
 v_existing:=case when v_swe.moderation_mode='manual' and v_existing is distinct from 'invited' then 'requested' else 'confirmed' end;
 insert into public.community_swe_participants(swe_id,global_player_id,status,responded_at)
 values(p_swe_id,v_profile,v_existing,now())
 on conflict(swe_id,global_player_id) do update set status=excluded.status,requested_at=now(),responded_at=now(),withdrawn_at=null returning status into v_existing;
 return v_existing;
end $function$;
create or replace function public.public_join_community_swe_member_v1(p_swe_id uuid) returns text language sql security definer set search_path='' as $$select public.member78(p_swe_id,null)$$;
create or replace function public.request_join_community_swe(p_swe_id uuid) returns jsonb language sql security definer set search_path='' as $$select jsonb_build_object('status',public.member78(p_swe_id,null))$$;
grant execute on function public.details78(uuid,uuid,uuid),public.guest78(uuid,uuid,text,uuid) to anon,authenticated;
grant execute on function public.member78(uuid,uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.respond_community_swe_invite(p_swe_id uuid, p_accept boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_gp uuid; v_status text;
begin
 if auth.uid() is null then raise exception 'Connexion requise'; end if;
 select id into v_gp from public.global_player_profiles where user_id=auth.uid();
 if v_gp is null then raise exception 'Profil joueur introuvable'; end if;
 perform 1 from public.community_swes where id=p_swe_id and status='open' and start_at>now() for update;
 if not found then raise exception 'Invitation expirée';end if;
 select status into v_status from public.community_swe_participants where swe_id=p_swe_id and global_player_id=v_gp for update;
 if v_status is distinct from 'invited' then raise exception 'Invitation introuvable ou déjà traitée'; end if;

 update public.community_swe_participants set status=case when p_accept then 'confirmed' else 'declined' end,responded_at=now() where swe_id=p_swe_id and global_player_id=v_gp returning status into v_status;
 return jsonb_build_object('status',v_status);
end $function$;
CREATE OR REPLACE FUNCTION public.decide_community_swe_request(p_swe_id uuid, p_global_player_id uuid, p_accept boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_s public.community_swes%rowtype;
begin
 select * into v_s from public.community_swes where id=p_swe_id and creator_user_id=auth.uid() and status='open' and start_at>now() for update;
 if not found then raise exception 'Validation manuelle non autorisée'; end if;
 update public.community_swe_participants set status=case when p_accept then 'confirmed' else 'rejected' end,responded_at=now()
 where swe_id=p_swe_id and global_player_id=p_global_player_id and status='requested';
 if not found then raise exception 'Demande introuvable'; end if;
 return jsonb_build_object('status',(select status from public.community_swe_participants where swe_id=p_swe_id and global_player_id=p_global_player_id));
end $function$;
CREATE OR REPLACE FUNCTION public.swe_received_invites_v1(p_workspace uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
with me as (select id from public.global_player_profiles where user_id=auth.uid()),
inbox as (
 select 'simple' as kind,false as request,s.id,s.title,s.start_at,
 coalesce(g.nickname,g.display_name,'Organisateur') as contact,null::uuid as player,s.start_at as expires_at
 from public.community_swe_participants p join me on me.id=p.global_player_id
 join public.community_swes s on s.id=p.swe_id
 left join public.global_player_profiles g on g.id=s.creator_global_player_id
 where p.status='invited' and s.status='open' and s.start_at>now()
 union all
 select 'simple',true,s.id,s.title,s.start_at,coalesce(g.nickname,g.display_name,'Joueur'),g.id,s.start_at
 from public.community_swes s join public.community_swe_participants p on p.swe_id=s.id
 join public.global_player_profiles g on g.id=p.global_player_id
 where s.creator_user_id=auth.uid() and p.status='requested' and s.status='open' and s.start_at>now()
 union all
 select case when t.format='league' then 'league' else 'tournaments' end,false,i.id,t.name,
 (t.tournament_date+coalesce(t.start_time::time,time '00:00')) at time zone 'America/Martinique',w.name,null::uuid,coalesce(t.registration_deadline,(t.tournament_date+coalesce(t.start_time::time,time '23:59')) at time zone 'America/Martinique')
 from public.global_player_tournament_invites i join me on me.id=i.global_player_id
 join public.tournaments t on t.id=i.tournament_id and t.workspace_id=i.workspace_id
 join public.workspaces w on w.id=t.workspace_id
 where i.status='pending' and t.registration_open and t.status<>'finished' and coalesce(t.registration_deadline,(t.tournament_date+coalesce(t.start_time::time,time '23:59')) at time zone 'America/Martinique')>now() and not exists(select from public.matches m where m.tournament_id=t.id and m.status='finished' and t.format='league')
 union all
 select case when t.format='league' then 'league' else 'tournaments' end,true,r.id,t.name,
 (t.tournament_date+coalesce(t.start_time::time,time '00:00')) at time zone 'America/Martinique',coalesce(g.nickname,g.display_name,'Joueur'),null::uuid,coalesce(t.registration_deadline,(t.tournament_date+coalesce(t.start_time::time,time '23:59')) at time zone 'America/Martinique')
 from public.global_player_tournament_requests r join public.tournaments t on t.id=r.tournament_id and t.workspace_id=r.workspace_id
 join public.global_player_profiles g on g.id=r.global_player_id
 where r.workspace_id=p_workspace and private.is_workspace_admin(p_workspace) and r.status='pending' and t.registration_open and t.status<>'finished' and coalesce(t.registration_deadline,(t.tournament_date+coalesce(t.start_time::time,time '23:59')) at time zone 'America/Martinique')>now() and not exists(select from public.matches m where m.tournament_id=t.id and m.status='finished' and t.format='league')
)
select coalesce(jsonb_agg(to_jsonb(inbox) order by start_at),'[]'::jsonb) from inbox where auth.uid() is not null
$function$;
CREATE OR REPLACE FUNCTION public.withdraw_from_community_swe(p_swe_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare gp uuid; s public.community_swes%rowtype; mins int; late boolean; old_status text;
begin
 select id into gp from public.global_player_profiles where user_id=auth.uid();
 if gp is null then raise exception 'Connexion requise';end if;
 select * into s from public.community_swes where id=p_swe_id for update;
 if not found or s.status<>'open' or s.start_at<=now() then raise exception 'Désinscription fermée';end if;
 select status into old_status from public.community_swe_participants where swe_id=s.id and global_player_id=gp for update;
 if not found or old_status not in ('confirmed','requested','invited','waiting') then raise exception 'Participation introuvable';end if;
 p_reason:=btrim(regexp_replace(coalesce(p_reason,''),'[[:space:]]+',' ','g'));
 if length(p_reason) not between 1 and 300 then raise exception 'Précise le motif de ton retrait (300 caractères maximum).';end if;
 late:=old_status='confirmed' and private.swe_late_if_full(s) and not exists(select 1 from public.community_swe_withdrawals where global_player_id=gp and swe_id=s.id and is_late);
 mins:=floor(extract(epoch from (s.start_at-now()))/60)::int;
 update public.community_swe_participants set status='withdrawn',withdrawn_at=now(),responded_at=now() where swe_id=s.id and global_player_id=gp;
 insert into public.community_swe_withdrawals(swe_id,global_player_id,reason,minutes_before_start,is_late) values(s.id,gp,p_reason,mins,late);
 return jsonb_build_object('status','withdrawn','minutes_before_start',mins,'late',late);
end $function$;
