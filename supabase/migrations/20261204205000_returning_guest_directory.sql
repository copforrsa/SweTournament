create function public.previous_registration_guests(p_token uuid,p_host uuid) returns table(id uuid,name text,own boolean) language sql stable security definer set search_path='' as $$
 select p.id,p.name,coalesce(p.guest_of_player_id=h.id,false) or exists(select from public.tournament_players r where r.player_id=p.id and r.registered_by_player_id=h.id)
 from public.workspaces w join public.players h on h.workspace_id=w.id and h.id=p_host and h.is_group_member join public.players p on p.workspace_id=w.id and not p.is_group_member
 where w.public_enabled and w.public_token=p_token and (p.guest_of_player_id is not null or exists(select from public.tournament_players r where r.player_id=p.id))
 order by 3 desc,p.name,p.id
$$;
do $m$ declare src text; begin
 src:=pg_get_functiondef('public.public_register_tournament_guest(uuid,uuid,uuid,text,text,boolean)'::regprocedure);
 src:=replace(src,'public.public_register_tournament_guest(p_token uuid','public.register_existing_guest_core(p_existing uuid, p_token uuid');
 src:=replace(src,'and lower(p.name)=lower(v_guest_name) order by','and p.id=p_existing and not p.is_group_member and lower(p.name)=lower(v_guest_name) order by');
 src:=replace(src,'if guest_id is null then insert','if guest_id is null then raise exception ''Cet invité n’est plus disponible.''; end if;
 perform 1 from public.players where id=guest_id for update;
 if exists(select from public.tournament_players where tournament_id=t.id and player_id=guest_id and present and registration_status<>''cancelled'') then raise exception ''Cet invité est déjà inscrit.''; end if;
 if guest_id is null then insert');
 src:=replace(src,'else coalesce(public.tournament_players.registered_by_player_id,p_host_player_id) end','else p_host_player_id end');
 if position('p_existing uuid' in src)=0 or position('p.id=p_existing' in src)=0 then raise exception 'Unexpected guest function'; end if; execute src; end $m$;
revoke all on function public.register_existing_guest_core(uuid,uuid,uuid,uuid,text,text,boolean) from public,anon,authenticated;
create function public.register_existing_guest_with_level(p_existing uuid,p_token uuid,p_tournament_id uuid,p_host_player_id uuid,p_guest_name text,p_phone_number text,p_add_as_member boolean,p_level numeric)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; begin
 result:=public.register_existing_guest_core(p_existing,p_token,p_tournament_id,p_host_player_id,p_guest_name,p_phone_number,p_add_as_member);
 insert into private.registration_guest_estimates values(p_tournament_id,p_existing,p_level) on conflict do nothing;
 return result;end $$;
grant execute on function public.previous_registration_guests(uuid,uuid),public.register_existing_guest_with_level(uuid,uuid,uuid,uuid,text,text,boolean,numeric) to anon,authenticated;
create function private.promote_swe_regular_guests() returns void language sql security definer set search_path='' as $$
 update public.players p set is_group_member=true,was_guest=true,joined_group_at=coalesce(joined_group_at,now())
 where p.workspace_id='3a7b90b2-46a1-4125-9e6b-f580455b5cdb' and not p.is_group_member and
 (select count(distinct t.id) from public.tournament_players r join public.tournaments t on t.id=r.tournament_id where r.player_id=p.id and t.workspace_id=p.workspace_id and t.status='finished' and r.present and r.registration_status='confirmed' and coalesce(r.attendance_status,'expected') not in ('absent','late_withdrawal','no_show'))>=3
$$;
revoke all on function private.promote_swe_regular_guests() from public,anon,authenticated;
create function private.swe_guest_promotion_trigger() returns trigger language plpgsql security definer set search_path='' as $$begin perform private.promote_swe_regular_guests();return new;end$$;
create trigger swe_promote_guests_at_finish after update of status on public.tournaments for each row when (new.status='finished' and old.status is distinct from new.status) execute function private.swe_guest_promotion_trigger();
select private.promote_swe_regular_guests();
notify pgrst,'reload schema';