-- End-to-end real DB test: preparation, administrator edit, eight rounds, safe closure, rollback.

CREATE TEMP TABLE king_unlimited_result(report jsonb) ON COMMIT DROP;
DO $$
DECLARE tid uuid; ws uuid; actor uuid; pitches uuid[]; team_ids uuid[]; choice jsonb; old_ids uuid[]; original_id uuid; rr int; j int; a int;b int; res jsonb; report jsonb; done_count int; unique_teams int; round_matches int; protected_ok boolean:=false; duplicate_ok boolean:=false; partial_ok boolean:=false; nonadmin_ok boolean:=false; edited_ok boolean:=false; perm_ok boolean:=false;
BEGIN
 SELECT t.workspace_id,wm.user_id,t.reserved_pitch_ids INTO ws,actor,pitches FROM public.tournaments t JOIN public.workspace_members wm ON wm.workspace_id=t.workspace_id AND wm.role='admin' AND wm.active
 WHERE t.format='king_of_pitch' AND cardinality(t.reserved_pitch_ids)=3 AND
 (SELECT count(*) FROM public.sports_pitches p WHERE p.id=ANY(t.reserved_pitch_ids) AND p.active AND lower(p.name) IN ('carrefour','mercedes','boulogne'))=3
 ORDER BY t.created_at DESC LIMIT 1;
 IF ws IS NULL THEN RAISE EXCEPTION 'No suitable test workspace'; END IF;
 pitches:=ARRAY(SELECT p.id FROM public.sports_pitches p WHERE p.id=ANY(pitches) ORDER BY array_position(ARRAY['carrefour','mercedes','boulogne'],lower(p.name)));
 BEGIN
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  INSERT INTO public.tournaments(workspace_id,created_by,tournament_date,registration_deadline,name,format,status,rotation_mode,max_players,registration_open,reserved_pitch_ids,rotation_state)
  VALUES(ws,actor,current_date+60,now()+interval '30 days','Simulation Roi du terrain (rollback)','swe_crown','draft','swe_crown',30,false,pitches,'{"initialized":false}'::jsonb) RETURNING id INTO tid;
  FOR j IN 1..6 LOOP INSERT INTO public.teams(tournament_id,name,color) VALUES(tid,'Simulation '||j,'#334455'); END LOOP;
  SELECT array_agg(id ORDER BY name) INTO team_ids FROM public.teams WHERE tournament_id=tid;
  SELECT jsonb_agg(jsonb_build_object('home_team_id',team_ids[2*x-1],'away_team_id',team_ids[2*x],'pitch_id',pitches[x]) ORDER BY x) INTO choice FROM generate_series(1,3) x;
  PERFORM public.swe_crown_prepare_v1(tid,choice);
  IF (SELECT rotation_state ? 'max_rounds' FROM public.tournaments WHERE id=tid) THEN RAISE EXCEPTION 'Cap remains'; END IF;
  SELECT array_agg(id ORDER BY match_order) INTO old_ids FROM public.matches WHERE tournament_id=tid;
  SELECT jsonb_agg(jsonb_build_object('match_id',id,'home_team_id',CASE match_order WHEN 1 THEN team_ids[3] WHEN 2 THEN team_ids[1] ELSE home_team_id END,'away_team_id',away_team_id) ORDER BY match_order) INTO choice FROM public.matches WHERE tournament_id=tid;
  res:=public.swe_crown_edit_round_v2(tid,1,choice);
  edited_ok:=(res->>'modified')::int=2 AND EXISTS(SELECT 1 FROM public.matches WHERE id=old_ids[3]) AND NOT EXISTS(SELECT 1 FROM public.matches WHERE id=old_ids[1]);
  IF NOT edited_ok THEN RAISE EXCEPTION 'Edit failed %',res; END IF;
  SELECT jsonb_agg(jsonb_build_object('match_id',id,'home_team_id',CASE match_order WHEN 1 THEN team_ids[1] ELSE home_team_id END,'away_team_id',away_team_id) ORDER BY match_order) INTO choice FROM public.matches WHERE tournament_id=tid;
  BEGIN PERFORM public.swe_crown_edit_round_v2(tid,1,choice); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%une seule fois%' THEN duplicate_ok:=true; ELSE RAISE; END IF; END;
  IF NOT duplicate_ok THEN RAISE EXCEPTION 'Duplicate teams accepted'; END IF;
  SELECT jsonb_agg(jsonb_build_object('match_id',id,'home_team_id',home_team_id,'away_team_id',away_team_id) ORDER BY match_order) INTO choice FROM public.matches WHERE tournament_id=tid;
  PERFORM set_config('request.jwt.claim.sub','',true);
  BEGIN PERFORM public.swe_crown_edit_round_v2(tid,1,choice); EXCEPTION WHEN insufficient_privilege THEN perm_ok:=true; END;
  PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  BEGIN PERFORM public.swe_crown_edit_round_v2(tid,1,choice); EXCEPTION WHEN insufficient_privilege THEN nonadmin_ok:=true; END;
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  IF NOT nonadmin_ok THEN RAISE EXCEPTION 'Non-admin edit accepted'; END IF;
  IF NOT perm_ok THEN RAISE EXCEPTION 'Anonymous edit accepted'; END IF;
  FOR rr IN 1..8 LOOP
   SELECT count(*),count(DISTINCT side.team_id) INTO round_matches,unique_teams FROM public.matches m CROSS JOIN LATERAL unnest(ARRAY[m.home_team_id,m.away_team_id]) side(team_id) WHERE tournament_id=tid AND match_order BETWEEN 3*rr-2 AND 3*rr;
   IF round_matches<>6 OR unique_teams<>6 THEN RAISE EXCEPTION 'Bad round %',rr; END IF;
   FOR j IN 1..3 LOOP
    a:=CASE WHEN rr IN(1,3) AND j=1 THEN 2 ELSE (rr+j)%4 END;b:=CASE WHEN rr IN(1,3) AND j=1 THEN 2 ELSE (rr+2*j)%5 END;
    UPDATE public.matches SET home_score=a,away_score=b,status='finished',finished_at=now() WHERE tournament_id=tid AND match_order=3*rr-3+j;
    IF j<3 AND (SELECT count(*) FROM public.matches WHERE tournament_id=tid)<>rr*3 THEN RAISE EXCEPTION 'Premature rotation'; END IF;
    IF rr=1 AND j=1 THEN
     SELECT jsonb_agg(jsonb_build_object('match_id',id,'home_team_id',CASE match_order WHEN 1 THEN team_ids[1] WHEN 2 THEN team_ids[3] ELSE home_team_id END,'away_team_id',away_team_id) ORDER BY match_order) INTO choice FROM public.matches WHERE tournament_id=tid;
     BEGIN PERFORM public.swe_crown_edit_round_v2(tid,1,choice); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%protégé%' THEN protected_ok:=true; ELSE RAISE; END IF; END;
     BEGIN PERFORM public.finish_tournament_with_payment_report(tid); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%trois matchs%' THEN partial_ok:=true; ELSE RAISE; END IF; END;
     IF NOT protected_ok OR NOT partial_ok THEN RAISE EXCEPTION 'Protected data checks failed'; END IF;
    END IF;
   END LOOP;
   IF (SELECT count(*) FROM public.matches WHERE tournament_id=tid)<>(rr+1)*3 THEN RAISE EXCEPTION 'Missing rotation after round %',rr; END IF;
  END LOOP;
  PERFORM public.finish_tournament_with_payment_report(tid);
  SELECT jsonb_build_object('finished_matches',count(*) FILTER(WHERE status='finished'),'total_matches',count(*),
   'all_teams_on_carrefour',(SELECT count(DISTINCT side.team_id) FROM public.matches m CROSS JOIN LATERAL unnest(ARRAY[m.home_team_id,m.away_team_id]) side(team_id) WHERE m.tournament_id=tid AND m.rotation_role='king'),
   'min_games_per_team',(SELECT min(n) FROM (SELECT team_id,count(*) n FROM public.matches m CROSS JOIN LATERAL unnest(ARRAY[m.home_team_id,m.away_team_id]) side(team_id) WHERE m.tournament_id=tid GROUP BY team_id) g),
   'max_games_per_team',(SELECT max(n) FROM (SELECT team_id,count(*) n FROM public.matches m CROSS JOIN LATERAL unnest(ARRAY[m.home_team_id,m.away_team_id]) side(team_id) WHERE m.tournament_id=tid GROUP BY team_id) g),
   'status',(SELECT status FROM public.tournaments WHERE id=tid),'edited',edited_ok,'duplicate_rejected',duplicate_ok,'played_match_protected',protected_ok,'partial_round_closure_rejected',partial_ok,'anonymous_rejected',perm_ok,'nonadmin_rejected',nonadmin_ok) INTO report
   FROM public.matches WHERE tournament_id=tid;
  IF (report->>'finished_matches')::int<>24 OR (report->>'total_matches')::int<>24 OR (report->>'all_teams_on_carrefour')::int<>6 OR report->>'status'<>'finished' OR (report->>'min_games_per_team')::int<>8 OR (report->>'max_games_per_team')::int<>8 THEN RAISE EXCEPTION 'Bad final result %',report; END IF;
  RAISE EXCEPTION USING ERRCODE='PT777',MESSAGE='rollback volontaire du test';
 EXCEPTION WHEN SQLSTATE 'PT777' THEN
  INSERT INTO king_unlimited_result VALUES(report||jsonb_build_object('rollback',true,'tournament_remaining',EXISTS(SELECT 1 FROM public.tournaments WHERE id=tid)));
 END;
END $$;
SELECT report FROM king_unlimited_result;
