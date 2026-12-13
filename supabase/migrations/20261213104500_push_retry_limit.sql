create index if not exists swe_notification_fresh on public.swe_organizer_notifications_v54(created_at desc,recipient_user_id);
create table private.swe_push_attempts(
 notification_id bigint references public.swe_organizer_notifications_v54(id) on delete cascade,
 device_hash text, attempts smallint not null check(attempts between 1 and 3),
 next_try timestamptz not null, state text not null check(state in ('sending','retry','stopped','delivered')),
 primary key(notification_id,device_hash));
revoke all on private.swe_push_attempts from public,anon,authenticated;
create index swe_attempts_pending on private.swe_push_attempts(next_try) where state not in ('stopped','delivered');

create view private.swe_push_ready as
select n.id,n.recipient_user_id,n.title,n.body,n.community_id,n.has_review,s.endpoint,s.p256dh,s.auth_key
from public.swe_organizer_notifications_v54 n join public.swe_push_subscriptions s on s.user_id=n.recipient_user_id
left join private.swe_push_attempts a on a.notification_id=n.id and a.device_hash=md5(s.endpoint)
where n.created_at>now()-interval '15 minutes'
and (a.attempts is null or (a.attempts<3 and a.state not in ('stopped','delivered') and a.next_try<=now()))
and not exists(select from public.swe_push_deliveries d where d.notification_id=n.id and d.endpoint=s.endpoint);
revoke all on private.swe_push_ready from public,anon,authenticated;

create function private.swe_log_push_failure(p_id bigint,p_count int,p_reason text) returns void language sql security definer set search_path='' as $$
 insert into public.security_audit_log(workspace_id,actor_type,action,target_type,target_id,metadata)
 select n.workspace_id,'system','Échec de notification push · '||p_count||case when p_count=1 then ' tentative' else ' tentatives' end,'notification',n.id::text,
 jsonb_build_object('source','swe_push','target_name',concat_ws(' · ',coalesce(nullif(g.display_name,''),'Utilisateur SWÉ'),coalesce(g.public_player_id,n.recipient_user_id::text)),
 'evidence','Envoi arrêté · '||p_reason||' · Notification nº '||n.id||' · '||n.event_type||' · Compte '||n.recipient_user_id)
 from public.swe_organizer_notifications_v54 n left join public.global_player_profiles g on g.user_id=n.recipient_user_id where n.id=p_id limit 1
$$;
revoke all on function private.swe_log_push_failure(bigint,int,text) from public,anon,authenticated;

create function public.swe_claim_push_batch_v2() returns jsonb language sql security definer set search_path='' as $$
 with ready as materialized (select * from private.swe_push_ready order by id,endpoint limit 20),
 claimed as (
 insert into private.swe_push_attempts as a(notification_id,device_hash,attempts,next_try,state)
 select id,md5(endpoint),1,now()+interval '110 seconds','sending' from ready order by id,endpoint
 on conflict(notification_id,device_hash) do update set attempts=a.attempts+1,next_try=excluded.next_try,state='sending'
 where a.attempts<3 and a.state not in ('stopped','delivered') and a.next_try<=now()
 returning notification_id,device_hash,attempts)
 select coalesce(jsonb_agg(to_jsonb(r)||jsonb_build_object('attempt',c.attempts)),'[]') from ready r join claimed c on c.notification_id=r.id and c.device_hash=md5(r.endpoint)
$$;

create function public.swe_finish_push_v2(p_id bigint,p_endpoint text,p_attempt int,p_status int) returns void language plpgsql security definer set search_path='' as $$
declare h text:=md5(p_endpoint); permanent boolean:=p_status in (404,410);
begin
 perform 1 from private.swe_push_attempts where notification_id=p_id and device_hash=h and state='sending' and attempts=p_attempt for update;
 if not found then return;end if;
 if p_status=200 then
  insert into public.swe_push_deliveries(notification_id,endpoint) values(p_id,p_endpoint) on conflict do nothing;
  update private.swe_push_attempts set state='delivered' where notification_id=p_id and device_hash=h;
 elsif permanent or p_attempt>=3 then
  update private.swe_push_attempts set state='stopped' where notification_id=p_id and device_hash=h;
  perform private.swe_log_push_failure(p_id,p_attempt,case when permanent then 'Abonnement expiré, resynchroniser cet appareil' when p_status=0 then 'Erreur réseau ou délai dépassé' else 'Service push HTTP '||p_status end);
  if permanent then delete from public.swe_push_subscriptions where endpoint=p_endpoint and updated_at<=(select next_try-interval '110 seconds' from private.swe_push_attempts where notification_id=p_id and device_hash=h);end if;
 else
  update private.swe_push_attempts set state='retry',next_try=now()+interval '90 seconds' where notification_id=p_id and device_hash=h;
 end if;
end $$;
revoke all on function public.swe_claim_push_batch_v2(),public.swe_finish_push_v2(bigint,text,int,int) from public,anon,authenticated;
grant execute on function public.swe_claim_push_batch_v2(),public.swe_finish_push_v2(bigint,text,int,int) to service_role;

create or replace function public.swe_dispatch_pending_v1() returns bigint language plpgsql security definer set search_path='' as $$
declare ticket uuid:=gen_random_uuid();r record;
begin
 delete from public.swe_dispatch_ticket where expires<now();
 for r in update private.swe_push_attempts a set state='stopped'
 from public.swe_organizer_notifications_v54 n where a.notification_id=n.id and a.state not in ('stopped','delivered') and a.next_try<=now()
 and (a.attempts>=3 or n.created_at<=now()-interval '15 minutes') returning a.notification_id,a.attempts loop
 perform private.swe_log_push_failure(r.notification_id,r.attempts,'Délai dépassé, envoi non confirmé');
 end loop;
 if not exists(select from private.swe_push_ready) then return null;end if;
 insert into public.swe_dispatch_ticket values(ticket,now()+interval '60 seconds');
 return net.http_post(url:='https://fbppesfxkvledwjemwsn.supabase.co/functions/v1/swe-push',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer dispatch-'||ticket),body:='{}',timeout_milliseconds:=30000);
end $$;
