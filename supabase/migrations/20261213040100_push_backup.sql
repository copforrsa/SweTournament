create extension if not exists pg_net with schema extensions;
create table public.swe_dispatch_ticket(id uuid primary key,expires timestamptz not null);
alter table public.swe_dispatch_ticket enable row level security;
revoke all on public.swe_dispatch_ticket from public,anon,authenticated;
grant select,delete on public.swe_dispatch_ticket to service_role;
create function public.swe_dispatch_pending_v1() returns bigint language plpgsql security definer set search_path='' as $$
declare ticket uuid:=gen_random_uuid();
begin
 delete from public.swe_dispatch_ticket where expires<now();
 if not exists(select from public.swe_organizer_notifications_v54 n join public.swe_push_subscriptions s on s.user_id=n.recipient_user_id
 where n.created_at>now()-interval '15 minutes' and not exists(select from public.swe_push_deliveries d where d.notification_id=n.id and d.endpoint=s.endpoint)) then return null; end if;
 insert into public.swe_dispatch_ticket values(ticket,now()+interval '60 seconds');
 return net.http_post(url:='https://fbppesfxkvledwjemwsn.supabase.co/functions/v1/swe-push',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer dispatch-'||ticket),body:='{}',timeout_milliseconds:=30000);
end $$;
revoke all on function public.swe_dispatch_pending_v1() from public,anon,authenticated;
select cron.schedule('swe-push-pending-v1','*/2 * * * *','select public.swe_dispatch_pending_v1()');
