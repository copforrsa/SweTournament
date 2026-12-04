DO $migration$
DECLARE base text; anchor text; addition text;
BEGIN
 base := pg_get_functiondef('public.generate_swe_tournament_teams(uuid)'::regprocedure);
 IF position('-- Complete confirmed four-player sides' in base)>0 THEN RETURN; END IF;
 anchor := '  if v_sub_count>0';
 IF position(anchor in base)=0 THEN RAISE EXCEPTION 'Missing generation anchor'; END IF;
 addition := $body$  -- Complete confirmed four-player sides from the unassigned group members.
  if v_per=5 then
    for v_rec in select tm.id from public.teams tm join public.team_players z on z.team_id=tm.id
      where tm.tournament_id=t.id and tm.is_preformed group by tm.id having count(*)=4 order by tm.id loop
      select tp.player_id into v_team_id from public.tournament_players tp join public.players p on p.id=tp.player_id
        where tp.tournament_id=t.id and tp.present and coalesce(tp.registration_status,'confirmed')<>'waitlist'
          and not coalesce(tp.is_substitute,false) and p.is_group_member
          and not exists(select 1 from public.team_players z join public.teams tm on tm.id=z.team_id where tm.tournament_id=t.id and z.player_id=tp.player_id)
        order by random() limit 1;
      if v_team_id is null then raise exception 'Il manque un membre du groupe inscrit en individuel pour compléter une équipe de quatre.'; end if;
      insert into public.team_players(team_id,player_id) values(v_rec.id,v_team_id);
    end loop;
  end if;
$body$;
 execute replace(base,anchor,addition||anchor);
 base := pg_get_functiondef('private.diversify_draw_v4466(uuid)'::regprocedure);
 anchor := 'not private.is_locked_team_player_v4465(initial_slots[g.idx],ids[g.idx])';
 IF position(anchor in base)=0 THEN RAISE EXCEPTION 'Missing diversity anchor'; END IF;
 execute replace(base,anchor,anchor||$body$ and not exists (
   select 1 from public.teams tm join public.tournaments t on t.id=tm.tournament_id
   where tm.id=initial_slots[g.idx] and tm.is_preformed and coalesce(t.team_size,5)=5
   and (select count(*) from public.team_players z where z.team_id=tm.id and private.is_locked_team_player_v4465(tm.id,z.player_id))=4
 )$body$);
END $migration$;