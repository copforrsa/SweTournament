create function public.group81(wid uuid) returns jsonb language sql security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) order by p.name),'[]') from public.players p join public.global_player_profiles g on g.id=p.global_player_id
 where p.workspace_id=wid and private.is_workspace_admin(wid) and p.active and p.is_group_member and g.user_id is not null and coalesce(g.identity_status,'active') in ('active','confirmed')
$$;
create function public.league_counts81(lid uuid) returns jsonb language sql security definer set search_path='' as $$
 select jsonb_object_agg(t.id,private.fullleague81(t) or exists(select from public.matches m where m.tournament_id=t.id)) from public.tournaments t where t.league_id=lid and t.format='league' and private.is_workspace_admin(t.workspace_id)
$$;
revoke execute on function public.group81,public.league_counts81,public.result81,public.remove81,public.copy81 from public,anon;
grant execute on function public.group81,public.league_counts81,public.result81,public.remove81,public.copy81 to authenticated;
