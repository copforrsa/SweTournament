CREATE OR REPLACE FUNCTION private.clear_cancelled_third_half()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if private.swe_roster_correction_context98(new.tournament_id) then return new; end if;
  if new.present is false or new.registration_status='cancelled' then
    new.third_half_participating:=false;
    new.third_half_contribution_mode:=null;
    new.third_half_contribution_item:=null;
    new.third_half_pledge_cents:=0;
    new.third_half_extra_items:='{}';
    new.third_half_updated_at:=now();
    if new.manual_paid_at is null then new.cooler_choice_cents:=0; end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.check_cooler75()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if private.swe_roster_correction_context98(new.tournament_id) then return new; end if;
 if new.payment_preference in ('online','onsite') and exists(select from public.tournaments t where t.id=new.tournament_id and t.cooler_required and
 (coalesce(new.cooler_choice_cents,0)<=0 or not(new.cooler_choice_cents=any(coalesce(t.revolut_extras,array[300,500,1000]))))) then
 raise exception 'La participation à la glacière est obligatoire pour chaque joueur.';
 end if;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION private.default_team_guest_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare tournament uuid;
begin
  if tg_table_name='team_players' then
    if exists(select 1 from public.teams tm where tm.id=new.team_id and private.swe_roster_correction_context98(tm.tournament_id)) then return new; end if;
  elsif private.swe_roster_correction_context98(new.tournament_id) then return new;
  end if;
  if tg_table_name='team_players' then
    select t.tournament_id into tournament from public.teams t where t.id=new.team_id and t.is_preformed;
    if tournament is not null then
      update public.tournament_players r set payment_preference='onsite'
      where r.tournament_id=tournament and r.player_id=new.player_id and r.present
        and r.payment_preference is null and r.manual_paid_at is null
        and private.preformed_guest_needs_onsite(tournament,new.player_id);
    end if;
  elsif new.present and new.payment_preference is null and new.manual_paid_at is null
    and private.preformed_guest_needs_onsite(new.tournament_id,new.player_id) then
    new.payment_preference:='onsite';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.swe_promote_full_waitlist_teams()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_tid uuid;
  v_team_size int;
  v_format text;
  v_present int;
  v_current_max int;
  v_new_capacity int;
begin
  if pg_trigger_depth() > 1 then
    return coalesce(new, old);
  end if;

  v_tid := coalesce(new.tournament_id, old.tournament_id);
  if v_tid is not null and private.swe_roster_correction_context98(v_tid) then return coalesce(new,old); end if;
  if v_tid is null then
    return coalesce(new, old);
  end if;

  select coalesce(team_size,5), format, coalesce(max_players,35)
    into v_team_size, v_format, v_current_max
  from public.tournaments
  where id=v_tid;

  if not found or v_format='league' or v_team_size<1 then
    return coalesce(new, old);
  end if;

  select count(*) into v_present
  from public.tournament_players
  where tournament_id=v_tid and present=true;

  if v_present > v_current_max and v_current_max < 35 then
    v_new_capacity := least(35, ceil(v_present::numeric / v_team_size)::int * v_team_size);
    update public.tournaments
       set max_players = greatest(v_current_max, v_new_capacity)
     where id=v_tid;
    perform public.rebalance_tournament_registration_statuses(v_tid);
  end if;

  return coalesce(new, old);
end;
$function$;

CREATE OR REPLACE FUNCTION public.super_admin_set_match_composition_v1(p_match_id uuid, p_home_player_ids uuid[], p_away_player_ids uuid[])
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'auth', 'pg_temp'
AS $function$
declare v_workspace uuid; v_home uuid; v_away uuid; v_id uuid; v_tournament uuid; v_finished boolean; v_old_context text;
begin
  if (select auth.uid()) is null or not private.is_platform_super_admin() then raise exception 'Accès Super Admin requis'; end if;
  select t.workspace_id,m.home_team_id,m.away_team_id,t.id,t.status='finished' into v_workspace,v_home,v_away,v_tournament,v_finished
  from public.matches m join public.tournaments t on t.id=m.tournament_id where m.id=p_match_id;
  if v_workspace is null then raise exception 'Match introuvable'; end if;
  if coalesce(p_home_player_ids,'{}') && coalesce(p_away_player_ids,'{}') then raise exception 'Un joueur ne peut pas jouer dans les deux équipes'; end if;
  foreach v_id in array coalesce(p_home_player_ids,'{}') loop
    if not exists(select 1 from public.players where id=v_id and workspace_id=v_workspace) then raise exception 'Joueur hors du groupe'; end if;
  end loop;
  foreach v_id in array coalesce(p_away_player_ids,'{}') loop
    if not exists(select 1 from public.players where id=v_id and workspace_id=v_workspace) then raise exception 'Joueur hors du groupe'; end if;
  end loop;
  v_old_context:=current_setting('swe.roster_correction98',true);
  if v_finished then perform set_config('swe.roster_correction98',v_tournament::text,true); end if;
  delete from public.match_player_assignments where match_id=p_match_id;
  insert into public.match_player_assignments(match_id,player_id,team_id,updated_by)
    select p_match_id,x,v_home,auth.uid() from unnest(coalesce(p_home_player_ids,'{}')) x;
  insert into public.match_player_assignments(match_id,player_id,team_id,updated_by)
    select p_match_id,x,v_away,auth.uid() from unnest(coalesce(p_away_player_ids,'{}')) x;
  if v_finished then perform set_config('swe.roster_correction98',coalesce(v_old_context,''),true); end if;
  return true;
end $function$;
