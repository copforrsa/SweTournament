CREATE OR REPLACE FUNCTION public.simple_open_games_v1()
 RETURNS TABLE(id uuid, title text, start_at timestamp with time zone, max_players integer, remaining integer, venue_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select s.id,s.title::text,s.start_at,s.max_players::integer,n.places::integer,
 (case when s.venue_kind='complex' then c.name else v.name end)::text
 from public.community_swes s
 left join public.sports_complexes c on c.id=s.complex_id
 left join public.community_venues v on v.id=s.community_venue_id
 cross join lateral (select s.max_players-(select count(*) from public.community_swe_participants p where p.swe_id=s.id and p.status='confirmed')-(select count(*) from public.community_swe_guest_registrations g where g.swe_id=s.id) as places) n
 where auth.uid() is not null and s.visibility='public' and s.status='open' and s.start_at>now()
 and (s.creator_user_id=auth.uid() or (n.places>0 and not exists(select 1 from public.community_swe_participants p join public.global_player_profiles gp on gp.id=p.global_player_id where p.swe_id=s.id and gp.user_id=auth.uid() and p.status in ('confirmed','invited','requested'))))
 order by s.start_at limit 120
$function$;
