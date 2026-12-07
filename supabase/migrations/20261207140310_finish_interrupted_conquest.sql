-- Keep the original schedule and lineups for audit, without counting unused slots.
create or replace view private.stat_match_assignments_v1 with (security_invoker=true) as
select a.match_id, a.player_id, a.team_id
from public.match_player_assignments a
join public.matches m on m.id=a.match_id
join public.tournaments t on t.id=m.tournament_id
where m.status='finished' or t.rotation_state->>'completion_reason' is distinct from 'interrupted_no_winner';
revoke all on private.stat_match_assignments_v1 from public, anon, authenticated;

-- Preserve existing privileges, signatures and unrelated calculations in each RPC.
do $patch$
declare
  f regprocedure;
  src text;
  patched text;
begin
  foreach f in array array[
    'public.get_my_global_player_dashboard()'::regprocedure,
    'public.get_my_player_group_stats_v1()'::regprocedure,
    'public.get_my_player_season_stats_v1()'::regprocedure,
    'public.get_public_player_card_v1(text)'::regprocedure,
    'public.search_public_global_players(uuid,text,integer)'::regprocedure
  ] loop
    src:=pg_get_functiondef(f);
    patched:=replace(src,'public.match_player_assignments a','private.stat_match_assignments_v1 a');
    if patched=src then raise exception 'Unexpected assignments query in %',f; end if;
    if f in ('public.get_my_global_player_dashboard()'::regprocedure,'public.get_public_player_card_v1(text)'::regprocedure) then
      src:=patched;
      patched:=replace(src,$old$where t.status='finished' and$old$,
        $new$where t.status='finished' and (t.rotation_state->>'completion_reason') is distinct from 'interrupted_no_winner' and$new$);
      if patched=src then raise exception 'Unexpected title query in %',f; end if;
    end if;
    execute patched;
  end loop;
  -- Old imports used "scheduled" for completed draws. This exception must
  -- never turn an interrupted tournament's unplayed fixtures into draws.
  src:=pg_get_functiondef('private.player_card_stats_v1(uuid)'::regprocedure);
  patched:=replace(src,'t.status tournament_status,t.format,',
     $new$t.status tournament_status,t.format,t.rotation_state->>'completion_reason' completion_reason,$new$);
  patched:=replace(patched,$old$t.status='finished' AND m.status='scheduled'$old$,
    $new$t.status='finished' AND (t.rotation_state->>'completion_reason') IS DISTINCT FROM 'interrupted_no_winner' AND m.status='scheduled'$new$);
  patched:=replace(patched,$old$WHERE m.tournament_status='finished'$old$,
    $new$WHERE m.tournament_status='finished' AND m.completion_reason IS DISTINCT FROM 'interrupted_no_winner'$new$);
  if regexp_count(patched,'interrupted_no_winner')<>3 then raise exception 'Unexpected player card query'; end if;
  execute patched;
end $patch$;

create or replace function public.finish_interrupted_conquest(p_tournament_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $fn$
declare
  t public.tournaments%rowtype;
  planned int;
  played int;
  outcome jsonb;
  wf jsonb;
begin
  select * into t from public.tournaments where id=p_tournament_id for update;
  if not found or auth.uid() is null or private.is_workspace_admin(t.workspace_id) is not true then
    raise exception 'Accès administrateur requis';
  end if;
  if t.format is distinct from 'conquest' then raise exception 'Format Conquête requis'; end if;
  if t.status='finished' then
    if t.rotation_state->>'completion_reason'='interrupted_no_winner' then
      return jsonb_build_object('already_finished',true);
    end if;
    raise exception 'Ce tournoi est déjà terminé';
  end if;
  perform 1 from public.matches where tournament_id=t.id order by id for update;
  select count(*),count(*) filter(where status='finished') into planned,played
    from public.matches where tournament_id=t.id;
  if played=0 or played=planned or t.rotation_state->>'champion_team_id' is not null or
    exists(select from public.tournament_format_workflows where tournament_id=t.id and phase='finished') or
    exists(select from public.matches where tournament_id=t.id and competition_type is distinct from 'championship_qualification') then
    raise exception 'Cette clôture exige un championnat qualificatif commencé et incomplet, sans phase finale.';
  end if;
  if exists(select from public.matches m where m.tournament_id=t.id and m.status<>'finished' and
    (m.status<>'scheduled' or m.started_at is not null or m.finished_at is not null or
     coalesce(m.home_score,0)<>0 or coalesce(m.away_score,0)<>0 or
     exists(select from public.goals g where g.match_id=m.id))) then
    raise exception 'Un match commencé reste à finaliser. Vérifie les scores avant la clôture.';
  end if;
  outcome:=jsonb_build_object('completion_reason','interrupted_no_winner','played_match_count',played,
    'scheduled_match_count',planned,'completed_at',now());
  wf:=(coalesce(t.rotation_state->'format_workflow','{}'::jsonb)-'winner_team_id'-'champion_team_id'-'champion_source')
     ||jsonb_build_object('phase','finished','completion_reason','interrupted_no_winner');
  update public.tournaments set rotation_state=(coalesce(rotation_state,'{}'::jsonb)-'winner_team_id'-'champion_team_id'-'champion_source')
      ||outcome||jsonb_build_object('format_workflow',wf)
    where id=t.id;
  update public.tournament_format_workflows set phase='finished',
    state=(coalesce(state,'{}'::jsonb)-'winner_team_id'-'champion_team_id'-'champion_source')||outcome,
    version=coalesce(version,0)+1,updated_at=now() where tournament_id=t.id and format='conquest';
  -- Reuse standard payment reporting, registration closure, ratings and activity.
  perform public.finish_tournament_with_payment_report(t.id);
  return outcome;
end $fn$;
revoke all on function public.finish_interrupted_conquest(uuid) from public,anon;
grant execute on function public.finish_interrupted_conquest(uuid) to authenticated;
