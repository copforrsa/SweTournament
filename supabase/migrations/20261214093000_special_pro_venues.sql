create or replace function public.can_create_community_venue()
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (coalesce(private.is_platform_super_admin(),false) or exists(
 select 1 from public.workspaces w left join public.workspace_billing b on b.workspace_id=w.id
 left join public.workspace_commercial_access c on c.workspace_id=w.id
 left join public.platform_subscription_plans p on p.code=case when b.subscription_status is null then c.subscription_plan else b.plan_code end
 where w.owner_user_id=auth.uid() and (
 (p.active and not p.is_free and
 ((b.subscription_status='active' and (b.current_period_end is null or b.current_period_end>now())) or (b.subscription_status is null and c.downgraded_at is null and c.subscription_plan in ('standard','pro'))))
 or (c.special_access_enabled and b.plan_code='pro_dev' and b.subscription_status in ('trialing','active') and (b.current_period_end is null or b.current_period_end>now()) and private.is_workspace_admin(w.id))
 )))
$$;
