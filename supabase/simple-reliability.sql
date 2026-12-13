alter table public.community_swe_withdrawals add column if not exists is_late boolean not null default false;
create unique index if not exists swe_one_late_per_match on public.community_swe_withdrawals(global_player_id,swe_id) where is_late;
alter table public.community_swe_guest_registrations add column if not exists cancel_hash bytea;
create unique index if not exists swe_unique_cancel_key on public.community_swe_guest_registrations(swe_id,cancel_hash) where cancel_hash is not null;
create table if not exists private.swe_guest_departures(
 id uuid primary key default gen_random_uuid(),swe_id uuid not null references public.community_swes on delete cascade,
 withdrawn_at timestamptz not null default now(),reason text not null,is_late boolean not null);
revoke all on private.swe_guest_departures from public,anon,authenticated;

create or replace function private.swe_late_if_full(s public.community_swes)
returns boolean language sql stable set search_path='' as $$
 select s.start_at>now() and s.start_at<=now()+interval '2 hours' and
 (select count(*) from public.community_swe_participants where swe_id=s.id and status='confirmed')+
 (select count(*) from public.community_swe_guest_registrations where swe_id=s.id)>=s.max_players
$$;
revoke all on function private.swe_late_if_full(public.community_swes) from public,anon,authenticated;

create or replace function public.withdraw_from_community_swe(p_swe_id uuid,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare gp uuid; s public.community_swes%rowtype; mins int; late boolean; old_status text;
begin
 select id into gp from public.global_player_profiles where user_id=auth.uid();
 if gp is null then raise exception 'Connexion requise';end if;
 select * into s from public.community_swes where id=p_swe_id for update;
 if not found or s.status<>'open' or s.start_at<=now() then raise exception 'Désinscription fermée';end if;
 select status into old_status from public.community_swe_participants where swe_id=s.id and global_player_id=gp for update;
 if not found or old_status not in ('confirmed','requested','invited') then raise exception 'Participation introuvable';end if;
 p_reason:=btrim(regexp_replace(coalesce(p_reason,''),'[[:space:]]+',' ','g'));
 if length(p_reason) not between 1 and 300 then raise exception 'Précise le motif de ton retrait (300 caractères maximum).';end if;
 late:=old_status='confirmed' and private.swe_late_if_full(s) and not exists(select 1 from public.community_swe_withdrawals where global_player_id=gp and swe_id=s.id and is_late);
 mins:=floor(extract(epoch from (s.start_at-now()))/60)::int;
 update public.community_swe_participants set status='withdrawn',withdrawn_at=now(),responded_at=now() where swe_id=s.id and global_player_id=gp;
 insert into public.community_swe_withdrawals(swe_id,global_player_id,reason,minutes_before_start,is_late) values(s.id,gp,p_reason,mins,late);
 return jsonb_build_object('status','withdrawn','minutes_before_start',mins,'late',late);
end $$;

CREATE OR REPLACE FUNCTION private.swe_community_last_minute_withdrawal_notify_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_owner uuid;v_start timestamptz;v_title text;v_name text;v_workspace uuid;
begin
 select creator_user_id,start_at,title into v_owner,v_start,v_title from public.community_swes where id=new.swe_id;
 if v_owner is null or not new.is_late then return new;end if;
 select coalesce(nullif(btrim(g.first_name),''),nullif(btrim(g.display_name),''),'Un joueur') into v_name
 from public.global_player_profiles g where g.id=new.global_player_id;
 insert into public.community_swe_organizer_alerts_v1(swe_id,recipient_user_id,player_name,minutes_before_start)
 values(new.swe_id,v_owner,coalesce(v_name,'Un joueur'),new.minutes_before_start);
 select id into v_workspace from public.workspaces where owner_user_id=v_owner limit 1;
 if v_workspace is null then
   select workspace_id into v_workspace from public.workspace_members where user_id=v_owner and active=true order by case when role='admin' then 0 else 1 end limit 1;
 end if;
 if v_workspace is not null then
  insert into public.swe_organizer_notifications_v54(recipient_user_id,workspace_id,tournament_id,event_type,title,body)
  values(v_owner,v_workspace,null,'late_withdrawal','🚨 Désistement de dernière minute',
   coalesce(v_name,'Un joueur')||' se désiste de '||coalesce(v_title,'SWÉ')||'.');
 end if;
 return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.public_join_community_swe_guest_v2(p_swe_id uuid, p_display_name text,p_token uuid)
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
 if not found or v_swe.visibility<>'public' or v_swe.status<>'open' or v_swe.start_at<=now()
 then raise exception 'Ce SWÉ n’accepte plus les inscriptions'; end if;
 if exists(select 1 from public.community_swe_guest_registrations where swe_id=p_swe_id and normalized_name=lower(v_name))
 then raise exception 'Ce nom est déjà inscrit à ce SWÉ'; end if;
 select (select count(*) from public.community_swe_participants where swe_id=p_swe_id and status='confirmed')
       +(select count(*) from public.community_swe_guest_registrations where swe_id=p_swe_id) into v_count;
 if v_count >= v_swe.max_players then raise exception 'Ce SWÉ est complet'; end if;
 insert into public.community_swe_guest_registrations(swe_id,display_name,cancel_hash) values(p_swe_id,v_name,sha256(convert_to(p_token::text,'UTF8')));
 return 'registered';
end $function$
;
create or replace function public.leave_swe_guest_v1(p_swe_id uuid,p_token uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.community_swes%rowtype; late boolean; guest text;
begin
 select * into s from public.community_swes where id=p_swe_id for update;
 if not found or s.visibility<>'public' or s.status<>'open' or s.start_at<=now() then raise exception 'Désinscription fermée';end if;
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
end $$;
grant execute on function public.leave_swe_guest_v1(uuid,uuid,text),public.public_join_community_swe_guest_v2(uuid,text,uuid) to anon,authenticated;
revoke execute on function public.withdraw_from_community_swe(uuid,text) from public,anon;
grant execute on function public.withdraw_from_community_swe(uuid,text) to authenticated;
CREATE OR REPLACE FUNCTION public.public_community_swe_details_v2(p_swe_id uuid,p_token uuid default null)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_swe record; v_count int;
begin
 select s.payment_url,coalesce(nullif(trim(g.nickname),''),nullif(trim(g.display_name),''),'Organisateur SWÉ') as organizer_name,s.venue_kind,s.id,s.title,s.start_at,s.max_players,s.onsite_entry_fee_cents,s.terrain_label,
        case when s.venue_kind='complex' then c.name else v.name end as venue_name,
        case when s.venue_kind='complex' then coalesce(c.address,c.city) else v.address end as venue_address
 into v_swe from public.community_swes s
 left join public.global_player_profiles g on g.id=s.creator_global_player_id
 left join public.sports_complexes c on c.id=s.complex_id
 left join public.community_venues v on v.id=s.community_venue_id
 where s.id=p_swe_id and s.visibility='public' and s.status='open' and s.start_at>now();
 if not found then return jsonb_build_object('available',false); end if;
 select (select count(*) from public.community_swe_participants p where p.swe_id=p_swe_id and p.status='confirmed')
      + (select count(*) from public.community_swe_guest_registrations g where g.swe_id=p_swe_id) into v_count;
 return jsonb_build_object('available',true,'my_status',(select p.status from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id where p.swe_id=p_swe_id and g.user_id=auth.uid()),
   'my_guest',exists(select 1 from public.community_swe_guest_registrations where swe_id=p_swe_id and cancel_hash=sha256(convert_to(p_token::text,'UTF8'))),
   'late_if_leave',v_count>=v_swe.max_players and v_swe.start_at<=now()+interval '2 hours',
   'players',coalesce((select jsonb_agg(q.label order by q.label) from (
     select coalesce(nullif(trim(g.nickname),''),nullif(trim(g.first_name),''),'Joueur SWÉ') label from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id where p.swe_id=p_swe_id and p.status='confirmed'
     union all select display_name from public.community_swe_guest_registrations where swe_id=p_swe_id
   ) q),'[]'::jsonb),
   'organizer_name',v_swe.organizer_name,'payment_url',v_swe.payment_url,'venue_kind',v_swe.venue_kind,'id',v_swe.id,'title',v_swe.title,
   'start_at',v_swe.start_at,'max_players',v_swe.max_players,'confirmed',v_count,
   'remaining',greatest(0,v_swe.max_players-v_count),'terrain_label',v_swe.terrain_label,
   'venue_name',v_swe.venue_name,'venue_address',v_swe.venue_address,
   'onsite_entry_fee_cents',v_swe.onsite_entry_fee_cents);
end $function$
;
CREATE OR REPLACE FUNCTION public.admin_get_workspace_player_reliability(p_workspace_id uuid)
 RETURNS TABLE(player_id uuid, player_name text, group_player_code text, public_player_id text, local_late_withdrawals_12m integer, linked_late_withdrawals_12m integer, linked_late_withdrawals_total integer, last_late_withdrawal_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
begin
 if not private.is_workspace_admin(p_workspace_id) then raise exception 'Accès réservé à l’administrateur';end if;
 return query
 select p.id,p.name::text,p.group_player_code::text,g.public_player_id::text,
  ((select count(*) from public.player_withdrawal_events e where e.player_id=p.id and e.reason='late_withdrawal' and e.created_at>=now()-interval '12 months')
    +(select count(*) from public.player_historical_withdrawals_v1 h where h.player_id=p.id and h.reason='late_withdrawal' and h.approximate_period<>'avant la création de l’application'))::integer,
  ((select count(*) from public.player_withdrawal_events e where e.reason='late_withdrawal' and e.created_at>=now()-interval '12 months' and ((p.global_player_id is not null and e.global_player_id=p.global_player_id) or (p.global_player_id is null and e.player_id=p.id))) + (select count(*) from public.community_swe_withdrawals w where w.global_player_id=p.global_player_id and w.is_late and w.withdrawn_at>=now()-interval '12 months')
    +(select count(*) from public.player_historical_withdrawals_v1 h where h.player_id=p.id and h.reason='late_withdrawal' and h.approximate_period<>'avant la création de l’application'))::integer,
  ((select count(*) from public.player_withdrawal_events e where e.reason='late_withdrawal' and ((p.global_player_id is not null and e.global_player_id=p.global_player_id) or (p.global_player_id is null and e.player_id=p.id))) + (select count(*) from public.community_swe_withdrawals w where w.global_player_id=p.global_player_id and w.is_late)
    +(select count(*) from public.player_historical_withdrawals_v1 h where h.player_id=p.id and h.reason='late_withdrawal'))::integer,
  greatest((select max(e.created_at) from public.player_withdrawal_events e where e.reason='late_withdrawal' and ((p.global_player_id is not null and e.global_player_id=p.global_player_id) or (p.global_player_id is null and e.player_id=p.id))),(select max(w.withdrawn_at) from public.community_swe_withdrawals w where w.global_player_id=p.global_player_id and w.is_late))
 from public.players p left join public.global_player_profiles g on g.id=p.global_player_id
 where p.workspace_id=p_workspace_id;
end $function$
;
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
$function$
;
CREATE OR REPLACE FUNCTION public.get_my_player_reliability()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_gid uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select id into v_gid from public.global_player_profiles where user_id=auth.uid();
  if v_gid is null then return jsonb_build_object('late_withdrawals_total',0,'events','[]'::jsonb); end if;
  return jsonb_build_object(
    'late_withdrawals_total',(select count(*) from public.player_withdrawal_events where global_player_id=v_gid and reason='late_withdrawal')+(select count(*) from public.community_swe_withdrawals where global_player_id=v_gid and is_late),
    'events',coalesce((select jsonb_agg(jsonb_build_object('tournament_name',e.name,'tournament_date',e.tournament_date,'reason',e.reason,'note',e.note,'created_at',e.created_at) order by e.created_at desc) from (select t.name,t.tournament_date,e.reason,e.note,e.created_at from public.player_withdrawal_events e join public.tournaments t on t.id=e.tournament_id where e.global_player_id=v_gid
      union all select s.title,(s.start_at at time zone 'America/Martinique')::date,'late_withdrawal',w.reason,w.withdrawn_at from public.community_swe_withdrawals w join public.community_swes s on s.id=w.swe_id where w.global_player_id=v_gid and w.is_late) e),'[]'::jsonb)
  );
end $function$
;
CREATE OR REPLACE FUNCTION public.admin_player_identity_cards_v52(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if not private.is_workspace_admin(p_workspace_id) then raise exception 'Réservé à l’administrateur du groupe'; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
 'player_id',p.id,'name',p.name,'member',p.is_group_member,
 'guest_of',host.name,'first_name',gp.first_name,'last_name',gp.last_name,
 'nickname',gp.nickname,'birth_date',gp.birth_date,'avatar_url',gp.avatar_url,
 'skill_level',gp.self_skill_level,
 'simple_late',(select count(*) from public.community_swe_withdrawals w where w.global_player_id=p.global_player_id and w.is_late),
 'late_withdrawals',coalesce(stats.late,0),
 'eligible_registrations',coalesce(stats.total,0),
 'late_withdrawal_pct',case when coalesce(stats.total,0)>0 then round(stats.late::numeric*100/stats.total,1) else null end
 ) order by p.name),'[]'::jsonb) into result
 from public.players p left join public.global_player_profiles gp on gp.id=p.global_player_id
 left join public.players host on host.id=p.guest_of_player_id
 left join lateral (
 select count(*) filter(where tp.deregistered_at is not null and tp.deregistered_at>= (t.tournament_date::timestamp + coalesce(t.start_time,time '09:00') - interval '24 hours') and tp.deregistered_at < (t.tournament_date::timestamp + coalesce(t.start_time,time '09:00'))) as late,
 count(*) as total
 from public.tournament_players tp join public.tournaments t on t.id=tp.tournament_id
 where tp.player_id=p.id and t.tournament_date<current_date and tp.registered_at<=(t.tournament_date::timestamp + coalesce(t.start_time,time '09:00') - interval '24 hours')
 )stats on true
 where p.workspace_id=p_workspace_id;
 return result;
end $function$
;
grant execute on function public.public_community_swe_details_v2(uuid,uuid) to anon,authenticated;

CREATE OR REPLACE FUNCTION public.public_join_community_swe_member_v1(p_swe_id uuid)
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
 if not found or v_swe.visibility<>'public' or v_swe.status<>'open' or v_swe.start_at<=now()
 then raise exception 'Ce SWÉ n’accepte plus les inscriptions'; end if;
 select status into v_existing from public.community_swe_participants where swe_id=p_swe_id and global_player_id=v_profile;
 if v_existing in ('confirmed','requested') then
   return case when v_existing='confirmed' then 'already_registered' else 'already_pending' end;
 end if;
 select (select count(*) from public.community_swe_participants where swe_id=p_swe_id and status='confirmed')
       +(select count(*) from public.community_swe_guest_registrations where swe_id=p_swe_id) into v_count;
 if v_count >= v_swe.max_players then raise exception 'Ce SWÉ est complet'; end if;
 insert into public.community_swe_participants(swe_id,global_player_id,status,responded_at)
 values(p_swe_id,v_profile,'confirmed',now())
 on conflict(swe_id,global_player_id) do update set status='confirmed',responded_at=now(),withdrawn_at=null;
 return 'registered';
end $function$
;
