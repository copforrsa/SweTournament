-- Global tournament management: retain the existing v1 match feed for compatibility.
create or replace function private.super_admin_match_center_v2()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare result jsonb;
begin
 if auth.uid() is null or not private.is_platform_super_admin() then
  raise exception 'Accès Super Admin requis' using errcode='42501';
 end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by case when q.match_status in ('live','in_progress') then 0 else 1 end,q.tournament_date desc,q.workspace_name,q.tournament_id,q.match_order),'[]'::jsonb) into result
 from (
  select m.id as match_id,w.id as workspace_id,w.name as workspace_name,t.id as tournament_id,t.name as tournament_name,
     t.tournament_date,t.format as tournament_format,t.status as tournament_status,
     m.match_order,m.status as match_status,h.id as home_team_id,h.name as home_team_name,
     a.id as away_team_id,a.name as away_team_name,m.home_score,m.away_score,m.pitch,m.started_at,m.finished_at,
     (exists(select 1 from private.match_test_runs x where x.match_id=m.id) or
      exists(select 1 from private.tournament_test_runs x where x.tournament_id=t.id)) as is_test,
     exists(select 1 from private.tournament_test_runs x where x.tournament_id=t.id) as tournament_is_test,
     (select count(*) from public.matches mx where mx.tournament_id=t.id) as total_matches,
     (select count(*) from public.tournament_players tr where tr.tournament_id=t.id) as registration_count,
     (exists(select 1 from public.swe_fund_entries e where e.tournament_id=t.id) or
      exists(select 1 from public.swe_fund_budgets b where b.tournament_id=t.id)) as has_fund_records
  from public.tournaments t join public.workspaces w on w.id=t.workspace_id
  left join public.matches m on m.tournament_id=t.id
  left join public.teams h on h.id=m.home_team_id
  left join public.teams a on a.id=m.away_team_id
 ) q;
 return result;
end;
$$;
revoke all on function private.super_admin_match_center_v2() from public,anon,authenticated;
grant execute on function private.super_admin_match_center_v2() to authenticated;
create or replace function public.super_admin_get_match_center_v2()
returns jsonb language sql stable security invoker set search_path to '' as $$
 select private.super_admin_match_center_v2();
$$;
revoke all on function public.super_admin_get_match_center_v2() from public,anon,authenticated;
grant execute on function public.super_admin_get_match_center_v2() to authenticated;

create or replace function private.super_admin_remove_tournament_v1(p_tournament_id uuid,p_workspace_id uuid,p_confirmation text)
returns boolean language plpgsql security definer set search_path to '' as $$
declare t public.tournaments%rowtype;
begin
 if auth.uid() is null or not private.is_platform_super_admin() then
  raise exception 'Accès Super Admin requis' using errcode='42501';
 end if;
 if p_confirmation is distinct from 'SUPPRIMER' then
  raise exception 'Saisis SUPPRIMER pour confirmer la suppression définitive';
 end if;
 select * into t from public.tournaments where id=p_tournament_id and workspace_id=p_workspace_id for update;
 if not found then raise exception 'Tournoi introuvable dans cet espace'; end if;
 -- Preserve restricted accounting entries; never erase or detach them to force deletion.
 if exists(select 1 from public.swe_fund_entries e where e.tournament_id=t.id) or
    exists(select 1 from public.swe_fund_budgets b where b.tournament_id=t.id) then
  raise exception 'Suppression bloquée : ce tournoi est lié à des écritures ou budgets de caisse. Traite-les d’abord dans la gestion financière.';
 end if;
 -- Existing FK cascades remove the tournament's sporting data only. Stripe payment records
 -- and player/season/workspace identities are not deleted. The business journal tracks the action.
 delete from public.tournaments where id=t.id and workspace_id=t.workspace_id;
 return found;
end;
$$;
revoke all on function private.super_admin_remove_tournament_v1(uuid,uuid,text) from public,anon,authenticated;
grant execute on function private.super_admin_remove_tournament_v1(uuid,uuid,text) to authenticated;
create or replace function public.super_admin_delete_tournament_v1(p_tournament_id uuid,p_workspace_id uuid,p_confirmation text)
returns boolean language sql security invoker set search_path to '' as $$
 select private.super_admin_remove_tournament_v1(p_tournament_id,p_workspace_id,p_confirmation);
$$;
revoke all on function public.super_admin_delete_tournament_v1(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.super_admin_delete_tournament_v1(uuid,uuid,text) to authenticated;
