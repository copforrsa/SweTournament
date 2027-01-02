CREATE OR REPLACE FUNCTION public.enforce_workspace_player_cap()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare v_cap integer;
begin
  v_cap:=coalesce(private.swe_effective_player_cap(new.workspace_id),35);
  -- The six-team Crown format permits one dedicated reserve per team.
  if new.format='swe_crown' and v_cap>=35 then v_cap:=36; end if;
  if coalesce(new.max_players,0) > v_cap then
    raise exception 'Limite de joueurs autorisée pour cet espace : %',v_cap;
  end if;
  return new;
end
$function$
;

CREATE OR REPLACE FUNCTION private.recalculate_tournament_substitute_flags(p_tournament_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_confirmed integer := 0;
  v_core integer := 0;
  v_substitutes integer := 0;
  v_fixed boolean;
begin
  if private.swe_roster_correction_context98(p_tournament_id) then
    return (select count(*)::integer from public.tournament_players where tournament_id=p_tournament_id and present and is_substitute);
  end if;
  -- Halloween tournament preserves the organizer-selected starter/substitute roster.
  if p_tournament_id = '9d38369a-499d-4757-bc6a-911186448271'::uuid then
    return (select count(*)::integer from public.tournament_players where tournament_id=p_tournament_id and present and is_substitute);
  end if;
  -- Fast Conquête keeps explicitly designated shared substitutes unchanged.
  if exists(select 1 from public.tournaments where id=p_tournament_id and format='fast_conquest') then
    return (select count(*)::integer from public.tournament_players where tournament_id=p_tournament_id and present and is_substitute);
  end if;
  select (format='swe_crown' and max_players>=35) into v_fixed from public.tournaments where id=p_tournament_id;
  select count(*) into v_confirmed
  from public.tournament_players
  where tournament_id = p_tournament_id
    and present
    and coalesce(registration_status,'confirmed') <> 'waitlist';

  -- Crown with dedicated reserves never creates a seventh team.
  -- Players remain available until a full 5-player team can be formed.
  -- At 10/15/20/25/30/35 confirmed players, nobody is a substitute.
  v_core := case
    when v_confirmed < 10 then v_confirmed
    else case when v_fixed then least(30,floor(v_confirmed::numeric / 5)::integer * 5) else floor(v_confirmed::numeric / 5)::integer * 5 end
  end;

  with ordered as (
    select player_id,
           row_number() over(order by case when v_fixed and exists(select from public.team_players z join public.teams tm on tm.id=z.team_id where tm.tournament_id=p_tournament_id and tm.is_preformed and z.player_id=tr.player_id and private.is_locked_team_player_v4465(tm.id,z.player_id)) then 0 else 1 end, registered_at nulls last, player_id) as position
    from public.tournament_players tr
    where tournament_id = p_tournament_id
      and present
      and coalesce(registration_status,'confirmed') <> 'waitlist'
  )
  update public.tournament_players registration
  set is_substitute = (candidate.position > v_core)
  from ordered candidate
  where registration.tournament_id = p_tournament_id
    and registration.player_id = candidate.player_id
    and registration.is_substitute is distinct from (candidate.position > v_core);

  select count(*) into v_substitutes
  from public.tournament_players
  where tournament_id = p_tournament_id
    and present
    and coalesce(registration_status,'confirmed') <> 'waitlist'
    and is_substitute;

  return v_substitutes;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.rebalance_tournament_registration_statuses(p_tournament_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_total integer;
  v_max integer;
  v_core integer;
  v_fixed boolean;
begin
  select coalesce(max_players,35),(format='swe_crown' and max_players>=35) into v_max,v_fixed from public.tournaments where id=p_tournament_id;
  if v_max is null then return; end if;

  with ranked as (
    select tournament_id, player_id,
           row_number() over(order by registered_at asc nulls last, player_id) as rn
    from public.tournament_players
    where tournament_id=p_tournament_id and present=true
  )
  update public.tournament_players tp
  set registration_status=case when r.rn<=v_max then 'confirmed' else 'waitlist' end,
      is_substitute=false
  from ranked r
  where tp.tournament_id=r.tournament_id and tp.player_id=r.player_id;

  if v_fixed then perform private.recalculate_tournament_substitute_flags(p_tournament_id); return; end if;

  select count(*) into v_total
  from public.tournament_players
  where tournament_id=p_tournament_id and present=true and registration_status='confirmed';

  v_core := case when v_total<=10 then v_total else floor(v_total/5.0)::integer*5 end;

  with ranked as (
    select tournament_id, player_id,
           row_number() over(order by registered_at asc nulls last, player_id) as rn
    from public.tournament_players
    where tournament_id=p_tournament_id and present=true and registration_status='confirmed'
  )
  update public.tournament_players tp
  set is_substitute=(r.rn>v_core)
  from ranked r
  where tp.tournament_id=r.tournament_id and tp.player_id=r.player_id;
end;
$function$
;
