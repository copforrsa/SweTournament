create function public.manager_options_v1(p_workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if private.is_workspace_admin(p_workspace_id) is not true then raise exception 'Accès administrateur requis'; end if;
 return (
 select jsonb_build_object(
 'plan',coalesce(p.name,p.code,'Gratuit'),
 'special',coalesce(c.special_access_enabled,false),
 'trial',coalesce(c.trial_ends_at>now() and c.downgraded_at is null and not c.special_access_enabled and b.subscription_status is distinct from 'active',false),
 'paid',coalesce((select sum(quantity) from public.workspace_coorganizer_subscriptions where workspace_id=w.id and status='active' and payment_source='workspace_admin'),0),
 'invitee',coalesce((select sum(quantity) from public.workspace_coorganizer_subscriptions where workspace_id=w.id and status='active' and payment_source='invitee'),0),
 'places',public.can_create_community_venue()
 )
 from public.workspaces w left join public.workspace_billing b on b.workspace_id=w.id
 left join public.workspace_commercial_access c on c.workspace_id=w.id
 left join public.platform_subscription_plans p on p.code=case when b.subscription_status='active' and (b.current_period_end is null or b.current_period_end>now()) then b.plan_code else c.subscription_plan end
 where w.id=p_workspace_id);
end $$;
revoke all on function public.manager_options_v1(uuid) from public,anon;
grant execute on function public.manager_options_v1(uuid) to authenticated;
