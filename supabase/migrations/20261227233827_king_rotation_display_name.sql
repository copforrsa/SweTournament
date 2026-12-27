-- Only visible labels change; keep the same tournament format IDs, points and rotation functions.
CREATE OR REPLACE FUNCTION private.swe_crown_after_finish_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE t public.tournaments%rowtype; r int; max_r int; h jsonb; team_ids uuid[]; plan jsonb; i int; k uuid;
 role_names text[]:=ARRAY['king','middle','stream']; pitch_names text[]:=ARRAY['Carrefour','Mercedes','Boulogne'];
BEGIN
 IF NEW.status<>'finished' OR OLD.status='finished' OR NOT NEW.rotation_generated THEN RETURN NEW; END IF;
 -- Lock only the new format, serialize the three match closures and generate once.
 SELECT * INTO t FROM public.tournaments WHERE id=NEW.tournament_id AND format='swe_crown' FOR UPDATE;
 IF NOT FOUND OR t.status='finished' OR NOT coalesce((t.rotation_state->>'initialized')::boolean,false)
  OR coalesce((t.rotation_state->>'complete')::boolean,false) THEN RETURN NEW; END IF;
 r:=coalesce((t.rotation_state->>'round')::int,1);max_r:=coalesce((t.rotation_state->>'max_rounds')::int,5);
 IF NEW.match_order NOT BETWEEN 3*r-2 AND 3*r THEN RETURN NEW; END IF;
 IF (SELECT count(*) FROM public.matches WHERE tournament_id=t.id AND match_order BETWEEN 3*r-2 AND 3*r AND status='finished')<>3 THEN RETURN NEW; END IF;
 SELECT CASE WHEN home_score>away_score THEN home_team_id WHEN away_score>home_score THEN away_team_id END INTO k
 FROM public.matches WHERE tournament_id=t.id AND match_order=3*r-2 AND rotation_role='king';
 IF r>=max_r THEN
  UPDATE public.tournaments SET rotation_state=rotation_state||jsonb_build_object('king_holder_team_id',k,'complete',true) WHERE id=t.id;
  RETURN NEW;
 END IF;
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
 UPDATE public.tournaments SET rotation_state=rotation_state||jsonb_build_object('round',r+1,'king_holder_team_id',k) WHERE id=t.id;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION private.swe_crown_match_guard_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE t public.tournaments%rowtype;
BEGIN
 SELECT * INTO t FROM public.tournaments WHERE id=NEW.tournament_id;
 IF NOT FOUND OR t.format<>'swe_crown' THEN RETURN NEW; END IF;
 IF NOT NEW.rotation_generated OR NEW.king_custom_match OR NEW.rotation_role NOT IN('king','middle','stream') THEN
  RAISE EXCEPTION 'Roi du terrain : prépare les rencontres avec la rotation automatique'; END IF;
 IF TG_OP='UPDATE' AND (OLD.home_team_id IS DISTINCT FROM NEW.home_team_id OR OLD.away_team_id IS DISTINCT FROM NEW.away_team_id
   OR OLD.match_order IS DISTINCT FROM NEW.match_order OR OLD.pitch IS DISTINCT FROM NEW.pitch OR OLD.rotation_role IS DISTINCT FROM NEW.rotation_role) THEN
  RAISE EXCEPTION 'Les rencontres automatiques ne peuvent pas être modifiées individuellement'; END IF;
 IF NEW.status='finished' THEN NEW.tie_break_winner_team_id:=NULL;NEW.tie_break_method_used:=NULL; END IF;
 RETURN NEW;
END $function$;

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
 rotation_state=jsonb_build_object('version',1,'initialized',true,'opening_prepared',true,'team_count',6,
 'matches_per_round',3,'round',1,'max_rounds',5,'king_holder_team_id',null,'complete',false)
 WHERE id=t.id;
 FOR i IN 1..3 LOOP
  INSERT INTO public.matches(tournament_id,home_team_id,away_team_id,match_order,pitch,status,round_label,rotation_role,rotation_generated)
  VALUES(t.id,used_teams[2*i-1],used_teams[2*i],i,names[i],'scheduled','Tour 1 · Roi du terrain',roles[i],true);
 END LOOP;
 RETURN jsonb_build_object('prepared',true,'matches',3);
END $function$;

UPDATE public.matches AS m SET round_label=replace(m.round_label,'La Couronne du SWÉ','Roi du terrain') FROM public.tournaments AS t WHERE t.id=m.tournament_id AND t.format='swe_crown' AND m.round_label LIKE '%La Couronne du SWÉ%';
