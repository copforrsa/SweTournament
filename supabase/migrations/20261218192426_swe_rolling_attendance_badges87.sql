-- Assiduité calculée à la lecture à partir des SWÉ terminés, sans statut figé.
CREATE OR REPLACE FUNCTION private.swe_attendance87(p_workspace uuid, p_before date, p_ids uuid[] DEFAULT NULL)
RETURNS TABLE(pid uuid, n bigint, last_day date, pioneer boolean, recent_played bigint, recent_total bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $$
 WITH events AS (
   SELECT t.id,t.tournament_date AS dt,
     row_number() OVER (ORDER BY t.tournament_date,t.id) AS pos,
     count(*) OVER () AS total
   FROM public.tournaments t
   WHERE t.workspace_id=p_workspace AND t.status='finished' AND t.tournament_date<p_before
 ), visits AS (
   SELECT DISTINCT tp.player_id AS pid,e.id,e.dt,e.pos,e.total
   FROM events e JOIN public.tournament_players tp ON tp.tournament_id=e.id
   JOIN public.players p ON p.id=tp.player_id AND p.workspace_id=p_workspace
   WHERE (p_ids IS NULL OR tp.player_id=ANY(p_ids)) AND tp.present
     AND coalesce(tp.registration_status::text,'') NOT IN ('waitlist','cancelled')
 )
 SELECT v.pid,count(*),max(v.dt),min(v.dt)=(SELECT min(dt) FROM events),
   count(*) FILTER (WHERE v.pos>v.total-10),
   least(10::bigint,max(v.total)-min(v.pos)+1)
 FROM visits v GROUP BY v.pid
$$;
REVOKE ALL ON FUNCTION private.swe_attendance87(uuid,date,uuid[]) FROM PUBLIC,anon,authenticated;

-- Endpoint administratif réservé aux membres du groupe, sans changer l'ancien RPC.
CREATE OR REPLACE FUNCTION public.swe_roster_attendance87(p_tournament uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
 SELECT coalesce(jsonb_object_agg(s.pid,jsonb_build_object('n',s.n,'recent_played',s.recent_played,'recent_total',s.recent_total)),'{}'::jsonb)
 FROM public.tournaments t
 CROSS JOIN LATERAL private.swe_attendance87(t.workspace_id,t.tournament_date) s
 WHERE t.id=p_tournament AND auth.uid() IS NOT NULL AND private.is_workspace_member(t.workspace_id)
$$;
REVOKE ALL ON FUNCTION public.swe_roster_attendance87(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.swe_roster_attendance87(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.swe_roster42(p_tournament uuid, p_token uuid, p_show boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

 ), stats as (
 select * from private.swe_attendance87(wid,d,coalesce(ids,'{}'::uuid[]))
 ), games as (
 select a.player_id,count(distinct m.id) total from events e join public.matches m on m.tournament_id=e.id
 join public.match_player_assignments a on a.match_id=m.id
 where m.status='finished' and a.team_id is not null and a.player_id=any(ids) group by a.player_id
 )
 select jsonb_object_agg(p.id,jsonb_build_object('portrait',x.portrait,'monthly',x.monthly,'n',coalesce(s.n,0),'last',s.last_day,'pioneer',s.pioneer,
 'sporadic',coalesce(s.recent_played*100<s.recent_total*40,false),'recent_played',coalesce(s.recent_played,0),'recent_total',coalesce(s.recent_total,0),'games',coalesce(g.total,0),'back',r.player_id is not null))
 into result from public.players p left join private.portraits58 x on x.player_id=p.id left join stats s on s.pid=p.id left join games g on g.player_id=p.id
 left join public.global_player_profiles gp on gp.id=p.global_player_id
 left join private.swe_returns42 r on r.player_id=p.id and r.tournament_id=p_tournament and r.owner_id=gp.user_id
 where p.workspace_id=wid and p.id=any(ids);
 return jsonb_build_object('mine',mine,'rows',coalesce(result,'{}'::jsonb));
end $function$
;
