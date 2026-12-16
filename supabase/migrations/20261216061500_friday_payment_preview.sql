-- Only the public payment configuration, no player or account records.
create or replace function public.friday_payment_preview52()
returns jsonb language sql stable security definer set search_path='' as $$
 select case when w.public_enabled and t.admin_payment_link_enabled and t.admin_payment_provider='Revolut'
   and t.admin_payment_link ~ '^https://revolut[.]me/[a-zA-Z0-9_-]+/?$'
   then jsonb_build_object('admin_payment_link',t.admin_payment_link,'revolut_extras',t.revolut_extras)
 end from public.tournaments t join public.workspaces w on w.id=t.workspace_id
 where w.id='3a7b90b2-46a1-4125-9e6b-f580455b5cdb' and t.revolut_saved_at is not null
 and t.status='finished'
 order by t.revolut_saved_at desc,t.id limit 1
$$;
revoke all on function public.friday_payment_preview52() from public;
grant execute on function public.friday_payment_preview52() to anon,authenticated;
