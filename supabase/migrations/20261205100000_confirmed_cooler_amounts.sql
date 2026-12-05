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
    'contributions',coalesce(jsonb_agg(jsonb_build_object('player_id',player_id,'player_name',player_name,'avatar_url',avatar_url,'contribution_mode',contribution_mode,'confirmed_cents',confirmed_cents,'contribution_amount_cents',contribution_amount_cents,'contribution_item',contribution_item) order by player_name),'[]'::jsonb)
  ) into v_result from grouped;
  return coalesce(v_result,jsonb_build_object('money_pool_cents',0,'money_donor_count',0,'contributions','[]'::jsonb));
end;
$function$
;
CREATE OR REPLACE FUNCTION public.previous_registration_guests(p_token uuid, p_host uuid)
 RETURNS TABLE(id uuid, name text, own boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select p.id,p.name,coalesce(p.guest_of_player_id=h.id,false) or exists(select from public.tournament_players r where r.player_id=p.id and r.registered_by_player_id=h.id)
 from public.workspaces w join public.players h on h.workspace_id=w.id and h.id=p_host and h.is_group_member join public.players p on p.workspace_id=w.id and not p.is_group_member
 where p.id <> 'e7ca3ea6-3254-4b72-9dda-56a8dbb1db68'::uuid and w.public_enabled and w.public_token=p_token and (p.guest_of_player_id is not null or exists(select from public.tournament_players r where r.player_id=p.id))
 order by 3 desc,p.name,p.id
$function$
;