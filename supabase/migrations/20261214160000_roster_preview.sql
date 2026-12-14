-- Separate from tournaments and tournament_players. No registration side effects.
create table private.swe_test_rosters(
 workspace_id uuid primary key references public.workspaces(id) on delete cascade,
 title text not null, entrants jsonb not null
);
revoke all on private.swe_test_rosters from public,anon,authenticated;
alter table private.swe_test_rosters enable row level security;
with target as (
 select workspace_id as wid from public.tournaments where name ilike '%pirates%' and tournament_date='2026-12-13'
), history as (
 select p.workspace_id,p.id,p.is_group_member,p.avatar_url is not null as photo,count(distinct t.id) as n
 from public.players p join target on target.wid=p.workspace_id
 left join public.tournament_players tp on tp.player_id=p.id and tp.present and coalesce(tp.registration_status,'') not in ('waitlist','cancelled')
 left join public.tournaments t on t.id=tp.tournament_id and t.workspace_id=p.workspace_id and t.status='finished'
 where p.active group by p.id
), ranked as (
 select *,row_number() over(partition by (n=0),(n>=3) order by photo desc,is_group_member desc,id) as pos from history
)
insert into private.swe_test_rosters
 select workspace_id,'SWÉ test · 22 inscrits',jsonb_agg(jsonb_build_object('id',id,'n',n) order by pos,n desc,id)
 from ranked where pos<=case when n=0 then 4 when n>=3 then 12 else 6 end group by workspace_id having count(*)=22;
create function public.swe_roster_preview_v1(p_workspace uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('title',title,'entrants',entrants) from private.swe_test_rosters
 where workspace_id=p_workspace and private.is_workspace_admin(p_workspace)
$$;
create function public.swe_roster_history_v1(p_tournament uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(player_id,n),'{}'::jsonb) from (
 select tp.player_id,count(distinct t.id) n from public.tournaments target
 join public.tournaments t on t.workspace_id=target.workspace_id and t.tournament_date<target.tournament_date and t.status='finished'
 join public.tournament_players tp on tp.tournament_id=t.id and tp.present and coalesce(tp.registration_status,'') not in ('waitlist','cancelled')
 where target.id=p_tournament and private.is_workspace_member(target.workspace_id)
 group by tp.player_id) rows
$$;
revoke all on function public.swe_roster_history_v1(uuid), public.swe_roster_preview_v1(uuid) from public,anon;
grant execute on function public.swe_roster_history_v1(uuid), public.swe_roster_preview_v1(uuid) to authenticated;
