-- Keep the existing team's seeding order, including historical tournament overrides.
do $migration$
declare
  original text := pg_get_functiondef('public.conquest_create_qualification_v2(uuid,boolean)'::regprocedure);
  updated text;
begin
  if position('v_count not between 4 and 6' in original)=0 or
     position('if v_slots>v_count then v_rotation:=array_append(v_rotation,null::uuid); end if;' in original)=0 then
    raise exception 'Unexpected version of the Conquête qualification generator';
  end if;
  updated := replace(original,'v_count not between 4 and 6','v_count not between 4 and 7');
  updated := replace(updated,'4, 5 ou 6 équipes validées','de 4 à 7 équipes validées');
  -- With seven teams the ghost stays fixed while all seven real teams rotate.
  -- The other three pairings use one pitch each. Over seven rounds, each team
  -- rests once and plays twice on each of the three pitches.
  updated := replace(updated,
    'if v_slots>v_count then v_rotation:=array_append(v_rotation,null::uuid); end if;',
    'if v_count=7 then
      v_rotation:=array_prepend(null::uuid,v_rotation);
    elsif v_slots>v_count then
      v_rotation:=array_append(v_rotation,null::uuid);
    end if;');
  -- Older installations still have the bounds of the descending loop reversed.
  updated := replace(updated, 'in reverse 3..v_slots loop', 'in reverse v_slots..3 loop');
  execute updated;
end $migration$;

CREATE OR REPLACE FUNCTION public.conquest_start_selected_playoffs_v1(p_tournament_id uuid, p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare t public.tournaments%rowtype; w public.tournament_format_workflows%rowtype; ranks uuid[]; n integer;
begin
  if p_mode is null or p_mode not in ('direct','semi','full') then raise exception 'Format invalide'; end if;
  select * into t from public.tournaments where id=p_tournament_id for update;
  if not found or t.format<>'conquest' or t.status='finished' then raise exception 'Tournoi Conquête indisponible'; end if;
  if auth.uid() is null or not private.is_workspace_admin(t.workspace_id) then raise exception 'Accès administrateur requis'; end if;
  select * into w from public.tournament_format_workflows where tournament_id=t.id and format='conquest' for update;
  if not found or w.phase<>'playoff_ready' then raise exception 'Qualifications non terminées ou tableau déjà lancé'; end if;
  if exists(select 1 from public.matches where tournament_id=t.id and competition_type in ('conquest_playoff','classification')) then raise exception 'Tableau déjà existant'; end if;
  ranks:=public.conquest_ranked_teams_v2(t.id); n:=cardinality(ranks);
  if n not between 4 and 7 or n<>(select count(*) from public.teams where tournament_id=t.id) or n*(n-1)/2<>(select count(*) from public.matches where tournament_id=t.id and competition_type='championship_qualification' and status='finished') or exists(select 1 from public.matches where tournament_id=t.id and competition_type='championship_qualification' and status<>'finished') then raise exception 'Qualifications incomplètes'; end if;
  update public.tournament_format_workflows set config=coalesce(config,'{}'::jsonb)||jsonb_build_object('playoff_mode',p_mode) where tournament_id=t.id;
  if p_mode='full' then return public.conquest_start_playoffs_v2(t.id); end if;
  if p_mode='direct' then
    perform public.conquest_add_match_v2(t.id,ranks[1],ranks[2],'conquest_playoff','final','final','Conquête • Finale');
  else
    perform public.conquest_add_match_v2(t.id,ranks[1],ranks[4],'conquest_playoff','semi_final','semi_1','Conquête • Demi-finale 1');
    perform public.conquest_add_match_v2(t.id,ranks[2],ranks[3],'conquest_playoff','semi_final','semi_2','Conquête • Demi-finale 2');
  end if;
  update public.tournament_format_workflows set phase='playoffs',state=state||jsonb_build_object('ranking',to_jsonb(ranks),'playoff_mode',p_mode),updated_at=now() where tournament_id=t.id;
  update public.tournaments set rotation_state=coalesce(rotation_state,'{}'::jsonb)||jsonb_build_object('format_workflow',jsonb_build_object('format','conquest','phase','playoffs','ranking',to_jsonb(ranks),'playoff_mode',p_mode,'version',2)) where id=t.id;
  return jsonb_build_object('phase','playoffs','playoff_mode',p_mode);
end; $function$;

CREATE OR REPLACE FUNCTION public.conquest_start_playoffs_v2(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare t public.tournaments%rowtype; w public.tournament_format_workflows%rowtype; v_ranking uuid[]; v_count integer;
begin
  select * into t from public.tournaments where id=p_tournament_id for update;
  if not found or t.format<>'conquest' then raise exception 'Ce tournoi n’est pas une Conquête'; end if;
  perform public.conquest_assert_operator_v2(t.workspace_id,t.id);
  select * into w from public.tournament_format_workflows where tournament_id=t.id and format='conquest' for update;
  if not found or w.phase<>'playoff_ready' then raise exception 'Termine d’abord le championnat de qualification'; end if;
  select array_agg(value::uuid order by ordinality) into v_ranking from jsonb_array_elements_text(w.state->'ranking') with ordinality;
  v_count:=coalesce(array_length(v_ranking,1),0);
  if v_count=4 then
    perform public.conquest_add_match_v2(t.id,v_ranking[1],v_ranking[4],'conquest_playoff','semi_final','semi_1','Conquête • Demi-finale 1');
    perform public.conquest_add_match_v2(t.id,v_ranking[2],v_ranking[3],'conquest_playoff','semi_final','semi_2','Conquête • Demi-finale 2');
  elsif v_count=5 then
    perform public.conquest_add_match_v2(t.id,v_ranking[4],v_ranking[5],'conquest_playoff','playoff','playin_4_5','Conquête • Barrage 4e / 5e');
    perform public.conquest_add_match_v2(t.id,v_ranking[2],v_ranking[3],'conquest_playoff','semi_final','semi_2','Conquête • Demi-finale 2');
  elsif v_count in (6,7) then
    if v_count=7 then
      perform public.conquest_add_match_v2(t.id,v_ranking[2],v_ranking[7],'conquest_playoff','playoff','playin_2_7','Conquête • Barrage 2e / 7e');
    end if;
    perform public.conquest_add_match_v2(t.id,v_ranking[3],v_ranking[6],'conquest_playoff','playoff','playin_3_6','Conquête • Barrage 3e / 6e');
    perform public.conquest_add_match_v2(t.id,v_ranking[4],v_ranking[5],'conquest_playoff','playoff','playin_4_5','Conquête • Barrage 4e / 5e');
  else
    raise exception 'Le tableau Conquête accepte de 4 à 7 équipes';
  end if;
  update public.tournament_format_workflows set phase='playoffs',updated_at=now() where tournament_id=t.id;
  update public.tournaments set rotation_state=coalesce(rotation_state,'{}'::jsonb)||jsonb_build_object('format_workflow',jsonb_build_object('format','conquest','phase','playoffs','ranking',to_jsonb(v_ranking),'version',2)) where id=t.id;
  return jsonb_build_object('phase','playoffs','ranking',to_jsonb(v_ranking));
end;
$function$;

CREATE OR REPLACE FUNCTION public.conquest_refresh_v2(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare
  t public.tournaments%rowtype;
  w public.tournament_format_workflows%rowtype;
  v_team_count integer;
  v_ranking uuid[];
  v_a uuid; v_b uuid; v_c uuid; v_d uuid;
  v_final_winner uuid;
  v_playin_2_7_winner uuid;
begin
  select * into t from public.tournaments where id=p_tournament_id for update;
  if not found or t.format<>'conquest' then raise exception 'Ce tournoi n’est pas une Conquête'; end if;
  perform public.conquest_assert_operator_v2(t.workspace_id,t.id);
  select * into w from public.tournament_format_workflows where tournament_id=t.id and format='conquest' for update;
  if not found then raise exception 'Le workflow Conquête n’est pas initialisé'; end if;
  v_team_count:=coalesce((w.config->>'team_count')::integer,0);

  if w.phase='qualification' then
    if exists(select 1 from public.matches where tournament_id=t.id and competition_type='championship_qualification' and status<>'finished') then
      return jsonb_build_object('phase','qualification','ready',false);
    end if;
    v_ranking:=public.conquest_ranked_teams_v2(t.id);
    update public.tournament_format_workflows
      set phase='playoff_ready', state=jsonb_build_object('ranking',to_jsonb(v_ranking),'qualified_at',now()), updated_at=now()
      where tournament_id=t.id;
    update public.tournaments
      set rotation_mode='conquest', rotation_state=coalesce(rotation_state,'{}'::jsonb)||jsonb_build_object('format_workflow',jsonb_build_object('format','conquest','phase','playoff_ready','ranking',to_jsonb(v_ranking),'version',2))
      where id=t.id;
    return jsonb_build_object('phase','playoff_ready','ready',true,'ranking',to_jsonb(v_ranking));
  end if;

  if w.phase<>'playoffs' then
    return jsonb_build_object('phase',w.phase,'state',w.state);
  end if;

  select case when home_score>away_score then home_team_id when away_score>home_score then away_team_id else tie_break_winner_team_id end into v_a
    from public.matches where tournament_id=t.id and format_slot='playin_4_5' and status='finished';
  select case when home_score>away_score then home_team_id when away_score>home_score then away_team_id else tie_break_winner_team_id end into v_b
    from public.matches where tournament_id=t.id and format_slot='playin_3_6' and status='finished';
  select case when home_score>away_score then home_team_id when away_score>home_score then away_team_id else tie_break_winner_team_id end into v_c
    from public.matches where tournament_id=t.id and format_slot='semi_1' and status='finished';
  select case when home_score>away_score then home_team_id when away_score>home_score then away_team_id else tie_break_winner_team_id end into v_d
    from public.matches where tournament_id=t.id and format_slot='semi_2' and status='finished';

  if v_team_count=5 and v_a is not null then
    perform public.conquest_add_match_v2(t.id,(w.state->'ranking'->>0)::uuid,v_a,'conquest_playoff','semi_final','semi_1','Conquête • Demi-finale 1');
  elsif v_team_count in (6,7) then
    if v_a is not null then perform public.conquest_add_match_v2(t.id,(w.state->'ranking'->>0)::uuid,v_a,'conquest_playoff','semi_final','semi_1','Conquête • Demi-finale 1'); end if;
    if v_team_count=7 then
      select case when home_score>away_score then home_team_id when away_score>home_score then away_team_id else tie_break_winner_team_id end
        into v_playin_2_7_winner from public.matches
        where tournament_id=t.id and format_slot='playin_2_7' and status='finished';
    else
      v_playin_2_7_winner:=(w.state->'ranking'->>1)::uuid;
    end if;
    if v_b is not null and v_playin_2_7_winner is not null then
      perform public.conquest_add_match_v2(t.id,v_playin_2_7_winner,v_b,'conquest_playoff','semi_final','semi_2','Conquête • Demi-finale 2');
    end if;
  end if;

  -- Reload the semi-final winners after possibly adding delayed semi-finals.
  select case when home_score>away_score then home_team_id when away_score>home_score then away_team_id else tie_break_winner_team_id end into v_c
    from public.matches where tournament_id=t.id and format_slot='semi_1' and status='finished';
  select case when home_score>away_score then home_team_id when away_score>home_score then away_team_id else tie_break_winner_team_id end into v_d
    from public.matches where tournament_id=t.id and format_slot='semi_2' and status='finished';
  if v_c is not null and v_d is not null then
    perform public.conquest_add_match_v2(t.id,v_c,v_d,'conquest_playoff','final','final','Conquête • Finale');
    if coalesce(w.config->>'playoff_mode','full')='full' then
    perform public.conquest_add_match_v2(
      t.id,
      (select case when home_team_id=v_c then away_team_id else home_team_id end from public.matches where tournament_id=t.id and format_slot='semi_1' limit 1),
      (select case when home_team_id=v_d then away_team_id else home_team_id end from public.matches where tournament_id=t.id and format_slot='semi_2' limit 1),
      'classification','classification','third_place','Conquête • Match pour la 3e place'
    );
    end if;
  end if;
  if v_team_count=6 and v_a is not null and v_b is not null then
    perform public.conquest_add_match_v2(
      t.id,
      (select case when home_team_id=v_a then away_team_id else home_team_id end from public.matches where tournament_id=t.id and format_slot='playin_4_5' limit 1),
      (select case when home_team_id=v_b then away_team_id else home_team_id end from public.matches where tournament_id=t.id and format_slot='playin_3_6' limit 1),
      'classification','classification','fifth_place','Conquête • Match pour la 5e place'
    );
  end if;

  select case when home_score>away_score then home_team_id when away_score>home_score then away_team_id else tie_break_winner_team_id end into v_final_winner
    from public.matches where tournament_id=t.id and format_slot='final' and status='finished';
  if v_final_winner is not null then
    update public.tournament_format_workflows
      set phase='finished',state=state||jsonb_build_object('winner_team_id',v_final_winner,'finished_at',now()),updated_at=now()
      where tournament_id=t.id;
    update public.tournaments
      set rotation_state=coalesce(rotation_state,'{}'::jsonb)||jsonb_build_object('format_workflow',jsonb_build_object('format','conquest','phase','finished','winner_team_id',v_final_winner,'version',2))
      where id=t.id;
    return jsonb_build_object('phase','finished','winner_team_id',v_final_winner);
  end if;
  return jsonb_build_object('phase','playoffs');
end;
$function$;

CREATE OR REPLACE FUNCTION public.conquest_add_match_v2(p_tournament_id uuid, p_home_team_id uuid, p_away_team_id uuid, p_type text, p_stage text, p_slot text, p_label text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_order integer;
  v_pitch_ids uuid[];
  v_pitch_id uuid;
  v_pitch_name text;
begin
  if p_home_team_id is null or p_away_team_id is null or p_home_team_id=p_away_team_id then
    return;
  end if;

  -- Refreshes can revisit a completed bracket edge. Skip its slot before
  -- the match-integrity trigger checks whether these teams are playing.
  if exists(select from public.matches where tournament_id=p_tournament_id and format_slot=p_slot) then
    return;
  end if;

  select coalesce(max(match_order),0)+1 into v_order
  from public.matches where tournament_id=p_tournament_id;

  select reserved_pitch_ids into v_pitch_ids
  from public.tournaments where id=p_tournament_id;

  if coalesce(cardinality(v_pitch_ids),0)=0 then
    raise exception 'Aucun terrain n’est réservé pour ce tournoi';
  end if;

  v_pitch_id:=v_pitch_ids[((v_order-1) % cardinality(v_pitch_ids))+1];
  select name into v_pitch_name from public.sports_pitches where id=v_pitch_id and active;

  if v_pitch_name is null then
    raise exception 'Un terrain réservé est introuvable ou inactif';
  end if;

  insert into public.matches(
    tournament_id, home_team_id, away_team_id, match_order, status, home_score, away_score,
    pitch, round_label, rotation_role, rotation_generated, competition_type, format_stage, format_slot, workflow_version
  ) values (
    p_tournament_id, p_home_team_id, p_away_team_id, v_order, 'scheduled', 0, 0,
    v_pitch_name, p_label, 'conquest_v2', true, p_type, p_stage, p_slot, 2
  ) on conflict (tournament_id, format_slot) where format_slot is not null do nothing;
end;
$function$;

notify pgrst,'reload schema';
