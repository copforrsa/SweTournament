CREATE OR REPLACE FUNCTION private.swe_king_advance_odd_v1(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tournaments%rowtype; r int; k int; n int; done int; m record;
 winners uuid[]:='{}';losers uuid[]:='{}';win uuid;lose uuid;bye uuid; next_bye uuid; candidates uuid[];
 team_count int;names text[]; ids uuid[]; i int; offset_order int;
begin
 select * into t from public.tournaments where id=p_tournament_id for update;
 if not found or t.rotation_mode<>'king_of_pitch' or not coalesce((t.rotation_state->>'initialized')::boolean,false) or coalesce((t.rotation_state->>'version')::int,0)<>4 then return jsonb_build_object('generated',false,'reason','inactive');end if;
 team_count:=(t.rotation_state->>'team_count')::int;k:=(team_count-1)/2;r:=(t.rotation_state->>'round')::int;
 if team_count not in(3,5,7) or r>=1000 then raise exception 'Circuit invalide';end if;
 select count(*),count(*) filter(where status='finished') into n,done from public.matches where tournament_id=p_tournament_id and rotation_generated and match_order between k*(r-1)+1 and k*r;
 if n<>k or done<>k then return jsonb_build_object('generated',false,'reason','waiting','finished',done,'total',n);end if;
 if coalesce((t.rotation_state->>'stop_after_round')::boolean,false) then return jsonb_build_object('generated',false,'reason','paused');end if;
 if exists(select 1 from public.matches where tournament_id=p_tournament_id and match_order>k*r) then return jsonb_build_object('generated',false,'reason','future_exists');end if;
 for m in select * from public.matches where tournament_id=p_tournament_id and match_order between k*(r-1)+1 and k*r order by match_order loop
   if m.home_score>m.away_score then win:=m.home_team_id;lose:=m.away_team_id;
   elsif m.away_score>m.home_score then win:=m.away_team_id;lose:=m.home_team_id;
   else
    if m.tie_break_winner_team_id not in(m.home_team_id,m.away_team_id) or m.tie_break_winner_team_id is null then raise exception 'Départage requis au match %',m.match_order;end if;
    win:=m.tie_break_winner_team_id;lose:=case when win=m.home_team_id then m.away_team_id else m.home_team_id end;
   end if;
   winners:=array_append(winners,win);losers:=array_append(losers,lose);
 end loop;
 bye:=(t.rotation_state->>'bye_team_id')::uuid;
 if bye is null then raise exception 'Équipe au repos introuvable';end if;
 -- A losing team rests next; the previously rested team always comes back.
 next_bye:=losers[(r-1)%k+1];
 if team_count=3 then
   ids:=array[winners[1],bye];
 elsif team_count=5 then
   ids:=array[winners[1],winners[2],bye,losers[case when next_bye=losers[1] then 2 else 1 end]];
 else
   -- King winner remains; middle winner challenges; lower winner climbs.
   ids:=array[winners[1],winners[2],winners[3]];
   for i in 1..3 loop if losers[i]<>next_bye then ids:=array_append(ids,losers[i]);end if;end loop;
   ids:=array_append(ids,bye);
 end if;
 if array_length(ids,1)<>2*k or (select count(distinct x) from unnest(ids) x)<>2*k or next_bye=any(ids) then raise exception 'Rotation invalide';end if;
 names:=array[ (select name from public.sports_pitches where id=t.king_pitch_id),
               (select name from public.sports_pitches where id=t.middle_pitch_id),
               (select name from public.sports_pitches where id=t.stream_pitch_id)];
 for i in 1..k loop
  insert into public.matches(tournament_id,home_team_id,away_team_id,match_order,pitch,status,round_label,rotation_role,rotation_generated)
  values(p_tournament_id,ids[2*i-1],ids[2*i],k*r+i,
  case when k=2 then case when i=1 then names[1] else names[3] end else names[i] end,
  'scheduled','Roi du terrain · Tour '||(r+1),
  case when i=1 then 'king' when k=3 and i=2 then 'middle' else 'stream' end,true);
 end loop;
 update public.tournaments set rotation_state=rotation_state||jsonb_build_object('round',r+1,'bye_team_id',next_bye,'king_holder_team_id',winners[1]) where id=p_tournament_id;
 return jsonb_build_object('generated',true,'round',r+1,'matches',k,'bye_team_id',next_bye);
end $function$;
CREATE OR REPLACE FUNCTION private.swe_king_auto_start_six_v1(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_t public.tournaments%rowtype;
  v_pitch_ids uuid[];
  v_roles text[] := array['king','middle','stream'];
  v_pitch_id uuid;
  v_pitch_name text;
  v_m public.matches%rowtype;
  v_match_ids uuid[] := array[]::uuid[];
  v_n int;
  v_team_count int;
  v_match_count int;
  v_distinct_teams int;
  v_advance jsonb;
begin
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found or v_t.format<>'king_of_pitch' or v_t.status='finished'
     or v_t.rotation_mode not in ('standard','king_of_pitch')
     or coalesce((v_t.rotation_state->>'initialized')::boolean,false)
     or coalesce((v_t.rotation_state->>'version')::int,1)>1 then
    return jsonb_build_object('started',false,'reason','inactive_or_already_started');
  end if;
  if coalesce(v_t.team_review_requested,false)
     and v_t.team_review_status is distinct from 'approved' then
    return jsonb_build_object('started',false,'reason','team_review_pending');
  end if;
  v_pitch_ids := array[v_t.king_pitch_id,v_t.middle_pitch_id,v_t.stream_pitch_id];
  if array_position(v_pitch_ids,null) is not null
     or (select count(distinct x) from unnest(v_pitch_ids) as ids(x))<>3
     or exists (select 1 from unnest(v_pitch_ids) as ids(x)
                where not (ids.x=any(v_t.reserved_pitch_ids))) then
    return jsonb_build_object('started',false,'reason','pitch_roles_incomplete');
  end if;
  select count(*) into v_team_count from public.teams where tournament_id=p_tournament_id;
  select count(*) into v_match_count from public.matches where tournament_id=p_tournament_id;
  if v_team_count<>6 or v_match_count<>3 then
    return jsonb_build_object('started',false,'reason','waiting_for_six_teams_three_matches',
                              'teams',v_team_count,'matches',v_match_count);
  end if;
  if (select count(*) from public.matches where tournament_id=p_tournament_id and status='finished')<>3 then
    return jsonb_build_object('started',false,'reason','waiting_for_initial_results');
  end if;
  if exists (
    select 1 from public.matches m
    left join public.teams h on h.id=m.home_team_id and h.tournament_id=p_tournament_id
    left join public.teams a on a.id=m.away_team_id and a.tournament_id=p_tournament_id
    where m.tournament_id=p_tournament_id
      and (m.match_order not between 1 and 3 or h.id is null or a.id is null
           or coalesce(m.king_custom_match,false))
  ) then
    return jsonb_build_object('started',false,'reason','non_initial_or_invalid_match');
  end if;
  select count(distinct x.team_id) into v_distinct_teams from (
    select home_team_id as team_id from public.matches where tournament_id=p_tournament_id
    union all
    select away_team_id as team_id from public.matches where tournament_id=p_tournament_id
  ) x;
  if v_distinct_teams<>6 then
    return jsonb_build_object('started',false,'reason','teams_not_distinct');
  end if;
  for v_n in 1..3 loop
    v_pitch_id := v_pitch_ids[v_n];
    select name into v_pitch_name from public.sports_pitches where id=v_pitch_id;
    if v_pitch_name is null then
      return jsonb_build_object('started',false,'reason','unknown_pitch');
    end if;
    select * into v_m from public.matches
     where tournament_id=p_tournament_id
       and lower(btrim(pitch))=lower(btrim(v_pitch_name))
     for update;
    if not found or v_m.id=any(v_match_ids) then
      return jsonb_build_object('started',false,'reason','initial_pitches_do_not_match');
    end if;
    if v_m.status='finished' and (
      v_m.home_score is null or v_m.away_score is null or
      (v_m.home_score=v_m.away_score and
        (v_m.tie_break_winner_team_id is null
         or v_m.tie_break_winner_team_id not in (v_m.home_team_id,v_m.away_team_id)
         or v_m.tie_break_method_used is distinct from
             (case when v_n=1 then 'penalties_3' else v_t.tie_break_method end)))
    ) then
      return jsonb_build_object('started',false,'reason','tiebreak_or_score_missing','match_order',v_m.match_order);
    end if;
    v_match_ids := array_append(v_match_ids,v_m.id);
  end loop;
  -- All eligibility checks passed: assign the three configured roles exactly once.
  for v_n in 1..3 loop
    update public.matches
       set rotation_generated=true,rotation_role=v_roles[v_n]
     where id=v_match_ids[v_n];
  end loop;
  update public.tournaments
     set rotation_mode='king_of_pitch',
         rotation_state=jsonb_build_object(
           'initialized',true,'version',2,'round',1,
           'stop_after_round',false,'started_at',now())
   where id=p_tournament_id;
  -- If all three results were already entered, recover the next round immediately.
  v_advance := private.swe_king_advance_v1(p_tournament_id);
  return jsonb_build_object('started',true,'advance',v_advance);
end;
$function$;
CREATE OR REPLACE FUNCTION private.swe_king_enforce_tiebreak_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_t public.tournaments%rowtype;
  v_holder uuid;
  v_round int;
begin
  if new.status is distinct from 'finished' or old.status='finished' then return new; end if;
  select * into v_t from public.tournaments where id=new.tournament_id;
  if not found or v_t.format<>'king_of_pitch'
     or v_t.rotation_mode<>'king_of_pitch'
     or (not coalesce((v_t.rotation_state->>'initialized')::boolean,false) and not coalesce((v_t.rotation_state->>'opening_prepared')::boolean,false))
     or coalesce((v_t.rotation_state->>'version')::integer,0)<2
     or not new.rotation_generated then return new; end if;
  if new.rotation_role not in ('king','middle','stream') then
    raise exception 'Le match Roi du terrain n’a pas de rôle valide';
  end if;
  if new.home_score is distinct from new.away_score then
    new.tie_break_winner_team_id=null;
    new.tie_break_method_used=null;
    return new;
  end if;
  v_round:=coalesce((v_t.rotation_state->>'round')::int,1);
  if new.rotation_role='king' then
    if v_round=1 then
      if new.tie_break_winner_team_id is null or new.tie_break_winner_team_id not in (new.home_team_id,new.away_team_id)
         or new.tie_break_method_used is distinct from 'penalties_3' then
        raise exception 'Premier match du Roi nul : TAB obligatoire à 3 tireurs pour désigner le premier Roi';
      end if;
    else
      v_holder:=nullif(v_t.rotation_state->>'king_holder_team_id','')::uuid;
      if v_holder is null or v_holder not in (new.home_team_id,new.away_team_id) then
        raise exception 'Le Roi en titre n’est pas identifié : rotation suspendue';
      end if;
      if new.tie_break_winner_team_id is not null
         and new.tie_break_winner_team_id<>v_holder then
        raise exception 'Match nul sur Carrefour : le Roi en titre reste, le prétendant sort';
      end if;
      new.tie_break_winner_team_id=v_holder;
      new.tie_break_method_used='king_retains';
    end if;
  else
    if new.tie_break_winner_team_id is null or new.tie_break_winner_team_id not in (new.home_team_id,new.away_team_id) then
      raise exception 'Match nul : désigne le vainqueur du départage';
    end if;
    -- UI may submit only the selected winner; use the already locked-in
    -- tournament method when none was transmitted. A conflicting explicit
    -- method is still rejected to preserve the official format rules.
    if new.tie_break_method_used is null then
      new.tie_break_method_used:=v_t.tie_break_method;
    end if;
    if new.tie_break_method_used is distinct from v_t.tie_break_method then
      raise exception 'Méthode de départage requise : %',v_t.tie_break_method;
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.swe_king_activate_prepared102(p_tournament_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE t public.tournaments%rowtype; k int; n int; done int; v int; valid_count int;
BEGIN
 SELECT * INTO t FROM public.tournaments WHERE id=p_tournament_id FOR UPDATE;
 IF NOT FOUND OR t.format<>'king_of_pitch' OR t.status='finished' OR t.rotation_mode<>'king_of_pitch'
   OR NOT coalesce((t.rotation_state->>'opening_prepared')::boolean,false)
   OR coalesce((t.rotation_state->>'initialized')::boolean,false) THEN
   RETURN jsonb_build_object('activated',false);
 END IF;
 k:=(t.rotation_state->>'matches_per_round')::int;
 v:=(t.rotation_state->>'version')::int;
 IF (SELECT count(*) FROM public.teams WHERE tournament_id=t.id)<>(t.rotation_state->>'team_count')::int THEN
   RAISE EXCEPTION 'Les équipes ont changé : vérifie la préparation du premier tour';
 END IF;
 SELECT count(*), count(*) FILTER(WHERE status='finished') INTO n,done
 FROM public.matches WHERE tournament_id=t.id AND rotation_generated AND match_order BETWEEN 1 AND k;
 IF n<>k OR done<>k OR (SELECT count(*) FROM public.matches WHERE tournament_id=t.id)<>k THEN
   RETURN jsonb_build_object('activated',false,'finished',done,'total',k);
 END IF;
 SELECT count(DISTINCT id) INTO valid_count FROM (
   SELECT home_team_id id FROM public.matches WHERE tournament_id=t.id
   UNION ALL SELECT away_team_id FROM public.matches WHERE tournament_id=t.id
 ) x;
 IF valid_count<>2*k THEN RAISE EXCEPTION 'Les équipes du premier tour doivent être différentes'; END IF;
 UPDATE public.tournaments SET rotation_state=rotation_state||jsonb_build_object('initialized',true,'started_at',now()) WHERE id=t.id;
 IF v=2 THEN RETURN private.swe_king_advance_v1(t.id);
 ELSIF v=3 THEN RETURN private.swe_king_advance_four_v1(t.id);
 ELSIF v=4 THEN RETURN private.swe_king_advance_odd_v1(t.id);
 ELSE RAISE EXCEPTION 'Version de rotation inconnue'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.swe_king_prepare_initial102(p_tournament_id uuid,p_matches jsonb,p_tie_break_method text DEFAULT 'shifumi_1')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE t public.tournaments%rowtype; n int; k int; i int; v int;
  h uuid; a uuid; p uuid; used_teams uuid[]:='{}'; used_pitches uuid[]:='{}';
  pitch_names text[]:='{}'; roles text[]; pn text; m public.matches%rowtype; bye uuid;
  existing_count int; result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE='42501'; END IF;
 SELECT * INTO t FROM public.tournaments WHERE id=p_tournament_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Tournoi introuvable'; END IF;
 IF NOT (private.is_workspace_operational_admin(t.workspace_id) OR private.is_platform_super_admin()) THEN
   RAISE EXCEPTION 'Droits organisateur requis' USING ERRCODE='42501';
 END IF;
 IF t.format<>'king_of_pitch' OR t.status='finished' OR t.rotation_mode NOT IN('standard','king_of_pitch')
   OR coalesce((t.rotation_state->>'initialized')::boolean,false) THEN RAISE EXCEPTION 'Le circuit est déjà actif ou le tournoi est terminé'; END IF;
 IF coalesce(t.team_review_requested,false) AND t.team_review_status IS DISTINCT FROM 'approved' THEN RAISE EXCEPTION 'Valide les compositions avant de préparer les matchs'; END IF;
 SELECT count(*) INTO n FROM public.teams WHERE tournament_id=t.id;
 IF n NOT IN (3,4,5,6,7) THEN RAISE EXCEPTION 'Il faut entre 3 et 7 équipes'; END IF;
 k:=n/2; v:=CASE WHEN n=6 THEN 2 WHEN n=4 THEN 3 ELSE 4 END;
 IF jsonb_typeof(p_matches) IS DISTINCT FROM 'array' OR jsonb_array_length(p_matches)<>k THEN RAISE EXCEPTION 'Prépare exactement % matchs',k; END IF;
 IF p_tie_break_method IS NULL OR p_tie_break_method NOT IN ('shifumi_1','shifumi_3','penalties') THEN RAISE EXCEPTION 'Départage non valide'; END IF;
 roles:=CASE WHEN k=1 THEN ARRAY['king'] WHEN k=2 THEN ARRAY['king','stream'] ELSE ARRAY['king','middle','stream'] END;
 SELECT count(*) INTO existing_count FROM public.matches WHERE tournament_id=t.id;
 IF existing_count>k OR EXISTS (SELECT 1 FROM public.matches WHERE tournament_id=t.id AND (match_order NOT BETWEEN 1 AND k OR king_custom_match)) THEN
  RAISE EXCEPTION 'Des rencontres supplémentaires existent : vérifie les matchs avant de préparer la rotation';
 END IF;
 IF (SELECT count(DISTINCT match_order) FROM public.matches WHERE tournament_id=t.id)<>existing_count THEN RAISE EXCEPTION 'Ordre des matchs existants incohérent'; END IF;
 FOR i IN 1..k LOOP
   h:=(p_matches->(i-1)->>'home_team_id')::uuid; a:=(p_matches->(i-1)->>'away_team_id')::uuid; p:=(p_matches->(i-1)->>'pitch_id')::uuid;
   IF h IS NULL OR a IS NULL OR h=a OR h=ANY(used_teams) OR a=ANY(used_teams) OR
      (SELECT count(*) FROM public.teams WHERE tournament_id=t.id AND id IN(h,a))<>2 THEN
      RAISE EXCEPTION 'Match % : choisis deux équipes différentes, une seule fois chacune',i;
   END IF;
   IF p IS NULL OR p=ANY(used_pitches) OR NOT (p=ANY(t.reserved_pitch_ids)) THEN RAISE EXCEPTION 'Match % : terrain réservé distinct requis',i; END IF;
   SELECT name INTO pn FROM public.sports_pitches WHERE id=p AND active;
   IF pn IS NULL THEN RAISE EXCEPTION 'Terrain indisponible'; END IF;
   used_teams:=used_teams||ARRAY[h,a]; used_pitches:=array_append(used_pitches,p); pitch_names:=array_append(pitch_names,pn);
   SELECT * INTO m FROM public.matches WHERE tournament_id=t.id AND match_order=i FOR UPDATE;
   IF FOUND THEN
     IF m.home_team_id IS DISTINCT FROM h OR m.away_team_id IS DISTINCT FROM a OR lower(btrim(m.pitch)) IS DISTINCT FROM lower(btrim(pn)) THEN
       RAISE EXCEPTION 'Match % déjà enregistré : réutilise ses équipes et son terrain. Réinitialise uniquement si tu souhaites refaire un premier tour non joué.',i;
     END IF;
     IF m.status='finished' AND m.home_score=m.away_score AND
       (m.tie_break_winner_team_id IS NULL OR m.tie_break_winner_team_id NOT IN(h,a) OR m.tie_break_method_used IS DISTINCT FROM CASE WHEN i=1 THEN 'penalties_3' ELSE p_tie_break_method END) THEN
       RAISE EXCEPTION 'Match % : départage requis ou incohérent',i;
     END IF;
   END IF;
 END LOOP;
 IF n%2=1 THEN SELECT id INTO bye FROM public.teams WHERE tournament_id=t.id AND NOT(id=ANY(used_teams)); END IF;
 UPDATE public.tournaments SET rotation_mode='king_of_pitch',king_pitch_id=used_pitches[1],
   middle_pitch_id=CASE WHEN k=3 THEN used_pitches[2] ELSE middle_pitch_id END,
   stream_pitch_id=CASE WHEN k>=2 THEN used_pitches[k] ELSE stream_pitch_id END,
   tie_break_method=p_tie_break_method,rotation_state=jsonb_build_object('initialized',false,'opening_prepared',true,'version',v,'team_count',n,'matches_per_round',k,
   'round',1,'bye_team_id',bye,'stop_after_round',false,'prepared_at',now()) WHERE id=t.id;
 FOR i IN 1..k LOOP
   h:=used_teams[2*i-1];a:=used_teams[2*i];
   IF EXISTS(SELECT 1 FROM public.matches WHERE tournament_id=t.id AND match_order=i) THEN
      UPDATE public.matches SET rotation_generated=true,rotation_role=roles[i],round_label=coalesce(round_label,'Roi du terrain · Tour 1') WHERE tournament_id=t.id AND match_order=i;
   ELSE
      INSERT INTO public.matches(tournament_id,home_team_id,away_team_id,match_order,pitch,status,round_label,rotation_role,rotation_generated)
      VALUES(t.id,h,a,i,pitch_names[i],'scheduled','Roi du terrain · Tour 1',roles[i],true);
   END IF;
 END LOOP;
 result:=private.swe_king_activate_prepared102(t.id);
 RETURN jsonb_build_object('prepared',true,'matches',k,'bye_team_id',bye,'rotation',result);
END $$;

CREATE OR REPLACE FUNCTION private.swe_king_activate_prepared_trigger102()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF OLD.status IS DISTINCT FROM 'finished' AND NEW.status='finished' THEN
   PERFORM private.swe_king_activate_prepared102(NEW.tournament_id);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER swe_king_activate_prepared_102 AFTER UPDATE OF status ON public.matches FOR EACH ROW EXECUTE FUNCTION private.swe_king_activate_prepared_trigger102();
REVOKE ALL ON FUNCTION private.swe_king_activate_prepared102(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.swe_king_activate_prepared_trigger102() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.swe_king_prepare_initial102(uuid,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.swe_king_prepare_initial102(uuid,jsonb,text) TO authenticated;
