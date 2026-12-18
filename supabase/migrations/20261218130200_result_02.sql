CREATE OR REPLACE FUNCTION public.generate_community_swe_teams_v1(p_swe_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 v_swe public.community_swes%rowtype;
 v_roster jsonb;
 v_teams jsonb;
 v_count integer;
 v_seed text := gen_random_uuid()::text;
begin
 if auth.uid() is null then raise exception 'Connexion requise'; end if;
 select * into v_swe from public.community_swes where id=p_swe_id for update;
 if not found or v_swe.creator_user_id <> auth.uid()
 then raise exception 'Ce SWÉ ne peut pas être organisé depuis ce compte'; end if;
 if v_swe.status <> 'open'
 then raise exception 'Le match est déjà commencé ou terminé'; end if;

 select jsonb_agg(jsonb_build_object('name',r.player_name,'type',r.type,'vote_key',md5(p_swe_id::text||r.player_key)) order by md5(r.player_key||v_seed))
 into v_roster from (
   select 'member:'||p.global_player_id::text as player_key,
          coalesce(nullif(trim(g.display_name),''),'Joueur SWÉ') as player_name,
          'member'::text as type
   from public.community_swe_participants p
   join public.global_player_profiles g on g.id=p.global_player_id
   where p.swe_id=p_swe_id and p.status='confirmed'
   union all
   select 'guest:'||q.id::text, q.display_name,'guest'::text
   from public.community_swe_guest_registrations q
   where q.swe_id=p_swe_id
 ) r;
 v_count:=coalesce(jsonb_array_length(v_roster),0);
 if v_count<>v_swe.max_players then
   raise exception 'Il faut % joueurs inscrits pour générer les équipes (% actuellement)',v_swe.max_players,v_count;
 end if;

 select jsonb_build_object(
   'a',coalesce(jsonb_agg(player order by num) filter(where num<=v_count-v_count%2 and num%2=1),'[]'::jsonb),
   'b',coalesce(jsonb_agg(player order by num) filter(where num<=v_count-v_count%2 and num%2=0),'[]'::jsonb),
   'substitutes',coalesce(jsonb_agg(player order by num) filter(where num>v_count-v_count%2),'[]'::jsonb),
   'generated_at',now()
 ) into v_teams from (
   select value as player,num
   from jsonb_array_elements(v_roster) with ordinality as entries(value,num)
 ) ordered;
 update public.community_swes set generated_teams=v_teams where id=p_swe_id;
 return v_teams;
end $function$
;
CREATE OR REPLACE FUNCTION public.finish_community_swe_v1(p_swe_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  update public.community_swes
     set status='finished',finished_at=now(),updated_at=now()
   where id=p_swe_id and creator_user_id=auth.uid() and status='open' and score81 is not null and generated_teams is not null and private.full81(community_swes);
  if not found then raise exception 'SWÉ introuvable ou déjà terminé'; end if;
  return jsonb_build_object('status','finished');
end $function$
;
create function public.result81(sid uuid,a integer,b integer) returns void language plpgsql security definer set search_path='' as $$
begin
 if a is null or b is null or least(a,b)<0 then raise exception 'Renseigne les deux scores';end if;
 update public.community_swes s set score81=a::text||' – '||b::text where id=sid and creator_user_id=auth.uid() and status='open' and private.full81(s) and generated_teams is not null;
 if not found then raise exception 'Vérifie les inscriptions et le tirage des équipes';end if;
 perform public.finish_community_swe_v1(sid);
end $$;
create function public.remove81(sid uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.community_swes where id=sid and creator_user_id=auth.uid() for update;
 delete from public.community_swes s where id=sid and creator_user_id=auth.uid() and status in ('open','closed') and not private.full81(s);
 if not found then raise exception 'Seul un SWÉ incomplet peut être supprimé';end if;
end $$;
CREATE OR REPLACE FUNCTION public.delete_league_session_admin(p_tournament_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare
  v_workspace_id uuid;
  v_league_id uuid;
begin
  select workspace_id, league_id
    into v_workspace_id, v_league_id
  from public.tournaments
  where id = p_tournament_id
    and format = 'league';

  if v_workspace_id is null or v_league_id is null then
    raise exception 'Swé de Ligue introuvable';
  end if;

  if not private.is_workspace_admin(v_workspace_id) then
    raise exception 'Suppression réservée à l’administrateur de l’espace';
  end if;

  perform 1 from public.tournaments where id=p_tournament_id for update;
  if exists(select from public.tournaments t where t.id=p_tournament_id and (t.status='finished' or private.fullleague81(t) or exists(select from public.matches where tournament_id=t.id))) then raise exception 'Match complet ou déjà tiré';end if;
  delete from public.tournaments where id = p_tournament_id;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.league_action66(tid66 uuid, act text, ids uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tournaments; link uuid; total int;
begin
 select * into t from public.tournaments where id=tid66 and format='league' and (private.is_workspace_admin(workspace_id) or (act='draw' and (private.is_workspace_operational_admin(workspace_id) or private.coorganizer_has_permission(workspace_id,'generate_teams')))) for update;
 if auth.uid() is null or t.id is null then raise exception 'Accès refusé';end if;
 if act='off' then delete from private.league_share66 where tid=t.id;return '{}'::jsonb;end if;
 if act='share' then insert into private.league_share66(tid) values(t.id) on conflict do nothing; select token into link from private.league_share66 where tid=t.id;return jsonb_build_object('token',link);end if;
 if t.expired81 or t.status='finished' or not exists(select from public.leagues where id=t.league_id and status<>'finished') or exists(select from public.teams where tournament_id=t.id) then raise exception 'Tirage déjà effectué ou compétition terminée';end if;
 if act='draw' then
 if (select count(*) from public.tournament_players where tournament_id=t.id and present and registration_status='confirmed')<2*coalesce(t.team_size,5) then raise exception 'Il manque des joueurs confirmés';end if;
 update public.global_player_tournament_invites set status='cancelled' where tournament_id=t.id and status='pending';
 return public.generate_league_two_teams(t.id);
 elsif act='invite' and t.registration_open and (t.registration_deadline is null or t.registration_deadline>now()) then
 insert into public.global_player_tournament_invites(global_player_id,workspace_id,tournament_id,invited_by,message,status,created_at)
 select distinct p.global_player_id,t.workspace_id,t.id,auth.uid(),'Rejoins le prochain SWÉ de ligue','pending',now() from public.players p where p.workspace_id=t.workspace_id and p.id=any(ids) and p.active and p.is_group_member and p.global_player_id is not null and not exists(select from public.tournament_players a where a.tournament_id=t.id and a.player_id=p.id and a.present)
 on conflict(global_player_id,tournament_id) do nothing;
 get diagnostics total=row_count;
 return jsonb_build_object('sent',total);
 end if;
 raise exception 'Inscriptions fermées';
end $function$
;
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
  if v_unique_invites > p_max_players-1 and exists(
 select from unnest(p_invite_public_ids) code where not exists(
 select from public.workspace_members wm join public.players p on p.workspace_id=wm.workspace_id join public.global_player_profiles g on g.id=p.global_player_id
 where wm.user_id=auth.uid() and wm.active and wm.role='admin' and p.active and p.is_group_member and g.public_player_id=upper(trim(code)))) then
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
$function$
;
