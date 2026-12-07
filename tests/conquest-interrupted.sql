begin;
do $test$
declare
  operator_id uuid:=gen_random_uuid();
  ws uuid; tour uuid; complex uuid; pitches uuid[]; squad uuid; gid uuid; pid uuid;
  result jsonb;
begin
  insert into auth.users(id) values(operator_id);
  perform set_config('request.jwt.claim.sub',operator_id::text,true);
  insert into public.workspaces(name,owner_user_id,public_token)
    values('Test interruption',operator_id, gen_random_uuid()) returning id into ws;
  insert into public.workspace_members(workspace_id,user_id,role,active) values(ws,operator_id,'admin',true) on conflict do nothing;
  insert into public.sports_complexes(name) values('Test Conquête '||gen_random_uuid()) returning id into complex;
  insert into public.sports_pitches(complex_id,name) select complex,'Terrain '||n from generate_series(1,3) n;
  select array_agg(id order by name) into pitches from public.sports_pitches where complex_id=complex;
  insert into public.tournaments(workspace_id,name,format,tournament_date,registration_deadline,short_code,reserved_pitch_ids)
    values(ws,'Essai','conquest',current_date+1,now(),substr(gen_random_uuid()::text,1,6),pitches) returning id into tour;
  insert into public.teams(tournament_id,name) select tour,'Équipe '||n from generate_series(1,7) n;
  perform public.conquest_create_qualification_v2(tour,false);
  begin
    perform public.finish_interrupted_conquest(tour);
    raise exception 'Empty tournament accepted';
  exception when raise_exception then
    if sqlerrm not like 'Cette clôture%' then raise; end if;
  end;
  select home_team_id into squad from public.matches where tournament_id=tour order by match_order limit 1;
  select id into gid from public.global_player_profiles where user_id=operator_id;
  insert into public.players(workspace_id,name,global_player_id) values(ws,'Test',gid) returning id into pid;
  insert into public.team_players(team_id,player_id) values(squad,pid);
  insert into public.match_player_assignments(match_id,player_id,team_id)
    select id,pid,squad from public.matches where tournament_id=tour and squad in (home_team_id,away_team_id) on conflict do nothing;
  update public.matches set status='finished',home_score=case when home_team_id=squad then 2 else 0 end,
    away_score=case when away_team_id=squad then 2 else 0 end where tournament_id=tour and match_order<=15;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  begin
    perform public.finish_interrupted_conquest(tour);
    raise exception 'Non-admin accepted';
  exception when raise_exception then
    if sqlerrm not like 'Accès administrateur%' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',operator_id::text,true);
  result:=public.finish_interrupted_conquest(tour);
  if result->>'played_match_count'<>'15' or result->>'scheduled_match_count'<>'21' or
    not exists (select from public.tournaments where id=tour and status='finished' and not registration_open
      and rotation_state->>'completion_reason'='interrupted_no_winner' and rotation_state->>'champion_team_id' is null) or
    not exists (select from public.tournament_format_workflows where tournament_id=tour and phase='finished' and state->>'champion_team_id' is null) or
    not exists (select from public.tournament_payment_reports where tournament_id=tour) or
    not exists (select from public.tournament_rating_sessions where tournament_id=tour and status='open') or
    (select count(*) from public.matches where tournament_id=tour and status='scheduled')<>6 then
    raise exception 'Invalid completion %',result;
  end if;
  result:=private.player_card_stats_v1(gid);
  if (result->>'tournament_wins')::int is distinct from 0 or
    (result->>'matches')::int is distinct from (select count(*) from public.matches where tournament_id=tour and status='finished' and squad in (home_team_id,away_team_id))
    then raise exception 'Incorrect appearances/titles %',result; end if;
  result:=public.get_my_global_player_dashboard();
  if result#>>'{stats,trophies}' is distinct from '0' then raise exception 'Incorrect trophies %',result->'stats'; end if;
  perform public.get_my_player_season_stats_v1();
  perform public.get_my_player_group_stats_v1();
  perform public.get_public_player_card_v1((select public_player_id from public.global_player_profiles where id=gid));
  perform public.search_public_global_players(ws,'Test',3);
  if (public.finish_interrupted_conquest(tour)->>'already_finished') is distinct from 'true' then raise exception 'Not idempotent'; end if;
end $test$;
rollback;
