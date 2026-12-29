-- Match compositions are drafts until the organizer explicitly publishes this exact draw.
-- The approved roster never exposes internal player IDs, vote keys or guest cancellation tokens.
create or replace function private.published_simple_swe_teams_v1(p_swe_id uuid,p_token uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
 with approved as (
  select s.id,s.generated_teams as teams
  from public.community_swes s
  where s.id=p_swe_id and s.status in ('open','finished')
    and s.generated_teams->>'published_at' is not null
    and (
      (auth.uid() is not null and s.creator_user_id=auth.uid())
      or exists(select 1 from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id
          where p.swe_id=s.id and p.status='confirmed' and g.user_id=auth.uid())
      or (p_token is not null and exists(select 1 from public.community_swe_guest_registrations r
          where r.swe_id=s.id and r.cancel_hash=sha256(convert_to(p_token::text,'UTF8'))))
    )
 ), roster as (
  select md5(p_swe_id::text||'member:'||p.global_player_id::text) as vote_key,
         coalesce(nullif(trim(g.display_name),''),'Joueur SWÉ') as original_name,
         coalesce(nullif(trim(g.nickname),''),nullif(trim(g.first_name),''),'Joueur SWÉ') as name, 'member'::text as type
  from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id
  join approved a on a.id=p.swe_id where p.status='confirmed'
  union all
  select md5(p_swe_id::text||'guest:'||r.id::text),r.display_name,r.display_name,'guest'::text
  from public.community_swe_guest_registrations r join approved a on a.id=r.swe_id
 )
 select jsonb_build_object('published_at',approved.teams->>'published_at') ||
  (select jsonb_object_agg(k,coalesce((
   select jsonb_agg(jsonb_build_object('name',coalesce(
       (select r.name from roster r where r.type=e.player->>'type' and (r.vote_key=e.player->>'vote_key' or (e.player->>'vote_key' is null and r.original_name=e.player->>'name')) order by r.vote_key limit 1),'Joueur SWÉ'),
       'type',case when e.player->>'type'='guest' then 'guest' else 'member' end) order by e.ord)
   from jsonb_array_elements(coalesce(approved.teams->k,'[]'::jsonb)) with ordinality as e(player,ord)
  ),'[]'::jsonb)) from unnest(array['a','b','substitutes']) as fields(k))
 from approved
$$;
revoke all on function private.published_simple_swe_teams_v1(uuid,uuid) from public,anon,authenticated;

create or replace function public.publish_community_swe_teams_v1(p_swe_id uuid,p_generated_at text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.community_swes%rowtype; n integer;
begin
 if auth.uid() is null then raise exception 'Connexion requise'; end if;
 select * into s from public.community_swes where id=p_swe_id and creator_user_id=auth.uid() for update;
 if not found then raise exception 'Publication réservée à l’organisateur'; end if;
 if s.status<>'open' then raise exception 'Ce match est terminé ou annulé'; end if;
 if s.generated_teams is null or p_generated_at is null or s.generated_teams->>'generated_at' is distinct from p_generated_at
 then raise exception 'Le tirage a changé. Actualise et vérifie les compositions.'; end if;
 select (select count(*) from public.community_swe_participants where swe_id=s.id and status='confirmed')+
        (select count(*) from public.community_swe_guest_registrations where swe_id=s.id) into n;
 if n<>s.max_players or jsonb_typeof(s.generated_teams->'a') is distinct from 'array' or jsonb_typeof(s.generated_teams->'b') is distinct from 'array'
 then raise exception 'L’effectif a changé. Génère à nouveau les équipes.';end if;
 if jsonb_array_length(s.generated_teams->'a')+jsonb_array_length(s.generated_teams->'b')+coalesce(jsonb_array_length(s.generated_teams->'substitutes'),0)<>n
 then raise exception 'Composition incomplète. Génère à nouveau les équipes.'; end if;
 if s.generated_teams->>'published_at' is null then
  update public.community_swes set generated_teams=jsonb_set(generated_teams,'{published_at}',to_jsonb(now()),true) where id=s.id returning generated_teams into s.generated_teams;
 end if;
 return jsonb_build_object('published_at',s.generated_teams->>'published_at');
end $$;
revoke all on function public.publish_community_swe_teams_v1(uuid,text) from public,anon,authenticated;
grant execute on function public.publish_community_swe_teams_v1(uuid,text) to authenticated;

-- Only an actual change to the confirmed roster invalidates a draw, not a waiting-list
-- request, invitation, or cooler response. Any re-generation already replaces the JSON.
create or replace function public.invalidate_community_swe_teams_v1()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='community_swe_participants' then
   if tg_op='INSERT' and new.status<>'confirmed' then return new; end if;
   if tg_op='DELETE' and old.status<>'confirmed' then return old; end if;
   if tg_op='UPDATE' then
     if old.status<>'confirmed' and new.status<>'confirmed' then return new; end if;
     if old.status=new.status and old.swe_id=new.swe_id and old.global_player_id=new.global_player_id then return new; end if;
   end if;
 else
   if tg_op='UPDATE' and old.swe_id=new.swe_id and old.display_name=new.display_name then return new; end if;
 end if;
 if tg_op<>'INSERT' then update public.community_swes set generated_teams=null where id=old.swe_id and generated_teams is not null; end if;
 if tg_op<>'DELETE' then update public.community_swes set generated_teams=null where id=new.swe_id and generated_teams is not null;end if;
 return coalesce(new,old);
end $$;
revoke all on function public.invalidate_community_swe_teams_v1() from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.details78(p_swe_id uuid, key78 uuid, p_token uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_swe record; v_count int;
begin
 select s.moderation_mode,s.visibility,s.status,s.score81,s.third_half_active,s.cooler_cents,s.cooler_url,s.creator_user_id,s.payment_url,coalesce(nullif(trim(g.nickname),''),nullif(trim(g.display_name),''),'Organisateur SWÉ') as organizer_name,s.venue_kind,s.id,s.title,s.start_at,s.max_players,s.onsite_entry_fee_cents,s.terrain_label,
        case when s.venue_kind='complex' then c.name else v.name end as venue_name,
        case when s.venue_kind='complex' then coalesce(c.address,c.city) else v.address end as venue_address,
        case when s.venue_kind='complex' then c.latitude when v.share_on_swe then v.latitude else null end as venue_latitude,
        case when s.venue_kind='complex' then c.longitude when v.share_on_swe then v.longitude else null end as venue_longitude
 into v_swe from public.community_swes s
 left join public.global_player_profiles g on g.id=s.creator_global_player_id
 left join public.sports_complexes c on c.id=s.complex_id
 left join public.community_venues v on v.id=s.community_venue_id
 where s.id=p_swe_id and (s.visibility='public' or exists(select from private.link78 where sid=s.id and secret=key78) or exists(select from public.community_swe_guest_registrations where swe_id=s.id and cancel_hash=sha256(convert_to(p_token::text,'UTF8'))) or s.creator_user_id=auth.uid() or exists(select from public.community_swe_participants p join public.global_player_profiles gp on gp.id=p.global_player_id where p.swe_id=s.id and gp.user_id=auth.uid() and p.status in ('confirmed','invited','expired','waiting','requested'))) and s.status in ('open','finished','closed');
 if not found then return jsonb_build_object('available',false,'private_only',exists(select from public.community_swes where id=p_swe_id and visibility='private' and status='open' and start_at>now())); end if;
 if v_swe.status in ('closed','finished') or v_swe.start_at<=now() then
 return jsonb_build_object('available',false,'closed',true,'published_teams',private.published_simple_swe_teams_v1(p_swe_id,p_token),'expired',v_swe.status='closed','score81',v_swe.score81,'title',v_swe.title,'start_at',v_swe.start_at,'finished',v_swe.status='finished','review',(select n.id from public.swe_organizer_notifications_v54 n where n.community_id=p_swe_id and n.recipient_user_id=auth.uid() and n.has_review limit 1));end if;
 select (select count(*) from public.community_swe_participants p where p.swe_id=p_swe_id and p.status='confirmed')
      + (select count(*) from public.community_swe_guest_registrations g where g.swe_id=p_swe_id) into v_count;
 return jsonb_build_object('available',true,'published_teams',private.published_simple_swe_teams_v1(p_swe_id,p_token),'mode78',case when v_swe.visibility='public' then v_swe.moderation_mode when exists(select from private.link78 where sid=p_swe_id and secret=key78) then 'link' else 'private' end,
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
        'start_at',s.start_at,'score81',s.score81,'status',case when s.status='closed' and s.start_at<=now() then 'expired' else s.status end,'max_players',s.max_players,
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
        'id',s.id,'title',s.title,'start_at',s.start_at,'visibility',s.visibility,'status',p.status,'match_status',s.status,'max_players',s.max_players,'published_teams',private.published_simple_swe_teams_v1(s.id,null),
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
