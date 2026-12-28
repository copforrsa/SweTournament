-- Unlimited rounds and transactional administrator overrides for the improved Roi du terrain only.
CREATE OR REPLACE FUNCTION public.swe_crown_prepare_v1(p_tournament_id uuid, p_matches jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE t public.tournaments%rowtype; i int; h uuid;a uuid;p uuid;pn text;
 used_teams uuid[]:='{}'; used_pitches uuid[]:='{}';
 names text[]:=ARRAY['Carrefour','Mercedes','Boulogne'];
 roles text[]:=ARRAY['king','middle','stream'];
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE='42501'; END IF;
 SELECT * INTO t FROM public.tournaments WHERE id=p_tournament_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Tournoi introuvable'; END IF;
 IF NOT (private.is_workspace_operational_admin(t.workspace_id) OR private.is_platform_super_admin()) THEN
  RAISE EXCEPTION 'Droits organisateur requis' USING ERRCODE='42501'; END IF;
 IF t.format<>'swe_crown' OR t.status='finished' OR EXISTS(SELECT 1 FROM public.matches WHERE tournament_id=t.id) THEN
  RAISE EXCEPTION 'Préparation réservée à un nouveau tournoi Roi du terrain sans matchs'; END IF;
 IF coalesce(t.team_review_requested,false) AND t.team_review_status IS DISTINCT FROM 'approved' THEN
  RAISE EXCEPTION 'Valide les compositions avant de préparer les matchs'; END IF;
 IF (SELECT count(*) FROM public.teams WHERE tournament_id=t.id)<>6 OR cardinality(t.reserved_pitch_ids)<>3 THEN
  RAISE EXCEPTION 'Le Roi du terrain nécessite 6 équipes et 3 terrains réservés'; END IF;
 IF jsonb_typeof(p_matches) IS DISTINCT FROM 'array' OR jsonb_array_length(p_matches)<>3 THEN
  RAISE EXCEPTION 'Prépare exactement trois matchs'; END IF;
 FOR i IN 1..3 LOOP
  h:=(p_matches->(i-1)->>'home_team_id')::uuid; a:=(p_matches->(i-1)->>'away_team_id')::uuid;
  p:=(p_matches->(i-1)->>'pitch_id')::uuid;
  IF h IS NULL OR a IS NULL OR h=a OR h=ANY(used_teams) OR a=ANY(used_teams)
    OR (SELECT count(*) FROM public.teams WHERE tournament_id=t.id AND id IN(h,a))<>2 THEN
   RAISE EXCEPTION 'Chaque équipe doit jouer une seule fois au premier tour'; END IF;
  IF p IS NULL OR p=ANY(used_pitches) OR NOT p=ANY(t.reserved_pitch_ids) THEN
   RAISE EXCEPTION 'Terrain réservé distinct requis'; END IF;
  SELECT name INTO pn FROM public.sports_pitches WHERE id=p AND active;
  IF lower(btrim(pn)) IS DISTINCT FROM lower(names[i]) THEN RAISE EXCEPTION 'Terrain % requis au match %',names[i],i; END IF;
  used_teams:=used_teams||ARRAY[h,a];used_pitches:=used_pitches||p;
 END LOOP;
 UPDATE public.tournaments SET rotation_mode='swe_crown',king_pitch_id=used_pitches[1],
 middle_pitch_id=used_pitches[2], stream_pitch_id=used_pitches[3],
 rotation_state=jsonb_build_object('version',2,'initialized',true,'opening_prepared',true,'team_count',6,
 'matches_per_round',3,'round',1,'king_holder_team_id',null,'complete',false)
 WHERE id=t.id;
 FOR i IN 1..3 LOOP
  INSERT INTO public.matches(tournament_id,home_team_id,away_team_id,match_order,pitch,status,round_label,rotation_role,rotation_generated)
  VALUES(t.id,used_teams[2*i-1],used_teams[2*i],i,names[i],'scheduled','Tour 1 · Roi du terrain',roles[i],true);
 END LOOP;
 RETURN jsonb_build_object('prepared',true,'matches',3);
END $function$
;
CREATE OR REPLACE FUNCTION private.swe_crown_after_finish_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE t public.tournaments%rowtype; r int; h jsonb; team_ids uuid[]; plan jsonb; i int; k uuid;
 role_names text[]:=ARRAY['king','middle','stream']; pitch_names text[]:=ARRAY['Carrefour','Mercedes','Boulogne'];
BEGIN
 IF NEW.status<>'finished' OR OLD.status='finished' OR NOT NEW.rotation_generated THEN RETURN NEW; END IF;
 -- Lock only the new format, serialize the three match closures and generate once.
 SELECT * INTO t FROM public.tournaments WHERE id=NEW.tournament_id AND format='swe_crown' FOR UPDATE;
 IF NOT FOUND OR t.status='finished' OR NOT coalesce((t.rotation_state->>'initialized')::boolean,false)
  OR coalesce((t.rotation_state->>'complete')::boolean,false) THEN RETURN NEW; END IF;
 r:=coalesce((t.rotation_state->>'round')::int,1);
 IF NEW.match_order NOT BETWEEN 3*r-2 AND 3*r THEN RETURN NEW; END IF;
 IF (SELECT count(*) FROM public.matches WHERE tournament_id=t.id AND match_order BETWEEN 3*r-2 AND 3*r AND status='finished')<>3 THEN RETURN NEW; END IF;
 SELECT CASE WHEN home_score>away_score THEN home_team_id WHEN away_score>home_score THEN away_team_id END INTO k
 FROM public.matches WHERE tournament_id=t.id AND match_order=3*r-2 AND rotation_role='king';
 SELECT array_agg(id ORDER BY id) INTO team_ids FROM public.teams WHERE tournament_id=t.id;
 IF cardinality(team_ids)<>6 THEN RAISE EXCEPTION 'Les six équipes du circuit doivent être conservées'; END IF;
 SELECT jsonb_agg(jsonb_build_object('home_team_id',home_team_id,'away_team_id',away_team_id,
 'home_score',home_score,'away_score',away_score,'match_order',match_order,'rotation_role',rotation_role) ORDER BY match_order)
 INTO h FROM public.matches WHERE tournament_id=t.id AND status='finished' AND NOT king_custom_match AND match_order<=3*r;
 plan:=private.swe_crown_plan_v1(team_ids,h);
 IF plan IS NULL OR jsonb_array_length(plan)<>3 THEN RAISE EXCEPTION 'Impossible de calculer le tour suivant'; END IF;
 FOR i IN 1..3 LOOP
  INSERT INTO public.matches(tournament_id,home_team_id,away_team_id,match_order,pitch,status,round_label,rotation_role,rotation_generated)
  VALUES(t.id,(plan->(i-1)->>'home_team_id')::uuid,(plan->(i-1)->>'away_team_id')::uuid,
  3*r+i,pitch_names[i],'in_progress','Tour '||(r+1)||' · Roi du terrain',role_names[i],true);
 END LOOP;
 UPDATE public.tournaments SET rotation_state=(rotation_state-'max_rounds')||jsonb_build_object('version',2,'round',r+1,'king_holder_team_id',k,'complete',false) WHERE id=t.id;
 RETURN NEW;
END $function$
;

-- An assigned, scored or played fixture must never be replaced by a schedule edit.
CREATE OR REPLACE FUNCTION private.swe_crown_match_untouched_v2(m public.matches)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT m.status IN ('scheduled','in_progress') AND m.started_at IS NULL
 AND m.finished_at IS NULL AND m.home_score=0 AND m.away_score=0
 AND m.substitutions='[]'::jsonb AND m.rating_actions='{}'::jsonb
 AND m.home_goalkeeper_id IS NULL AND m.away_goalkeeper_id IS NULL
 AND m.tie_break_winner_team_id IS NULL AND m.tie_break_method_used IS NULL
 AND NOT EXISTS(SELECT 1 FROM public.goals g WHERE g.match_id=m.id)
 AND NOT EXISTS(
  (SELECT a.player_id,a.team_id FROM public.match_player_assignments a WHERE a.match_id=m.id
   EXCEPT SELECT tp.player_id,tp.team_id FROM public.team_players tp WHERE tp.team_id IN(m.home_team_id,m.away_team_id))
  UNION ALL
  (SELECT tp.player_id,tp.team_id FROM public.team_players tp WHERE tp.team_id IN(m.home_team_id,m.away_team_id)
   EXCEPT SELECT a.player_id,a.team_id FROM public.match_player_assignments a WHERE a.match_id=m.id)
 )
$$;
REVOKE ALL ON FUNCTION private.swe_crown_match_untouched_v2(public.matches) FROM PUBLIC,anon,authenticated;

-- Lock the round, validate all six teams as one permutation, replace only changed
-- untouched fixtures with fresh IDs (old score forms cannot write to a new pairing).
CREATE OR REPLACE FUNCTION public.swe_crown_edit_round_v2(p_tournament_id uuid,p_round integer,p_matches jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.tournaments%rowtype; m public.matches%rowtype; i int;
 a uuid; h uuid; mid uuid; used uuid[]:='{}'; changed uuid[]:='{}'; old_rows public.matches[];
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE='42501'; END IF;
 SELECT * INTO t FROM public.tournaments WHERE id=p_tournament_id FOR UPDATE;
 IF NOT FOUND OR NOT (private.is_workspace_operational_admin(t.workspace_id) OR private.is_platform_super_admin()) THEN
  RAISE EXCEPTION 'Droits administrateur requis' USING ERRCODE='42501'; END IF;
 IF t.format<>'swe_crown' OR t.status='finished' OR NOT coalesce((t.rotation_state->>'initialized')::boolean,false)
 OR p_round IS DISTINCT FROM (t.rotation_state->>'round')::int THEN RAISE EXCEPTION 'Ce tour a changé. Actualise les matchs.'; END IF;
 IF jsonb_typeof(p_matches) IS DISTINCT FROM 'array' OR jsonb_array_length(p_matches)<>3 THEN
  RAISE EXCEPTION 'Prépare les trois rencontres du tour'; END IF;
 PERFORM 1 FROM public.matches WHERE tournament_id=t.id AND match_order BETWEEN 3*p_round-2 AND 3*p_round ORDER BY match_order FOR UPDATE NOWAIT;
 SELECT array_agg(x ORDER BY x.match_order) INTO old_rows FROM public.matches x WHERE x.tournament_id=t.id AND x.match_order BETWEEN 3*p_round-2 AND 3*p_round;
 IF coalesce(cardinality(old_rows),0)<>3 THEN RAISE EXCEPTION 'Tour incomplet. Actualise les matchs.'; END IF;
 PERFORM 1 FROM public.match_player_assignments a2 WHERE a2.match_id IN (SELECT x.id FROM unnest(old_rows) x) FOR UPDATE NOWAIT;
 FOR i IN 1..3 LOOP
  m:=old_rows[i];mid:=(p_matches->(i-1)->>'match_id')::uuid;h:=(p_matches->(i-1)->>'home_team_id')::uuid;a:=(p_matches->(i-1)->>'away_team_id')::uuid;
  IF mid IS DISTINCT FROM m.id THEN RAISE EXCEPTION 'Les rencontres ont changé. Actualise le tour.'; END IF;
  IF h IS NULL OR a IS NULL OR h=a OR h=ANY(used) OR a=ANY(used) 
   OR (SELECT count(*) FROM public.teams WHERE tournament_id=t.id AND id IN(h,a))<>2 THEN
   RAISE EXCEPTION 'Chaque équipe doit jouer une seule fois dans le tour'; END IF;
  used:=used||ARRAY[h,a];
  IF h IS DISTINCT FROM m.home_team_id OR a IS DISTINCT FROM m.away_team_id THEN
   IF NOT private.swe_crown_match_untouched_v2(m) THEN RAISE EXCEPTION 'Match % protégé : déjà joué, lancé ou données saisies.',m.match_order; END IF;
   changed:=changed||m.id;
  END IF;
 END LOOP;
 IF cardinality(changed)=0 THEN RETURN jsonb_build_object('modified',0,'round',p_round); END IF;
 DELETE FROM public.matches WHERE id=ANY(changed);
 FOR i IN 1..3 LOOP
  m:=old_rows[i];
  IF m.id=ANY(changed) THEN
   INSERT INTO public.matches(tournament_id,home_team_id,away_team_id,match_order,pitch,status,round_label,rotation_role,rotation_generated,rating_version)
   VALUES(t.id,(p_matches->(i-1)->>'home_team_id')::uuid,(p_matches->(i-1)->>'away_team_id')::uuid,m.match_order,m.pitch,m.status,m.round_label,m.rotation_role,true,m.rating_version);
  END IF;
 END LOOP;
 UPDATE public.tournaments SET rotation_state=(rotation_state-'max_rounds')||jsonb_build_object('version',2,'last_manual_round',p_round,'manual_revision',coalesce((rotation_state->>'manual_revision')::int,0)+1) WHERE id=t.id;
 RETURN jsonb_build_object('modified',cardinality(changed),'round',p_round);
EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'Un match est en cours de saisie, actualise puis réessaie.';
END $$;
REVOKE ALL ON FUNCTION public.swe_crown_edit_round_v2(uuid,integer,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.swe_crown_edit_round_v2(uuid,integer,jsonb) TO authenticated;

-- Closing after a complete round removes only the untouched proposed next round.
-- A partially played final round must be completed rather than inventing results.
CREATE OR REPLACE FUNCTION private.swe_crown_close_round_v2(p_tournament_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE t public.tournaments%rowtype; m public.matches%rowtype; r int; played int; n int; discarded int:=0;
BEGIN
 SELECT * INTO t FROM public.tournaments WHERE id=p_tournament_id FOR UPDATE;
 IF t.format IS DISTINCT FROM 'swe_crown' OR t.status='finished' THEN RETURN; END IF;
 r:=coalesce((t.rotation_state->>'round')::int,1);
 PERFORM 1 FROM public.matches WHERE tournament_id=t.id ORDER BY match_order FOR UPDATE NOWAIT;
 PERFORM 1 FROM public.match_player_assignments a WHERE a.match_id IN (SELECT id FROM public.matches WHERE tournament_id=t.id) FOR UPDATE NOWAIT;
 SELECT count(*),count(*) FILTER(WHERE status='finished') INTO n,played FROM public.matches WHERE tournament_id=t.id AND match_order BETWEEN 3*r-2 AND 3*r;
 IF n>0 AND played<n THEN
  IF played>0 OR n<>3 OR EXISTS(SELECT 1 FROM public.matches x WHERE x.tournament_id=t.id AND x.match_order BETWEEN 3*r-2 AND 3*r AND NOT private.swe_crown_match_untouched_v2(x)) THEN
   RAISE EXCEPTION 'Termine les trois matchs du tour en cours avant de clôturer le tournoi.';
  END IF;
  IF EXISTS(SELECT 1 FROM public.matches x WHERE x.tournament_id=t.id AND x.match_order NOT BETWEEN 3*r-2 AND 3*r AND x.status<>'finished') THEN
   RAISE EXCEPTION 'Il reste des matchs à terminer.';
  END IF;
  DELETE FROM public.matches WHERE tournament_id=t.id AND match_order BETWEEN 3*r-2 AND 3*r;
  discarded:=n;r:=greatest(1,r-1);
 ELSIF EXISTS(SELECT 1 FROM public.matches WHERE tournament_id=t.id AND status<>'finished') THEN
  RAISE EXCEPTION 'Il reste des matchs à terminer.';
 END IF;
 UPDATE public.tournaments SET rotation_state=(rotation_state-'max_rounds')||jsonb_build_object('version',2,'round',r,'complete',true,'discarded_unplayed_matches',discarded) WHERE id=t.id;
EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'Un match est en cours de saisie, actualise puis réessaie.';
END $$;
REVOKE ALL ON FUNCTION private.swe_crown_close_round_v2(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.finish_tournament_with_payment_report(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'auth', 'pg_temp'
AS $function$
declare v_t public.tournaments%rowtype; v_report jsonb; v_paid_count integer; v_unpaid_count integer; v_walkin_count integer; v_total_cents integer;
begin
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'Tournoi introuvable'; end if;
  if not (private.is_workspace_admin(v_t.workspace_id) or (v_t.format='swe_crown' and (private.is_workspace_operational_admin(v_t.workspace_id) or private.is_platform_super_admin()))) then raise exception 'Accès administrateur requis'; end if;
  if v_t.format='swe_crown' then perform private.swe_crown_close_round_v2(v_t.id); end if;
  select count(*) filter(where tp.manual_paid_at is not null),count(*) filter(where tp.manual_paid_at is null) into v_paid_count,v_unpaid_count from public.tournament_players tp where tp.tournament_id=v_t.id and coalesce(tp.present,false)=true and coalesce(tp.registration_status,'')<>'waitlist' and coalesce(tp.is_substitute,false)=false;
  select count(*),coalesce(sum(w.amount_cents),0) into v_walkin_count,v_total_cents from public.tournament_payment_walkins w where w.tournament_id=v_t.id;
  v_total_cents:=v_total_cents+coalesce(v_paid_count,0)*coalesce(v_t.entry_fee_cents,0);
  v_report:=jsonb_build_object('tournament_id',v_t.id,'tournament_name',v_t.name,'tournament_date',v_t.tournament_date,'entry_fee_cents',coalesce(v_t.entry_fee_cents,0),'paid_count',coalesce(v_paid_count,0),'unpaid_count',coalesce(v_unpaid_count,0),'walkin_count',coalesce(v_walkin_count,0),'total_collected_cents',coalesce(v_total_cents,0),'players',coalesce((select jsonb_agg(jsonb_build_object('player_name',p.name,'paid',tp.manual_paid_at is not null,'paid_at',tp.manual_paid_at,'collector_name',tp.manual_paid_collector_name,'amount_cents',coalesce(v_t.entry_fee_cents,0)) order by lower(p.name)) from public.tournament_players tp join public.players p on p.id=tp.player_id where tp.tournament_id=v_t.id and coalesce(tp.present,false)=true and coalesce(tp.registration_status,'')<>'waitlist' and coalesce(tp.is_substitute,false)=false),'[]'::jsonb),'walkins',coalesce((select jsonb_agg(jsonb_build_object('player_name',w.player_name,'paid',true,'paid_at',w.paid_at,'collector_name',w.collector_name,'amount_cents',w.amount_cents,'walkin',true) order by w.paid_at) from public.tournament_payment_walkins w where w.tournament_id=v_t.id),'[]'::jsonb));
  insert into public.tournament_payment_reports(tournament_id,workspace_id,report_data,created_by,created_at) values(v_t.id,v_t.workspace_id,v_report,auth.uid(),now()) on conflict(tournament_id) do update set report_data=excluded.report_data,created_by=excluded.created_by,created_at=now();
  update public.tournaments set status='finished',registration_open=false where id=v_t.id;
  insert into public.tournament_rating_sessions(tournament_id,workspace_id,opened_at,closes_at,status,opened_by) values(v_t.id,v_t.workspace_id,now(),now()+interval '48 hours','open',auth.uid()) on conflict(tournament_id) do update set opened_at=now(),closes_at=now()+interval '48 hours',status='open',opened_by=auth.uid();
  insert into public.tournament_rating_evaluators(tournament_id,evaluator_user_id)
  select v_t.id,wm.user_id from public.workspace_members wm where wm.workspace_id=v_t.workspace_id and wm.role in ('admin','coorganizer') and coalesce(wm.active,true)=true
  on conflict(tournament_id,evaluator_user_id) do update set completed_at=null;
  return v_report||jsonb_build_object('rating_session_open',true,'rating_closes_at',now()+interval '48 hours');
end $function$
;
