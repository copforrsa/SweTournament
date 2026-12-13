create table public.swe_weekly_slots(
 uid uuid references auth.users on delete cascade, dow smallint check(dow between 1 and 7),
 starts time, ends time, primary key(uid,dow,starts), check(ends is not null and ends>starts));
alter table public.swe_weekly_slots enable row level security;
revoke all on public.swe_weekly_slots from public,anon,authenticated;
create function public.swe_slots_v1(p_slots jsonb default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid:=auth.uid();
begin
 if u is null then raise exception 'Connexion requise'; end if;
 if p_slots is not null then
  if jsonb_typeof(p_slots)<>'array' or jsonb_array_length(p_slots)>28 then raise exception '28 créneaux maximum'; end if;
  perform pg_advisory_xact_lock(hashtext(u::text));
  delete from swe_weekly_slots where uid=u;
  insert into swe_weekly_slots select u,d,s,e from jsonb_to_recordset(p_slots) x(d smallint,s time,e time);
 end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('d',dow,'s',to_char(starts,'HH24:MI'),'e',to_char(ends,'HH24:MI')) order by dow,starts),'[]') from swe_weekly_slots where uid=u);
end $$;
alter table public.swe_organizer_notifications_v54 add column community_id uuid references public.community_swes on delete cascade,
 alter column workspace_id drop not null, add constraint swe_notification_scope check(workspace_id is not null or community_id is not null);
create unique index swe_slot_once on public.swe_organizer_notifications_v54(community_id,recipient_user_id) where community_id is not null and event_type='available_slot';
create function public.swe_call_available_v1(p_id uuid) returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare m community_swes; t timestamp; total_sent int;
begin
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
end $$;
revoke execute on function public.swe_slots_v1(jsonb),public.swe_call_available_v1(uuid) from public,anon;
grant execute on function public.swe_slots_v1(jsonb),public.swe_call_available_v1(uuid) to authenticated;
create or replace function public.my_swe_organizer_notifications_v54(p_after_id bigint default 0) returns jsonb language sql security definer set search_path='' as $$
select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'event_type',n.event_type,'created_at',n.created_at,'community_id',n.community_id) order by n.id),'[]'::jsonb)
from (select * from public.swe_organizer_notifications_v54 where recipient_user_id=auth.uid() and id>coalesce(p_after_id,0) order by id desc limit 25)n
$$;
