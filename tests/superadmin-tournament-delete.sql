DO $test$
DECLARE sa uuid; ordinary uuid; w uuid; t1 uuid; t2 uuid; h uuid; a uuid; m uuid; data jsonb; count_before bigint;
BEGIN
 SELECT user_id INTO sa FROM public.platform_super_admins LIMIT 1;
 SELECT user_id INTO ordinary FROM public.workspace_members wm WHERE NOT EXISTS(SELECT 1 FROM public.platform_super_admins x WHERE x.user_id=wm.user_id) AND active LIMIT 1;
 SELECT id INTO w FROM public.workspaces ws WHERE ws.name ilike '%test%' AND NOT EXISTS(SELECT 1 FROM private.tournament_test_runs tr WHERE tr.workspace_id=ws.id) LIMIT 1;
 SELECT count(*) INTO count_before FROM public.tournaments;
 IF sa IS NULL OR ordinary IS NULL OR w IS NULL THEN RAISE EXCEPTION 'Fixtures indisponibles'; END IF;
 BEGIN
  PERFORM set_config('request.jwt.claim.sub',sa::text,true);
  INSERT INTO public.tournaments(workspace_id,tournament_date,name,format,status,created_by,max_players,registration_deadline,short_code)
  VALUES(w,current_date+30,'Fixture A (suppression rollback)','classic','draft',sa,10,now()+interval '1 day',upper(left(replace(gen_random_uuid()::text,'-',''),7))) RETURNING id INTO t1;
  INSERT INTO public.tournaments(workspace_id,tournament_date,name,format,status,created_by,max_players,registration_deadline,short_code)
  VALUES(w,current_date+31,'Fixture B (suppression rollback)','classic','draft',sa,10,now()+interval '1 day',upper(left(replace(gen_random_uuid()::text,'-',''),7))) RETURNING id INTO t2;
  INSERT INTO private.tournament_test_runs(request_id,created_by,workspace_id,tournament_id) values(gen_random_uuid(),sa,w,t2);
  INSERT INTO public.teams(tournament_id,name) VALUES(t1,'A') RETURNING id INTO h;
  INSERT INTO public.teams(tournament_id,name) VALUES(t1,'B') RETURNING id INTO a;
  INSERT INTO public.matches(tournament_id,home_team_id,away_team_id,pitch) VALUES(t1,h,a,'Terrain test') RETURNING id INTO m;
  EXECUTE 'SET LOCAL ROLE authenticated';
  data:=public.super_admin_get_match_center_v2();
  IF NOT EXISTS(select 1 from jsonb_array_elements(data) j where j->>'tournament_id'=t1::text and j->>'match_id'=m::text and j->>'tournament_is_test'='false') THEN RAISE EXCEPTION 'Tournoi officiel absent du centre'; END IF;
  IF NOT EXISTS(select 1 from jsonb_array_elements(data) j where j->>'tournament_id'=t2::text and j->>'match_id' is null and j->>'tournament_is_test'='true') THEN RAISE EXCEPTION 'Tournoi test sans match absent du centre'; END IF;
  PERFORM set_config('request.jwt.claim.sub',ordinary::text,true);
  BEGIN
   PERFORM public.super_admin_delete_tournament_v1(t1,w,'SUPPRIMER');
   RAISE EXCEPTION 'Non-super-admin autorisé par erreur';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
   PERFORM public.super_admin_get_match_center_v2();
   RAISE EXCEPTION 'Non-super-admin a pu lire le centre';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claim.sub',sa::text,true);
  BEGIN
   PERFORM public.super_admin_delete_tournament_v1(t1,w,'annuler');
   RAISE EXCEPTION 'Suppression sans confirmation';
  EXCEPTION WHEN raise_exception THEN IF sqlerrm NOT LIKE 'Saisis SUPPRIMER%' THEN RAISE; END IF; END;
  IF NOT public.super_admin_delete_tournament_v1(t1,w,'SUPPRIMER') OR NOT public.super_admin_delete_tournament_v1(t2,w,'SUPPRIMER') THEN RAISE EXCEPTION 'Suppression non réalisée'; END IF;
  EXECUTE 'RESET ROLE';
  IF EXISTS(select 1 from public.tournaments where id in(t1,t2)) OR EXISTS(select 1 from public.matches where id=m) OR EXISTS(select 1 from public.teams where id in(h,a)) OR EXISTS(select 1 from private.tournament_test_runs where tournament_id=t2) THEN RAISE EXCEPTION 'Cascade incomplète'; END IF;
  RAISE EXCEPTION USING errcode='P7777',message='Tests réussis; annulation volontaire de toute la transaction de test';
 EXCEPTION WHEN SQLSTATE 'P7777' THEN NULL;
 END;
 IF (select count(*) from public.tournaments)<>count_before THEN RAISE EXCEPTION 'Nombre de tournois modifié!'; END IF;
END $test$;
select count(*) as tournaments_preserved from public.tournaments;