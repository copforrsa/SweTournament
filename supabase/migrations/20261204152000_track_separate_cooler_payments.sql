create table private.cooler_extras (
 id uuid primary key default gen_random_uuid(), tournament_id uuid not null references public.tournaments on delete cascade,
 player_id uuid not null references public.players, cents integer not null check(cents>0 and cents<=1000000),
 status text not null default 'pending' check(status in ('pending','confirmed','dismissed')), created_at timestamptz not null default now(), reviewed_at timestamptz, reviewed_by uuid
);
revoke all on private.cooler_extras from public,anon,authenticated;
create unique index cooler_extras_one_pending on private.cooler_extras(tournament_id,player_id,cents) where status='pending';
create function public.request_cooler_extra(p_token uuid,p_tournament_id uuid,p_player_id uuid,p_cents integer) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.tournaments t join public.workspaces w on w.id=t.workspace_id join public.tournament_players r on r.tournament_id=t.id where w.public_token=p_token and w.public_enabled and t.id=p_tournament_id and t.status<>'finished' and t.third_half_active and t.admin_payment_link_enabled and r.player_id=p_player_id and r.present and r.registration_status<>'cancelled') then raise exception 'Sélectionne ton inscription pour contribuer.'; end if;
 insert into private.cooler_extras(tournament_id,player_id,cents) values(p_tournament_id,p_player_id,p_cents) on conflict do nothing;
end $$;
create function public.admin_cooler_extras(p_tournament_id uuid) returns table(id uuid,player_id uuid,cents integer,status text) language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.tournaments t where t.id=p_tournament_id and private.is_workspace_admin(t.workspace_id)) then raise exception 'Accès administrateur requis'; end if;
 return query select e.id,e.player_id,e.cents,e.status from private.cooler_extras e where e.tournament_id=p_tournament_id and e.status<>'dismissed' order by (e.status='pending') desc,e.created_at;
end $$;
create function public.review_cooler_extra(p_id uuid,p_confirm boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 update private.cooler_extras e set status=case when p_confirm then 'confirmed' else 'dismissed' end,reviewed_at=now(),reviewed_by=auth.uid() from public.tournaments t where t.id=e.tournament_id and e.id=p_id and e.status='pending' and private.is_workspace_admin(t.workspace_id);
 if not found then raise exception 'Contribution déjà traitée ou accès refusé'; end if;
end $$;
revoke all on function public.admin_cooler_extras(uuid),public.review_cooler_extra(uuid,boolean) from public,anon;
grant execute on function public.admin_cooler_extras(uuid),public.review_cooler_extra(uuid,boolean) to authenticated;
grant execute on function public.request_cooler_extra(uuid,uuid,uuid,integer) to anon,authenticated;
CREATE OR REPLACE FUNCTION public.get_public_third_half_contributions_v1(p_token uuid, p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare v_result jsonb;
begin
  if not exists(
    select 1 from public.tournaments t join public.workspaces w on w.id=t.workspace_id
    where t.id=p_tournament_id and w.public_token=p_token and w.public_enabled=true and t.third_half_active=true
  ) then raise exception 'Lien de 3e mi-temps indisponible'; end if;
  with contributions as (
    select p.id player_id,p.name player_name,coalesce(gp.avatar_url,p.avatar_url) avatar_url,
      tp.third_half_contribution_mode contribution_mode,
      case when tp.third_half_contribution_mode='money' then least(500,greatest(0,coalesce(tp.third_half_pledge_cents,0))) else 0 end contribution_amount_cents,
      tp.third_half_contribution_item contribution_item
    from public.tournament_players tp
    join public.players p on p.id=tp.player_id
    left join public.global_player_profiles gp on gp.id=p.global_player_id
    where tp.tournament_id=p_tournament_id and tp.present=true and tp.registration_status<>'cancelled'
      and tp.third_half_participating=true and tp.third_half_contribution_mode in ('money','supplies')
      and not (tp.third_half_contribution_mode='money' and tp.manual_paid_at is not null and coalesce(tp.cooler_choice_cents,0)>0)
    union all
    select p.id,p.name,coalesce(gp.avatar_url,p.avatar_url),'money',tp.cooler_choice_cents,null
    from public.tournament_players tp
    join public.players p on p.id=tp.player_id
    left join public.global_player_profiles gp on gp.id=p.global_player_id
    where tp.tournament_id=p_tournament_id and tp.present and tp.registration_status<>'cancelled'
      and tp.manual_paid_at is not null and tp.cooler_choice_cents>0
    union all
    select p.id,p.name,coalesce(gp.avatar_url,p.avatar_url),f.admin_contribution_mode,
      case when f.admin_contribution_mode='money' then least(500,greatest(0,coalesce(f.admin_contribution_amount_cents,0))) else 0 end,
      f.admin_contribution_item
    from public.third_half_funds f
    join public.players p on p.id=f.admin_contribution_player_id
    left join public.global_player_profiles gp on gp.id=p.global_player_id
    where f.tournament_id=p_tournament_id and f.admin_contribution_mode in ('money','supplies')
    union all
    select p.id,p.name,coalesce(gp.avatar_url,p.avatar_url),f.responsible_contribution_mode,
      case when f.responsible_contribution_mode='money' then least(500,greatest(0,coalesce(f.responsible_contribution_amount_cents,0))) else 0 end,
      f.responsible_contribution_item
    from public.third_half_funds f
    join public.players p on p.id=f.responsible_player_id
    left join public.global_player_profiles gp on gp.id=p.global_player_id
    where f.tournament_id=p_tournament_id and f.responsible_contribution_mode in ('money','supplies')
      and not (
        f.admin_contribution_player_id is not distinct from f.responsible_player_id
        and f.admin_contribution_mode in ('money','supplies')
      )
    union all
    select p.id,p.name,coalesce(g.avatar_url,p.avatar_url),'money',sum(e.cents)::integer,null
    from private.cooler_extras e join public.players p on p.id=e.player_id
    left join public.global_player_profiles g on g.id=p.global_player_id
    where e.tournament_id=p_tournament_id and e.status='confirmed'
    group by p.id,g.avatar_url
  ), grouped as (
    select player_id,player_name,avatar_url,contribution_mode,sum(contribution_amount_cents) contribution_amount_cents,contribution_item
    from contributions group by player_id,player_name,avatar_url,contribution_mode,contribution_item
  )
  select jsonb_build_object(
    'cooler_pending',coalesce((select jsonb_agg(jsonb_build_object('player_id',player_id,'cents',cents)) from private.cooler_extras where tournament_id=p_tournament_id and status='pending'),'[]'::jsonb),
    'money_pool_cents',coalesce(sum(case when contribution_mode='money' then contribution_amount_cents else 0 end),0),
    'money_donor_count',count(*) filter(where contribution_mode='money'),
    'contributions',coalesce(jsonb_agg(jsonb_build_object('player_id',player_id,'player_name',player_name,'avatar_url',avatar_url,'contribution_mode',contribution_mode,'contribution_amount_cents',contribution_amount_cents,'contribution_item',contribution_item) order by player_name),'[]'::jsonb)
  ) into v_result from grouped;
  return coalesce(v_result,jsonb_build_object('money_pool_cents',0,'money_donor_count',0,'contributions','[]'::jsonb));
end;
$function$
;
notify pgrst,'reload schema';