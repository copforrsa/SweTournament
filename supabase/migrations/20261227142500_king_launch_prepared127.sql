-- Activate a prepared six-team circuit before the opening results are entered.
-- Prepared matches, scores, goal events and roster assignments remain unchanged.
create or replace function public.swe_king_launch_prepared127(p_tournament_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  t public.tournaments%rowtype;
  v_count int;
  v_distinct int;
  v_result jsonb;
begin
  if auth.uid() is null then raise exception 'Connexion requise' using errcode='42501'; end if;
  select * into t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'Tournoi introuvable'; end if;
  if not (private.is_workspace_operational_admin(t.workspace_id) or private.is_platform_super_admin()) then
    raise exception 'Droits organisateur requis' using errcode='42501';
  end if;
  if t.format <> 'king_of_pitch' or t.rotation_mode <> 'king_of_pitch' or t.status='finished' then
    raise exception 'Tournoi Roi du terrain non terminé requis';
  end if;
  if coalesce((t.rotation_state->>'initialized')::boolean,false) then
    return jsonb_build_object('initialized',true,'already_active',true,'round',coalesce((t.rotation_state->>'round')::int,1));
  end if;
  if coalesce(t.team_review_requested,false) and t.team_review_status is distinct from 'approved' then
    raise exception 'Valide les compositions avant de lancer les matchs';
  end if;
  if not coalesce((t.rotation_state->>'opening_prepared')::boolean,false)
     or coalesce((t.rotation_state->>'version')::int,0)<>2
     or coalesce((t.rotation_state->>'team_count')::int,0)<>6
     or coalesce((t.rotation_state->>'matches_per_round')::int,0)<>3
     or (select count(*) from public.teams where tournament_id=t.id)<>6
     or (select count(*) from public.matches where tournament_id=t.id)<>3 then
    raise exception 'Prépare les trois matchs de départ avec six équipes';
  end if;
  if t.king_pitch_id is null or t.middle_pitch_id is null or t.stream_pitch_id is null
     or (select count(distinct x) from unnest(array[t.king_pitch_id,t.middle_pitch_id,t.stream_pitch_id]) x)<>3
     or not(t.king_pitch_id=any(t.reserved_pitch_ids) and t.middle_pitch_id=any(t.reserved_pitch_ids) and t.stream_pitch_id=any(t.reserved_pitch_ids)) then
    raise exception 'Trois terrains distincts sont requis';
  end if;
  select count(*) into v_count from public.matches m
  join public.teams h on h.id=m.home_team_id and h.tournament_id=t.id
  join public.teams a on a.id=m.away_team_id and a.tournament_id=t.id
  join public.sports_pitches p on p.id=case m.match_order when 1 then t.king_pitch_id when 2 then t.middle_pitch_id when 3 then t.stream_pitch_id end
  where m.tournament_id=t.id and m.rotation_generated and not m.king_custom_match
    and m.match_order between 1 and 3
    and m.rotation_role=case m.match_order when 1 then 'king' when 2 then 'middle' when 3 then 'stream' end
    and lower(btrim(m.pitch))=lower(btrim(p.name));
  select count(distinct team_id) into v_distinct from (
    select home_team_id team_id from public.matches where tournament_id=t.id
    union all select away_team_id from public.matches where tournament_id=t.id
  ) ids;
  if v_count<>3 or v_distinct<>6 or (select count(distinct match_order) from public.matches where tournament_id=t.id)<>3 then
    raise exception 'Les trois rencontres doivent utiliser six équipes et trois terrains distincts';
  end if;
  if exists(select 1 from public.matches m where m.tournament_id=t.id and m.status='finished'
       and m.home_score=m.away_score and (m.tie_break_winner_team_id is null
       or m.tie_break_winner_team_id not in(m.home_team_id,m.away_team_id)
       or m.tie_break_method_used is distinct from case when m.match_order=1 then 'penalties_3' else t.tie_break_method end)) then
    raise exception 'Un match terminé nécessite un départage valide';
  end if;
  update public.tournaments
    set rotation_state=rotation_state||jsonb_build_object('initialized',true,'started_at',now(),'round',1),
        status=case when status='draft' then 'live' else status end
    where id=t.id;
  update public.matches set status='in_progress',started_at=coalesce(started_at,now())
    where tournament_id=t.id and match_order between 1 and 3 and status='scheduled';
  v_result:=private.swe_king_advance_v1(t.id);
  return jsonb_build_object('initialized',true,'round',coalesce((v_result->>'round')::int,1),'rotation',v_result);
end;
$$;
revoke all on function public.swe_king_launch_prepared127(uuid) from public, anon, authenticated;
grant execute on function public.swe_king_launch_prepared127(uuid) to authenticated;
