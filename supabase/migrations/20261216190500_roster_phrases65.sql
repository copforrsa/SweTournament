create function public.roster_phrases65(wid uuid) returns table(player_id uuid,portrait text,monthly text[],notes text[])
language sql stable security definer set search_path='' as $$
 select p.id,x.portrait,x.monthly,array(select n.phrase from private.swe_group_player_phrases n where n.player_id=p.id order by n.created_at desc,n.id)
 from public.players p left join private.portraits58 x on x.player_id=p.id
 where p.workspace_id=wid and p.is_group_member is distinct from false and auth.uid() is not null and
 (private.is_workspace_admin(wid) or exists(select from public.workspace_members wm join public.coorganizer_permissions cp on cp.workspace_id=wm.workspace_id and cp.user_id=wm.user_id where wm.workspace_id=wid and wm.user_id=auth.uid() and wm.role='coorganizer' and wm.active=true and cp.can_edit_player_personal_info=true))
$$;
revoke all on function public.roster_phrases65(uuid) from public,anon;
grant execute on function public.roster_phrases65(uuid) to authenticated;
