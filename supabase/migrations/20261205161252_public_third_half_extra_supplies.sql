-- Material announced after registration is independent of the entry fee, the
-- existing pledge and any items a player already promised.
alter table public.tournament_players add column third_half_extra_items text[] not null default '{}';

create function private.add_public_third_half_supply(p_token uuid,p_tournament_id uuid,p_player_id uuid,p_item text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare registration public.tournament_players%rowtype;
begin
  if p_item is null or p_item not in ('cooler','ice','beers_3','beers_6','beers_12','soft_drinks','ti_punch','fruits','cups','snacks','other') then
    raise exception 'Choisis un apport dans la liste.';
  end if;
  select tp.* into registration from public.tournament_players tp
    join public.tournaments t on t.id=tp.tournament_id
    join public.workspaces w on w.id=t.workspace_id
    join public.workspace_entitlements e on e.workspace_id=w.id and e.third_half_enabled
    where tp.tournament_id=p_tournament_id and tp.player_id=p_player_id and tp.present and tp.registration_status<>'cancelled'
      and w.public_token=p_token and w.public_enabled and t.third_half_active and t.status<>'finished'
    for update of tp;
  if not found then raise exception 'Sélectionne ton inscription à un tournoi en cours.'; end if;
  if not (p_item=any(registration.third_half_extra_items)) and not (
    registration.third_half_participating is true and registration.third_half_contribution_mode is not distinct from 'supplies'
    and registration.third_half_contribution_item is not distinct from p_item
  ) then
    update public.tournament_players set third_half_extra_items=array_append(third_half_extra_items,p_item)
      where tournament_id=p_tournament_id and player_id=p_player_id;
  end if;
  return public.get_public_third_half_contributions_v1(p_token,p_tournament_id);
end $$;
create function public.add_public_third_half_supply(p_token uuid,p_tournament_id uuid,p_player_id uuid,p_item text)
returns jsonb language sql security invoker set search_path=''
return private.add_public_third_half_supply(p_token,p_tournament_id,p_player_id,p_item);
revoke all on function private.add_public_third_half_supply(uuid,uuid,uuid,text), public.add_public_third_half_supply(uuid,uuid,uuid,text) from public;
grant execute on function private.add_public_third_half_supply(uuid,uuid,uuid,text), public.add_public_third_half_supply(uuid,uuid,uuid,text) to anon,authenticated;

create or replace function private.clear_cancelled_third_half() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.present is false or new.registration_status='cancelled' then
    new.third_half_participating:=false;
    new.third_half_contribution_mode:=null;
    new.third_half_contribution_item:=null;
    new.third_half_pledge_cents:=0;
    new.third_half_extra_items:='{}';
    new.third_half_updated_at:=now();
    if new.manual_paid_at is null then new.cooler_choice_cents:=0; end if;
  end if;
  return new;
end $$;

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
      tp.third_half_contribution_item contribution_item, 0::bigint confirmed_cents
    from public.tournament_players tp
    join public.players p on p.id=tp.player_id
    left join public.global_player_profiles gp on gp.id=p.global_player_id
    where tp.tournament_id=p_tournament_id and tp.present=true and tp.registration_status<>'cancelled'
      and tp.third_half_participating=true and tp.third_half_contribution_mode in ('money','supplies')
      and not (tp.third_half_contribution_mode='money' and tp.manual_paid_at is not null and coalesce(tp.cooler_choice_cents,0)>0)
    union all
    select p.id,p.name,coalesce(gp.avatar_url,p.avatar_url),'supplies',0,item,0
    from public.tournament_players tp
    cross join lateral unnest(tp.third_half_extra_items) as extra(item)
    join public.players p on p.id=tp.player_id
    left join public.global_player_profiles gp on gp.id=p.global_player_id
    where tp.tournament_id=p_tournament_id and tp.present and tp.registration_status<>'cancelled'
    union all
    select p.id,p.name,coalesce(gp.avatar_url,p.avatar_url),'money',tp.cooler_choice_cents,null,tp.cooler_choice_cents
    from public.tournament_players tp
    join public.players p on p.id=tp.player_id
    left join public.global_player_profiles gp on gp.id=p.global_player_id
    where tp.tournament_id=p_tournament_id and tp.present and tp.registration_status<>'cancelled'
      and tp.manual_paid_at is not null and tp.cooler_choice_cents>0
    union all
    select p.id,p.name,coalesce(gp.avatar_url,p.avatar_url),f.admin_contribution_mode,
      case when f.admin_contribution_mode='money' then least(500,greatest(0,coalesce(f.admin_contribution_amount_cents,0))) else 0 end,
      f.admin_contribution_item,0
    from public.third_half_funds f
    join public.players p on p.id=f.admin_contribution_player_id
    left join public.global_player_profiles gp on gp.id=p.global_player_id
    where f.tournament_id=p_tournament_id and f.admin_contribution_mode in ('money','supplies')
    union all
    select p.id,p.name,coalesce(gp.avatar_url,p.avatar_url),f.responsible_contribution_mode,
      case when f.responsible_contribution_mode='money' then least(500,greatest(0,coalesce(f.responsible_contribution_amount_cents,0))) else 0 end,
      f.responsible_contribution_item,0
    from public.third_half_funds f
    join public.players p on p.id=f.responsible_player_id
    left join public.global_player_profiles gp on gp.id=p.global_player_id
    where f.tournament_id=p_tournament_id and f.responsible_contribution_mode in ('money','supplies')
      and not (
        f.admin_contribution_player_id is not distinct from f.responsible_player_id
        and f.admin_contribution_mode in ('money','supplies')
      )
    union all
    select p.id,p.name,coalesce(g.avatar_url,p.avatar_url),'money',sum(e.cents)::integer,null,sum(e.cents)
    from private.cooler_extras e join public.players p on p.id=e.player_id
    left join public.global_player_profiles g on g.id=p.global_player_id
    where e.tournament_id=p_tournament_id and e.status='confirmed'
    group by p.id,g.avatar_url
  ), grouped as (
    select player_id,player_name,avatar_url,contribution_mode,sum(contribution_amount_cents) contribution_amount_cents,sum(confirmed_cents) confirmed_cents,contribution_item
    from contributions group by player_id,player_name,avatar_url,contribution_mode,contribution_item
  )
  select jsonb_build_object(
    'cooler_pending',coalesce((select jsonb_agg(jsonb_build_object('player_id',player_id,'cents',cents)) from private.cooler_extras where tournament_id=p_tournament_id and status='pending'),'[]'::jsonb),
    'money_pool_cents',coalesce(sum(case when contribution_mode='money' then contribution_amount_cents else 0 end),0),
    'money_donor_count',count(*) filter(where contribution_mode='money'),
    'contributions',coalesce(jsonb_agg(jsonb_build_object('player_id',player_id,'player_name',player_name,'avatar_url',avatar_url,'contribution_mode',contribution_mode,'confirmed_cents',confirmed_cents,'contribution_amount_cents',contribution_amount_cents,'contribution_item',contribution_item) order by player_name,player_id,contribution_mode,contribution_item),'[]'::jsonb)
  ) into v_result from grouped;
  return coalesce(v_result,jsonb_build_object('money_pool_cents',0,'money_donor_count',0,'contributions','[]'::jsonb));
end;
$function$
;
