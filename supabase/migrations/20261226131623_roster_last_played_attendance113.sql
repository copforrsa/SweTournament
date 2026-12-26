CREATE OR REPLACE FUNCTION public.swe_roster42(p_tournament uuid, p_token uuid, p_show boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare wid uuid; d date; ids uuid[]; mine uuid; result jsonb; profile_enabled boolean:=true; event_enabled boolean:=true; comment_theme text;
begin
 if p_tournament is null then
  select workspace_id, array(select (x->>'id')::uuid from jsonb_array_elements(entrants) x)
  into wid,ids from private.swe_test_rosters where workspace_id=p_token and private.is_workspace_admin(p_token);
  d:=current_date+7-extract(dow from current_date)::int;
 else
  select t.workspace_id,t.tournament_date,t.registration_profile_comments_enabled,t.registration_event_comments_enabled,t.registration_comment_theme into wid,d,profile_enabled,event_enabled,comment_theme from public.tournaments t join public.workspaces w on w.id=t.workspace_id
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
 select jsonb_object_agg(p.id,jsonb_build_object('portrait',CASE WHEN profile_enabled THEN x.portrait ELSE NULL END,'monthly',CASE WHEN profile_enabled THEN x.monthly ELSE NULL END,'n',coalesce(s.n,0),'last',s.last_day,'last_played',perf.performance->'date','pioneer',s.pioneer,
 'sporadic',coalesce(s.recent_played*100<s.recent_total*40,false),'recent_played',coalesce(s.recent_played,0),'recent_total',coalesce(s.recent_total,0),'games',coalesce(g.total,0),'back',r.player_id is not null,'match_rating',coalesce(mr.rating,5),'match_rating_games',coalesce(mr.games,0),'match_rating_swes',coalesce(mr.swes,0),'event_comment',CASE WHEN event_enabled THEN coalesce(ec.phrase,CASE WHEN comment_theme='noel_2026' THEN private.swe_noel_fallback103(p.name) ELSE NULL END) ELSE NULL END,'performance',CASE WHEN event_enabled AND comment_theme IS NULL AND ec.phrase IS NULL AND perf.performance->>'phrase' IS NOT NULL THEN jsonb_build_object('date',perf.performance->'date','phrase',perf.performance->'phrase') ELSE NULL END))
 into result from public.players p left join private.portraits58 x on x.player_id=p.id left join stats s on s.pid=p.id left join games g on g.player_id=p.id
 left join private.swe_player_performance101(wid,d,coalesce(ids,'{}'::uuid[])) perf on perf.player_id=p.id
 left join private.swe_recent_match_ratings103(wid,d,coalesce(ids,'{}'::uuid[])) mr on mr.pid=p.id
 left join private.swe_tournament_player_comment103 ec on ec.player_id=p.id and ec.tournament_id=p_tournament
 left join public.global_player_profiles gp on gp.id=p.global_player_id
 left join private.swe_returns42 r on r.player_id=p.id and r.tournament_id=p_tournament and r.owner_id=gp.user_id
 where p.workspace_id=wid and p.id=any(ids);
 return jsonb_build_object('mine',mine,'profile_comments_enabled',profile_enabled,'event_comments_enabled',event_enabled,'comment_theme',comment_theme,'rows',coalesce(result,'{}'::jsonb));
end $function$
