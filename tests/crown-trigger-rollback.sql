-- Real match triggers, rolled back within a subtransaction; no test rows persist.
CREATE TEMP TABLE crown_trigger_result (report jsonb) ON COMMIT DROP;
DO $$
DECLARE tid uuid; team_ids uuid[]; i int; r int; j int; a int;b int; before_count int; result jsonb;
 ws uuid;
BEGIN
 SELECT workspace_id INTO ws FROM public.tournaments WHERE format='king_of_pitch' ORDER BY created_at DESC LIMIT 1;
 IF ws IS NULL THEN RAISE EXCEPTION 'No existing workspace for rollback smoke test'; END IF;
 BEGIN
  INSERT INTO public.tournaments(workspace_id,created_by,tournament_date,registration_deadline,name,format,status,rotation_mode,max_players,registration_open,rotation_state)
  VALUES(ws,(SELECT created_by FROM public.tournaments WHERE workspace_id=ws ORDER BY created_at DESC LIMIT 1),current_date+60,now()+interval '30 days','Simulation La Couronne (rollback)','swe_crown','draft','swe_crown',30,false,
   '{"initialized":true,"opening_prepared":true,"round":1,"max_rounds":5,"team_count":6,"matches_per_round":3,"complete":false}'::jsonb) RETURNING id INTO tid;
  FOR i IN 1..6 LOOP
   INSERT INTO public.teams(tournament_id,name,color) VALUES(tid,'Simulation '||i,'#334455');
  END LOOP;
  SELECT array_agg(id ORDER BY name) INTO team_ids FROM public.teams WHERE tournament_id=tid;
  FOR i IN 1..3 LOOP
   INSERT INTO public.matches(tournament_id,home_team_id,away_team_id,match_order,pitch,status,round_label,rotation_role,rotation_generated)
   VALUES(tid,team_ids[2*i-1],team_ids[2*i],i,(ARRAY['Carrefour','Mercedes','Boulogne'])[i],'scheduled','Tour 1 · La Couronne du SWÉ',(ARRAY['king','middle','stream'])[i],true);
  END LOOP;
  FOR r IN 1..5 LOOP
   FOR j IN 1..3 LOOP
    SELECT count(*) INTO before_count FROM public.matches WHERE tournament_id=tid;
    IF before_count<>r*3 THEN RAISE EXCEPTION 'Nombre de matchs incorrect avant clôture %/%: %',r,j,before_count; END IF;
    a:=CASE WHEN r IN(1,3) AND j=1 THEN 2 ELSE (r+j)%4 END;b:=CASE WHEN r IN(1,3) AND j=1 THEN 2 ELSE (r+2*j)%5 END;
    UPDATE public.matches SET home_score=a,away_score=b,status='finished',finished_at=now() WHERE tournament_id=tid AND match_order=3*r-3+j;
    IF j<3 AND (SELECT count(*) FROM public.matches WHERE tournament_id=tid)<>before_count THEN RAISE EXCEPTION 'Rotation prématurée'; END IF;
   END LOOP;
  END LOOP;
  SELECT jsonb_build_object('matches',count(*),'finished',count(*) FILTER(WHERE status='finished'),
    'unique_pairs',count(DISTINCT (least(home_team_id,away_team_id),greatest(home_team_id,away_team_id))),
    'all_teams_on_king',(SELECT count(DISTINCT side.team_id) FROM public.matches CROSS JOIN LATERAL unnest(ARRAY[home_team_id,away_team_id]) side(team_id) WHERE tournament_id=tid AND rotation_role='king'),
    'rotation_state',(SELECT rotation_state FROM public.tournaments WHERE id=tid)) INTO result
  FROM public.matches WHERE tournament_id=tid;
  IF (result->>'matches')::int<>15 OR (result->>'finished')::int<>15 OR (result->>'all_teams_on_king')::int<>6 OR NOT (result->'rotation_state'->>'complete')::boolean THEN
   RAISE EXCEPTION 'Échec du test du déclencheur : %',result; END IF;
  RAISE EXCEPTION USING ERRCODE='PT777',MESSAGE='rollback volontaire du test';
 EXCEPTION WHEN SQLSTATE 'PT777' THEN
  INSERT INTO crown_trigger_result VALUES(result||jsonb_build_object('rollback',true,'tournament_remaining',EXISTS(SELECT 1 FROM public.tournaments WHERE id=tid)));
 END;
END $$;
SELECT report FROM crown_trigger_result;
