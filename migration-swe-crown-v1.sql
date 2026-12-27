-- La Couronne du SWÉ: separate format, 6 teams, 3 pitches, five full rounds.
-- No data migration. Existing tournament modes and ratings are untouched.
ALTER TABLE public.tournaments DROP CONSTRAINT tournaments_format_check;
ALTER TABLE public.tournaments ADD CONSTRAINT tournaments_format_check
 CHECK(format IN ('classic','king_of_pitch','league','conquest','fast_conquest','swe_crown'));

-- Pure planner, shared by production and deterministic simulations. All six
-- assignments are evaluated together, not by independent pitch queues.
CREATE OR REPLACE FUNCTION private.swe_crown_plan_v1(p_teams uuid[], p_history jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
WITH RECURSIVE
 hist AS (
  SELECT * FROM jsonb_to_recordset(p_history) AS x(home_team_id uuid,away_team_id uuid,
   home_score integer,away_score integer,rotation_role text,match_order integer)
 ),
 last_round AS (SELECT * FROM hist WHERE match_order>(SELECT max(match_order)-3 FROM hist)),
 last_king AS (
  SELECT CASE WHEN home_score>away_score THEN home_team_id WHEN away_score>home_score THEN away_team_id END holder,
   home_team_id,away_team_id FROM last_round WHERE rotation_role='king'
 ),
 last_scores AS (
  SELECT home_team_id id,home_score goals,rotation_role role FROM last_round
  UNION ALL SELECT away_team_id,away_score,rotation_role FROM last_round
 ),
 visits AS (
  SELECT id,(SELECT count(*) FROM hist WHERE rotation_role='king' AND id IN(home_team_id,away_team_id))::int n
  FROM unnest(p_teams) id
 ),
 candidates AS (
  SELECT s.id,s.goals,s.role,v.n FROM last_scores s JOIN visits v USING(id) WHERE s.role<>'king'
 ),
 pair_counts AS (
  SELECT least(home_team_id,away_team_id) a,greatest(home_team_id,away_team_id) b,count(*)::int n,
   bool_or(match_order>(SELECT max(match_order)-3 FROM hist)) recent FROM hist GROUP BY 1,2
 ),
 perms(ids) AS (
  SELECT ARRAY[]::uuid[] UNION ALL
  SELECT ids||t.id FROM perms CROSS JOIN unnest(p_teams) t(id) WHERE cardinality(ids)<6 AND NOT t.id=ANY(ids)
 ),
 valid AS (
  SELECT p.ids,k.holder,
   c1.n n1,c2.n n2,c1.goals g1,c2.goals g2,c1.role r1,c2.role r2
  FROM perms p CROSS JOIN last_king k
  LEFT JOIN candidates c1 ON c1.id=p.ids[1]
  JOIN candidates c2 ON c2.id=p.ids[2]
  WHERE cardinality(p.ids)=6 AND p.ids[3]<p.ids[4] AND p.ids[5]<p.ids[6]
   AND ((k.holder IS NOT NULL AND p.ids[1]=k.holder)
        OR (k.holder IS NULL AND c1.id IS NOT NULL AND p.ids[1]<p.ids[2]))
 ),
 ranked AS (
  SELECT v.*,
   (CASE WHEN n1=0 THEN 1 ELSE 0 END+CASE WHEN n2=0 THEN 1 ELSE 0 END) fresh,
   COALESCE(k.n,0) king_repeats,COALESCE(m.n,0) middle_repeats,COALESCE(s.n,0) stream_repeats,
   (CASE WHEN COALESCE(k.recent,false) THEN 1 ELSE 0 END+
    CASE WHEN COALESCE(m.recent,false) THEN 1 ELSE 0 END+
    CASE WHEN COALESCE(s.recent,false) THEN 1 ELSE 0 END) consecutive,
   (CASE WHEN k.n>0 THEN 1 ELSE 0 END+CASE WHEN m.n>0 THEN 1 ELSE 0 END+CASE WHEN s.n>0 THEN 1 ELSE 0 END) repeats
  FROM valid v
  LEFT JOIN pair_counts k ON k.a=least(ids[1],ids[2]) AND k.b=greatest(ids[1],ids[2])
  LEFT JOIN pair_counts m ON m.a=least(ids[3],ids[4]) AND m.b=greatest(ids[3],ids[4])
  LEFT JOIN pair_counts s ON s.a=least(ids[5],ids[6]) AND s.b=greatest(ids[5],ids[6])
 ),
 best AS (
  SELECT * FROM ranked
  ORDER BY fresh DESC, -- guarantee first access, even if a lower scoring team needs it
   CASE WHEN holder IS NULL AND r1=r2 THEN 1 ELSE 0 END, -- prefer one challenger per lower pitch
   (COALESCE(g1,0)+g2) DESC,king_repeats,
   (COALESCE(n1,0)+n2),repeats,consecutive,(king_repeats+middle_repeats+stream_repeats),ids
  LIMIT 1
 )
 SELECT jsonb_build_array(
  jsonb_build_object('home_team_id',ids[1],'away_team_id',ids[2],'rotation_role','king'),
  jsonb_build_object('home_team_id',ids[3],'away_team_id',ids[4],'rotation_role','middle'),
  jsonb_build_object('home_team_id',ids[5],'away_team_id',ids[6],'rotation_role','stream'))
 FROM best
$$;
REVOKE ALL ON FUNCTION private.swe_crown_plan_v1(uuid[],jsonb) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.swe_crown_prepare_v1(p_tournament_id uuid,p_matches jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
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
  RAISE EXCEPTION 'Préparation réservée à un nouveau tournoi La Couronne du SWÉ sans matchs'; END IF;
 IF coalesce(t.team_review_requested,false) AND t.team_review_status IS DISTINCT FROM 'approved' THEN
  RAISE EXCEPTION 'Valide les compositions avant de préparer les matchs'; END IF;
 IF (SELECT count(*) FROM public.teams WHERE tournament_id=t.id)<>6 OR cardinality(t.reserved_pitch_ids)<>3 THEN
  RAISE EXCEPTION 'La Couronne du SWÉ nécessite 6 équipes et 3 terrains réservés'; END IF;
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
  VALUES(t.id,used_teams[2*i-1],used_teams[2*i],i,names[i],'scheduled','Tour 1 · La Couronne du SWÉ',roles[i],true);
 END LOOP;
 RETURN jsonb_build_object('prepared',true,'matches',3);
END $$;
REVOKE ALL ON FUNCTION public.swe_crown_prepare_v1(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.swe_crown_prepare_v1(uuid,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION private.swe_crown_after_finish_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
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
  3*r+i,pitch_names[i],'in_progress','Tour '||(r+1)||' · La Couronne du SWÉ',role_names[i],true);
 END LOOP;
 UPDATE public.tournaments SET rotation_state=rotation_state||jsonb_build_object('round',r+1,'king_holder_team_id',k) WHERE id=t.id;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.swe_crown_after_finish_v1() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER swe_crown_after_finish_v1 AFTER UPDATE OF status ON public.matches
 FOR EACH ROW EXECUTE FUNCTION private.swe_crown_after_finish_v1();

-- Do not apply a tie-break from another mode; enforce generated matches only.
CREATE OR REPLACE FUNCTION private.swe_crown_match_guard_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.tournaments%rowtype;
BEGIN
 SELECT * INTO t FROM public.tournaments WHERE id=NEW.tournament_id;
 IF NOT FOUND OR t.format<>'swe_crown' THEN RETURN NEW; END IF;
 IF NOT NEW.rotation_generated OR NEW.king_custom_match OR NEW.rotation_role NOT IN('king','middle','stream') THEN
  RAISE EXCEPTION 'La Couronne du SWÉ : prépare les rencontres avec la rotation automatique'; END IF;
 IF TG_OP='UPDATE' AND (OLD.home_team_id IS DISTINCT FROM NEW.home_team_id OR OLD.away_team_id IS DISTINCT FROM NEW.away_team_id
   OR OLD.match_order IS DISTINCT FROM NEW.match_order OR OLD.pitch IS DISTINCT FROM NEW.pitch OR OLD.rotation_role IS DISTINCT FROM NEW.rotation_role) THEN
  RAISE EXCEPTION 'Les rencontres automatiques ne peuvent pas être modifiées individuellement'; END IF;
 IF NEW.status='finished' THEN NEW.tie_break_winner_team_id:=NULL;NEW.tie_break_method_used:=NULL; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.swe_crown_match_guard_v1() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER swe_crown_match_guard_v1 BEFORE INSERT OR UPDATE OF status,home_team_id,away_team_id,match_order,pitch,rotation_role,rotation_generated,king_custom_match ON public.matches
 FOR EACH ROW EXECUTE FUNCTION private.swe_crown_match_guard_v1();
