alter table public.swe_cooler_orders add column test_confirmed_at timestamptz;
create function public.swe_cooler_test_confirm(p_id uuid,p_owner uuid,p_session text) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.swe_cooler_orders set test_confirmed_at=coalesce(test_confirmed_at,now()),check_count=3
 where swe_id=p_id and owner_id=p_owner and session_id=p_session and left(p_session,8)='cs_test_' and paid_at is null;
 if not found then raise exception 'Session de test introuvable';end if;
end $$;
revoke all on function public.swe_cooler_test_confirm from public,anon,authenticated;
grant execute on function public.swe_cooler_test_confirm to service_role;
create function private.swe_cooler_test_enabled(match_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.swe_cooler_orders where swe_id=match_id and test_confirmed_at is not null and paid_at is null)
$$;
revoke all on function private.swe_cooler_test_enabled from public,anon,authenticated;
do $$
declare src text;
begin
 src:=pg_get_functiondef('public.swe_cooler_manage(uuid,jsonb)'::regprocedure);
 if position('''active'',m.third_half_active' in src)=0 then raise exception 'manage';end if;
 execute replace(src,'''active'',m.third_half_active','''test'',private.swe_cooler_test_enabled(p_id),''active'',m.third_half_active or private.swe_cooler_test_enabled(p_id)');
 src:=pg_get_functiondef('public.swe_cooler_join(uuid,boolean,uuid)'::regprocedure);
 if position('and third_half_active and' in src)=0 then raise exception 'join';end if;
 execute replace(src,'and third_half_active and','and (third_half_active or private.swe_cooler_test_enabled(p_id)) and');
 src:=pg_get_functiondef('public.public_community_swe_details_v2(uuid,uuid)'::regprocedure);
 if position('case when v_swe.third_half_active then' in src)=0 then raise exception 'details';end if;
 execute replace(src,'case when v_swe.third_half_active then','case when v_swe.third_half_active or private.swe_cooler_test_enabled(p_swe_id) then');
end $$;
