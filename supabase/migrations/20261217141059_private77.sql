CREATE OR REPLACE FUNCTION public.public_community_swe_details_v2(p_swe_id uuid, p_token uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_swe record; v_count int;
begin
 select s.visibility,s.status,s.third_half_active,s.cooler_cents,s.cooler_url,s.creator_user_id,s.payment_url,coalesce(nullif(trim(g.nickname),''),nullif(trim(g.display_name),''),'Organisateur SWÉ') as organizer_name,s.venue_kind,s.id,s.title,s.start_at,s.max_players,s.onsite_entry_fee_cents,s.terrain_label,
        case when s.venue_kind='complex' then c.name else v.name end as venue_name,
        case when s.venue_kind='complex' then coalesce(c.address,c.city) else v.address end as venue_address,
        case when s.venue_kind='complex' then c.latitude when v.share_on_swe then v.latitude else null end as venue_latitude,
        case when s.venue_kind='complex' then c.longitude when v.share_on_swe then v.longitude else null end as venue_longitude
 into v_swe from public.community_swes s
 left join public.global_player_profiles g on g.id=s.creator_global_player_id
 left join public.sports_complexes c on c.id=s.complex_id
 left join public.community_venues v on v.id=s.community_venue_id
 where s.id=p_swe_id and (s.visibility='public' or s.creator_user_id=auth.uid() or exists(select from public.community_swe_participants p join public.global_player_profiles gp on gp.id=p.global_player_id where p.swe_id=s.id and gp.user_id=auth.uid() and p.status in ('confirmed','invited','expired'))) and s.status in ('open','finished');
 if not found then return jsonb_build_object('available',false,'private_only',exists(select from public.community_swes where id=p_swe_id and visibility='private' and status='open' and start_at>now())); end if;
 if v_swe.status='finished' or v_swe.start_at<=now() then
 return jsonb_build_object('available',false,'closed',true,'title',v_swe.title,'start_at',v_swe.start_at,'finished',v_swe.status='finished','review',(select n.id from public.swe_organizer_notifications_v54 n where n.community_id=p_swe_id and n.recipient_user_id=auth.uid() and n.has_review limit 1));end if;
 select (select count(*) from public.community_swe_participants p where p.swe_id=p_swe_id and p.status='confirmed')
      + (select count(*) from public.community_swe_guest_registrations g where g.swe_id=p_swe_id) into v_count;
 return jsonb_build_object('available',true,'private_only',v_swe.visibility='private','my_status',(select p.status from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id where p.swe_id=p_swe_id and g.user_id=auth.uid()),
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
end $function$
;
