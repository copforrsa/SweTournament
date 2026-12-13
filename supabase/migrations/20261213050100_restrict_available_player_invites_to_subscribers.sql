CREATE OR REPLACE FUNCTION private.swe_available_invites_entitled_v1()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select auth.uid() is not null and exists (
 select 1 from public.workspace_members wm join public.workspace_billing wb on wb.workspace_id=wm.workspace_id
 where wm.user_id=auth.uid() and wm.active=true and wm.role='admin'
 and wb.plan_code in ('standard','pro','pro_dev')
 and wb.subscription_status in ('active','trialing')
 and (wb.current_period_end is null or wb.current_period_end>now())
 );
$function$;
revoke all on function private.swe_available_invites_entitled_v1() from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.swe_call_available_v1(p_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare m community_swes; t timestamp; total_sent int;
begin
 if not private.swe_available_invites_entitled_v1() then raise exception 'Abonnement organisateur actif requis' using errcode='42501'; end if;
 select * into m from community_swes where id=p_id and creator_user_id=auth.uid() and status='open' and visibility='public' and start_at>now() for update;
 if not found then raise exception 'SWÉ public à venir requis'; end if;
 if (select count(*) from community_swe_participants where swe_id=p_id and status='confirmed')+(select count(*) from community_swe_guest_registrations where swe_id=p_id)>=m.max_players then raise exception 'Ce SWÉ est complet'; end if;
 t:=m.start_at at time zone 'America/Martinique';
 insert into swe_organizer_notifications_v54(community_id,recipient_user_id,event_type,title,body)
 select distinct m.id,g.user_id,'available_slot','Une place pour toi ?',
 left(m.title,65)||' · '||to_char(t,'DD/MM à HH24:MI')||' · Consulte le match pour participer.'
 from global_player_profiles g join swe_weekly_slots w on w.uid=g.user_id
 where w.dow=extract(isodow from t) and t::time>=w.starts and t::time<w.ends and g.user_id<>auth.uid()
 and g.notify_upcoming_swes and coalesce(g.identity_status,'active') in ('active','confirmed')
 and not exists(select from player_unavailability a where a.global_player_id=g.id and a.active and a.unavailable_from<=t::date and (a.unavailable_until is null or a.unavailable_until>=t::date))
 and not exists(select from community_swe_participants p join community_swes c on c.id=p.swe_id where p.global_player_id=g.id and (c.id=m.id or (p.status='confirmed' and c.status<>'finished' and abs(extract(epoch from c.start_at-m.start_at))<5400)))
 and not exists(select from community_swes c where c.creator_user_id=g.user_id and c.status='open' and abs(extract(epoch from c.start_at-m.start_at))<5400)
 and not exists(select from players p join tournament_players r on r.player_id=p.id join tournaments a on a.id=r.tournament_id where p.global_player_id=g.id and r.registration_status='confirmed' and a.status<>'finished' and a.tournament_date=t::date and (a.start_time is null or abs(extract(epoch from a.start_time-t::time))<5400))
 and not exists(select from swe_organizer_notifications_v54 n join community_swes c on c.id=n.community_id where n.recipient_user_id=g.user_id and n.event_type='available_slot' and c.creator_user_id=auth.uid() and n.created_at>now()-interval '1 hour')
 on conflict do nothing;
 get diagnostics total_sent=row_count;
 return total_sent;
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
        'id',s.id,'title',s.title,'visibility',s.visibility,'moderation_mode',s.moderation_mode,
        'start_at',s.start_at,'status',s.status,'max_players',s.max_players,
        'confirmed',((select count(*) from public.community_swe_participants p where p.swe_id=s.id and p.status='confirmed') + (select count(*) from public.community_swe_guest_registrations g where g.swe_id=s.id)),
        'roster',coalesce((select jsonb_agg(jsonb_build_object(
           'name',coalesce(nullif(trim(g.nickname),''),nullif(trim(g.first_name),''),'Joueur SWÉ'),
           'status',p.status,
           'late',(select count(*) from public.community_swe_withdrawals w where w.global_player_id=g.id and w.is_late)
             +(select count(*) from public.player_withdrawal_events e where e.global_player_id=g.id and e.reason='late_withdrawal')
          ) order by g.nickname) from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id where p.swe_id=s.id and p.status in ('confirmed','requested')),'[]'::jsonb),
        'generated_teams',s.generated_teams, 'guest_names',coalesce((select jsonb_agg(g.display_name order by g.created_at) from public.community_swe_guest_registrations g where g.swe_id=s.id),'[]'::jsonb),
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
        'id',s.id,'title',s.title,'start_at',s.start_at,'visibility',s.visibility,'status',p.status,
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
