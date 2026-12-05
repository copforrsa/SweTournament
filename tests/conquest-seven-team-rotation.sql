begin;
do $test$
declare
  operator_id uuid:=gen_random_uuid();
  ws uuid; tour uuid; complex uuid; pitches uuid[]; seed uuid[]; team_total integer;
  mode text; result jsonb; blocked boolean;
begin
  insert into auth.users(id) values(operator_id);
  perform set_config('request.jwt.claim.sub',operator_id::text,true);
  insert into public.workspaces(name,owner_user_id,public_token)
    values('Test rotation Conquête',operator_id, gen_random_uuid()) returning id into ws;
  insert into public.workspace_members(workspace_id,user_id,role,active) values(ws,operator_id,'admin',true) on conflict do nothing;
  insert into public.sports_complexes(name) values('Test Conquête '||gen_random_uuid()) returning id into complex;
  insert into public.sports_pitches(complex_id,name) select complex,'Terrain '||n from generate_series(1,3) n;
  select array_agg(id order by name) into pitches from public.sports_pitches where complex_id=complex;
  for team_total,mode in select * from (values (4,'full'),(5,'full'),(6,'full'),(7,'direct'),(7,'semi'),(7,'full')) sizes(n,m) loop
    insert into public.tournaments(workspace_id,name,format,tournament_date,registration_deadline,short_code,reserved_pitch_ids)
      values(ws,'Essai','conquest',current_date+1,now(),substr(gen_random_uuid()::text,1,6),pitches) returning id into tour;
    insert into public.teams(tournament_id,name) select tour,'Équipe '||n from generate_series(1,team_total) n;
    -- Check both dashboard entry points, including the older cached button.
    if team_total=7 and mode='full' then
      result:=public.conquest_generate_championship_v1(tour);
    else
      result:=public.conquest_create_qualification_v2(tour,false);
    end if;
    if (result->>'created_matches')::int<>team_total*(team_total-1)/2 or
        (select count(distinct (least(home_team_id,away_team_id),greatest(home_team_id,away_team_id))) from matches where tournament_id=tour)<>team_total*(team_total-1)/2 then
      raise exception 'Calendrier incomplet pour % équipes',team_total;
    end if;
    if team_total<>7 then continue; end if;
    if (select count(distinct round_label) from matches where tournament_id=tour)<>7 or exists(
      select 1 from matches where tournament_id=tour group by round_label having count(*)<>3 or count(distinct pitch)<>3
    ) or exists(
      select 1 from matches m cross join lateral (values(m.home_team_id),(m.away_team_id)) x(team)
      where m.tournament_id=tour group by team having count(*)<>6 or count(distinct round_label)<>6
    ) or exists(
      select 1 from matches m cross join lateral (values(m.home_team_id),(m.away_team_id)) x(team)
      where m.tournament_id=tour group by team,pitch having count(*)<>2
    ) then raise exception 'Rotation incorrecte'; end if;
    blocked:=false;
    begin
      perform public.conquest_create_qualification_v2(tour,false);
    exception when raise_exception then blocked:=true;
    end;
    if not blocked then raise exception 'Double génération acceptée'; end if;
    update public.matches set status='finished',home_score=1,away_score=0 where tournament_id=tour;
    seed:=public.conquest_ranked_teams_v2(tour);
    perform public.conquest_start_selected_playoffs_v1(tour,mode);
    if mode='full' then
      if (select count(*) from matches where tournament_id=tour and format_stage='playoff')<>3
        or exists(select from matches where tournament_id=tour and format_stage='playoff' and seed[1] in (home_team_id,away_team_id))
        then raise exception 'Barrages incorrects'; end if;
      update public.matches set status='finished',home_score=0,away_score=1 where tournament_id=tour and format_stage='playoff';
      if not exists(select from matches where tournament_id=tour and format_slot='semi_1' and home_team_id=seed[1] and away_team_id=seed[5])
        or not exists(select from matches where tournament_id=tour and format_slot='semi_2' and home_team_id=seed[7] and away_team_id=seed[6]) then
        raise exception 'Qualifiés incorrects pour les demi-finales';
      end if;
    end if;
    if mode<>'direct' then
      if (select count(*) from matches where tournament_id=tour and format_stage='semi_final')<>2 then raise exception 'Demi-finales absentes'; end if;
      update public.matches set status='finished',home_score=1,away_score=0 where tournament_id=tour and format_stage='semi_final';
    end if;
    update public.matches set status='finished',home_score=1,away_score=0 where tournament_id=tour and format_slot='final';
    if not exists(select from tournament_format_workflows where tournament_id=tour and phase='finished') then raise exception 'Finale non terminée'; end if;
  end loop;
end $test$;
select 'Qualifications 4 à 7, repos tournant, terrains et trois formats de finale vérifiés' as resultat;
rollback;
