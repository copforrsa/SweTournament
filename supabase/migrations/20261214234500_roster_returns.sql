create table private.swe_returns42(
 tournament_id uuid references public.tournaments on delete cascade,
 player_id uuid references public.players on delete cascade,
 owner_id uuid not null references auth.users on delete cascade,
 opted_at timestamptz not null default now(),primary key(tournament_id,player_id));
alter table private.swe_returns42 enable row level security;
revoke all on private.swe_returns42 from public,anon,authenticated;

create function public.swe_roster42(p_tournament uuid,p_token uuid,p_show boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare wid uuid; d date; ids uuid[]; mine uuid; result jsonb;
begin
 if p_tournament is null then
  select workspace_id, array(select (x->>'id')::uuid from jsonb_array_elements(entrants) x)
  into wid,ids from private.swe_test_rosters where workspace_id=p_token and private.is_workspace_admin(p_token);
  d:=current_date+7-extract(dow from current_date)::int;
 else
  select t.workspace_id,t.tournament_date into wid,d from public.tournaments t join public.workspaces w on w.id=t.workspace_id
  where t.id=p_tournament and w.public_enabled and w.public_token=p_token;
  select array_agg(tp.player_id) into ids from public.tournament_players tp where tp.tournament_id=p_tournament
  and (tp.present or tp.registration_status='waitlist') and tp.registration_status is distinct from 'cancelled';
  select p.id into mine from public.players p join public.global_player_profiles g on g.id=p.global_player_id
  where p.workspace_id=wid and p.id=any(ids) and g.user_id=auth.uid() limit 1;
 end if;
 if wid is null then return null; end if;
 if p_show is not null then
  if mine is null then raise exception 'Profil non lié'; end if;
  if p_show then
   insert into private.swe_returns42 values(p_tournament,mine,auth.uid(),now())
   on conflict(tournament_id,player_id) do update set owner_id=auth.uid(),opted_at=now();
  else delete from private.swe_returns42 where tournament_id=p_tournament and player_id=mine; end if;
 end if;
 with events as (
 select id,tournament_date as dt,dense_rank() over(order by tournament_date) as pos from public.tournaments
 where workspace_id=wid and status='finished' and tournament_date<d
 ), visits as (
 select tp.player_id as pid,e.*,lag(pos) over(partition by tp.player_id order by pos) as prev
 from events e join public.tournament_players tp on tp.tournament_id=e.id
 where tp.player_id=any(ids) and tp.present and coalesce(tp.registration_status::text,'') not in ('waitlist','cancelled')
 ), stats as (
 select pid,count(distinct id) n,max(dt) last_day,min(pos)=1 pioneer,count(*) filter(where pos>prev+1)>=2 sporadic
 from visits group by pid
 ), games as (
 select a.player_id,count(distinct m.id) total from events e join public.matches m on m.tournament_id=e.id
 join public.match_player_assignments a on a.match_id=m.id
 where m.status='finished' and a.team_id is not null and a.player_id=any(ids) group by a.player_id
 )
 select jsonb_object_agg(p.id,jsonb_build_object('n',coalesce(s.n,0),'last',s.last_day,'pioneer',s.pioneer,
 'sporadic',s.sporadic,'games',coalesce(g.total,0),'back',r.player_id is not null))
 into result from public.players p left join stats s on s.pid=p.id left join games g on g.player_id=p.id
 left join public.global_player_profiles gp on gp.id=p.global_player_id
 left join private.swe_returns42 r on r.player_id=p.id and r.tournament_id=p_tournament and r.owner_id=gp.user_id
 where p.workspace_id=wid and p.id=any(ids);
 return jsonb_build_object('mine',mine,'rows',coalesce(result,'{}'::jsonb));
end $$;
revoke all on function public.swe_roster42(uuid,uuid,boolean) from public;
grant execute on function public.swe_roster42(uuid,uuid,boolean) to anon,authenticated;
