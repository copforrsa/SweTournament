create function public.workspace_roster64(p_workspace_id uuid)
returns table(id uuid,workspace_id uuid,name text,active boolean,created_at timestamptz,is_group_member boolean,guest_of_player_id uuid,swe_linked boolean)
language sql stable security definer set search_path='' as $$
 select a.id,a.workspace_id,a.name,a.active,a.created_at,a.is_group_member,a.guest_of_player_id,p.global_player_id is not null
 from public.get_workspace_players_safe(p_workspace_id) a join public.players p on p.id=a.id and p.workspace_id=a.workspace_id
 where a.workspace_id=p_workspace_id and exists(select from public.workspace_members m where m.workspace_id=p_workspace_id and m.user_id=auth.uid() and m.active and m.role='coorganizer')
$$;
revoke all on function public.workspace_roster64(uuid) from public,anon;
grant execute on function public.workspace_roster64(uuid) to authenticated;
