-- One historical identity correction. Preserve the rating recorded with the original lineup.
create function pg_temp.keep_ducos_snapshot() returns trigger language plpgsql as $$
begin
  new.rating_at_join:=old.rating_at_join;
  return new;
end $$;
create trigger zz_keep_ducos_snapshot before update of player_id on public.team_players
for each row when (old.player_id='e7ca3ea6-3254-4b72-9dda-56a8dbb1db68' and new.player_id='88c9e867-716d-4584-91ff-dd25d3416eb5' and old.team_id=new.team_id)
execute function pg_temp.keep_ducos_snapshot();

do $$
declare
  src constant uuid:='e7ca3ea6-3254-4b72-9dda-56a8dbb1db68'; dst constant uuid:='88c9e867-716d-4584-91ff-dd25d3416eb5';
  host constant uuid:='529546f7-575c-4f3d-8f43-c78bad78cad2'; space constant uuid:='3a7b90b2-46a1-4125-9e6b-f580455b5cdb';
  tour constant uuid:='ab7545d4-828e-4361-b418-d9747cd6ecb2'; first_tour constant uuid:='9d38369a-499d-4757-bc6a-911186448271';
  s1 constant uuid:='90968c8a-4d66-40d3-9b42-386ce96b54e0';
  team uuid; saved numeric; mids uuid[]; gids uuid[]; scores jsonb; fk record; remaining boolean;
begin
  perform 1 from public.players where id in(src,dst) order by id for update;
  if not exists(select from public.players where id=src) then
    if exists(select from public.players where id=dst and workspace_id=space and active)
       and (select count(*) from public.match_player_assignments a join public.matches m on a.match_id=m.id where a.player_id=dst and m.tournament_id=tour)=4 then return; end if;
    raise exception 'Missing historical identity';
  end if;
  if not exists(select from public.players where id=src and workspace_id=space and not active and global_player_id is null)
    or not exists(select from public.players where id=dst and workspace_id=space and active and name='Éric' and (guest_of_player_id is null or guest_of_player_id=host))
    or not exists(select from public.players where id=host and workspace_id=space and name='Jeffrey') then raise exception 'Unexpected player identities'; end if;
  select t.id,tp.rating_at_join into strict team,saved from public.teams t join public.team_players tp on tp.team_id=t.id where tp.player_id=src and t.tournament_id=tour and lower(t.name)='ducos fc';
  select array_agg(a.match_id order by a.match_id) into mids from public.match_player_assignments a join public.matches m on m.id=a.match_id where a.player_id=src and a.team_id=team and m.tournament_id=tour;
  select array_agg(id order by id) into gids from public.goals where scorer_player_id=src and team_id=team and match_id=any(mids);
  select jsonb_object_agg(id,jsonb_build_array(home_score,away_score,status)) into scores from public.matches where id=any(mids);
  if coalesce(cardinality(mids),0)<>4 or coalesce(cardinality(gids),0)<>2 or not exists(select from public.swe_wrapped_preview where player_id=dst and season_id=s1 and jsonb_array_length(payload->'history')=4) then raise exception 'Unexpected Ducos match or archive count'; end if;
  if not exists(select from public.tournament_players where player_id=src and tournament_id=tour and registered_by_player_id=host and present and registration_status='confirmed')
  or not exists(select from public.tournament_players where player_id=dst and tournament_id=tour and registered_by_player_id=host and not present and registration_status='cancelled' and manual_paid_at is null and coalesce(third_half_pledge_cents,0)=0) then raise exception 'Unexpected registration overlap'; end if;
  -- Keep the actual confirmed entry and the earlier substitute registration with no match.
  delete from public.tournament_players where player_id=dst and tournament_id=tour;
  update public.tournament_players set player_id=dst where player_id=src and tournament_id in(tour,first_tour);
  update public.team_players set player_id=dst where player_id=src and team_id=team;
  -- The interactive scorer requires a signed-in user. Perform this owner-run data
  -- migration under an exclusive lock; other sessions always see the normal trigger.
  lock table public.match_player_assignments in access exclusive mode;
  if not exists(select from pg_trigger where tgrelid='public.match_player_assignments'::regclass and tgname='trg_guard_match_assignment_player_available' and tgenabled='O')
     or exists(select from public.matches where id=any(mids) and status<>'finished') then raise exception 'Unexpected assignment state'; end if;
  alter table public.match_player_assignments disable trigger trg_guard_match_assignment_player_available;
  update public.match_player_assignments set player_id=dst where player_id=src and match_id=any(mids);
  alter table public.match_player_assignments enable trigger trg_guard_match_assignment_player_available;
  update public.goals set scorer_player_id=dst where scorer_player_id=src and id=any(gids);
  update public.players set guest_of_player_id=host where id=dst and guest_of_player_id is null;
  if (select count(*) from public.match_player_assignments where player_id=dst and team_id=team and match_id=any(mids))<>4
    or (select count(*) from public.goals where scorer_player_id=dst and id=any(gids))<>2
    or (select rating_at_join from public.team_players where player_id=dst and team_id=team) is distinct from saved
    or (select jsonb_object_agg(id,jsonb_build_array(home_score,away_score,status)) from public.matches where id=any(mids)) is distinct from scores
    then raise exception 'Ducos transfer did not preserve the original match sheets'; end if;
  -- The duplicate archive had no match history; the retained archive already held the four games.
  delete from public.swe_wrapped_preview where player_id=src and workspace_id=space and season_id=s1 and
    payload->>'matches'='0' and jsonb_array_length(payload->'history')=0 and jsonb_array_length(payload->'tournament_history')=0;
  if exists(select from public.swe_wrapped_preview where player_id=src) then raise exception 'Unreconciled Wrapped archive'; end if;
  for fk in select c.conrelid::regclass tbl,a.attname col from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey)
    where c.contype='f' and c.confrelid='public.players'::regclass loop
    execute format('select exists(select from %s where %I=$1)',fk.tbl,fk.col) into remaining using src;
    if remaining then raise exception 'Untransferred source reference in %.%',fk.tbl,fk.col; end if;
  end loop;
  delete from public.players where id=src;
end $$;
drop trigger zz_keep_ducos_snapshot on public.team_players;
drop function pg_temp.keep_ducos_snapshot();
