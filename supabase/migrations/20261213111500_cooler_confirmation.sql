alter table public.swe_cooler_orders add column checked_at timestamptz, add column check_count integer not null default 0;
create table public.swe_cooler_ticket(id uuid primary key,expires timestamptz not null);
alter table public.swe_cooler_ticket enable row level security;
revoke all on public.swe_cooler_ticket from public,anon,authenticated;
grant select,delete on public.swe_cooler_ticket to service_role;
create index swe_cooler_open_orders on public.swe_cooler_orders(checked_at) where paid_at is null and check_count<3;
create function private.swe_verify_cooler_orders() returns void language plpgsql security definer set search_path='' as $$
declare token uuid:=gen_random_uuid(); batch uuid[];
begin
 delete from public.swe_cooler_ticket where expires<now();
 with due as (select swe_id from public.swe_cooler_orders where paid_at is null and check_count<3 and
 (checked_at is null or checked_at<now()-case when check_count=1 then interval '6 minutes' else interval '22 minutes' end)
 order by checked_at nulls first limit 15 for update skip locked),
 pending as (update public.swe_cooler_orders o set checked_at=now(),check_count=check_count+1 from due where due.swe_id=o.swe_id returning o.swe_id)
 select array_agg(swe_id) into batch from pending;
 if batch is null then return;end if;
 insert into public.swe_cooler_ticket values(token,now()+interval '60 seconds');
 perform net.http_post(url:='https://fbppesfxkvledwjemwsn.supabase.co/functions/v1/stripe-swe-cooler',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer check-'||token),body:=jsonb_build_object('ids',batch),timeout_milliseconds:=30000);
end $$;
revoke all on function private.swe_verify_cooler_orders() from public,anon,authenticated;
select cron.schedule('swe-cooler-confirm','*/2 * * * *','select private.swe_verify_cooler_orders()');
