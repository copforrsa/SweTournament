-- Admin-selectable Conquête bracket; existing full format remains unchanged.
create or replace function public.conquest_refresh_v2(p_tournament_id uuid)
returns jsonb
language plpgsql security definer set search_path='public','private'
as $$
declare
  t public.tournaments%rowtype;
  w public.tournament_format_workflows%rowtype;
  v_team_count integer;
  v_ranking uuid[];
  v_a uuid; v_b uuid; v_c uuid; v_d uuid;
  v_final_winner uuid;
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
  elsif v_team_count=6 then
    if v_a is not null then perform public.conquest_add_match_v2(t.id,(w.state->'ranking'->>0)::uuid,v_a,'conquest_playoff','semi_final','semi_1','Conquête • Demi-finale 1'); end if;
    if v_b is not null then perform public.conquest_add_match_v2(t.id,(w.state->'ranking'->>1)::uuid,v_b,'conquest_playoff','semi_final','semi_2','Conquête • Demi-finale 2'); end if;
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
$$;

create or replace function public.conquest_start_selected_playoffs_v1(p_tournament_id uuid,p_mode text)
returns jsonb language plpgsql security definer set search_path='public','private' as $$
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
  if n not in (4,5,6) or n<>(select count(*) from public.teams where tournament_id=t.id) or n*(n-1)/2<>(select count(*) from public.matches where tournament_id=t.id and competition_type='championship_qualification' and status='finished') or exists(select 1 from public.matches where tournament_id=t.id and competition_type='championship_qualification' and status<>'finished') then raise exception 'Qualifications incomplètes'; end if;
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
end; $$;
revoke all on function public.conquest_start_selected_playoffs_v1(uuid,text) from public,anon;
grant execute on function public.conquest_start_selected_playoffs_v1(uuid,text) to authenticated;
notify pgrst,'reload schema';
