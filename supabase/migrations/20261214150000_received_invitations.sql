create function public.swe_received_invites_v1(p_workspace uuid default null)
returns jsonb language sql stable security definer set search_path='' as $$
with me as (select id from public.global_player_profiles where user_id=auth.uid()),
inbox as (
 select 'simple' as kind,false as request,s.id,s.title,s.start_at,
 coalesce(g.nickname,g.display_name,'Organisateur') as contact,null::uuid as player
 from public.community_swe_participants p join me on me.id=p.global_player_id
 join public.community_swes s on s.id=p.swe_id
 left join public.global_player_profiles g on g.id=s.creator_global_player_id
 where p.status='invited' and s.status='open' and s.start_at>now()
 union all
 select 'simple',true,s.id,s.title,s.start_at,coalesce(g.nickname,g.display_name,'Joueur'),g.id
 from public.community_swes s join public.community_swe_participants p on p.swe_id=s.id
 join public.global_player_profiles g on g.id=p.global_player_id
 where s.creator_user_id=auth.uid() and p.status='requested' and s.moderation_mode='manual' and s.status='open' and s.start_at>now()
 union all
 select case when t.format='league' then 'league' else 'tournaments' end,false,i.id,t.name,
 (t.tournament_date+coalesce(t.start_time::time,time '00:00')) at time zone 'America/Martinique',w.name,null::uuid
 from public.global_player_tournament_invites i join me on me.id=i.global_player_id
 join public.tournaments t on t.id=i.tournament_id and t.workspace_id=i.workspace_id
 join public.workspaces w on w.id=t.workspace_id
 where i.status='pending' and t.status<>'finished'
 union all
 select case when t.format='league' then 'league' else 'tournaments' end,true,r.id,t.name,
 (t.tournament_date+coalesce(t.start_time::time,time '00:00')) at time zone 'America/Martinique',coalesce(g.nickname,g.display_name,'Joueur'),null::uuid
 from public.global_player_tournament_requests r join public.tournaments t on t.id=r.tournament_id and t.workspace_id=r.workspace_id
 join public.global_player_profiles g on g.id=r.global_player_id
 where r.workspace_id=p_workspace and private.is_workspace_admin(p_workspace) and r.status='pending' and t.status<>'finished'
)
select coalesce(jsonb_agg(to_jsonb(inbox) order by start_at),'[]'::jsonb) from inbox where auth.uid() is not null
$$;
revoke all on function public.swe_received_invites_v1(uuid) from public,anon;
grant execute on function public.swe_received_invites_v1(uuid) to authenticated;
