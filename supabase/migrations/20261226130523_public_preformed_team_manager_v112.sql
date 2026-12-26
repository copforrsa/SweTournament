-- Captains may remove only a teammate or invitation from their own preformed
-- team. Attendance, payment and personal guest records are not cancelled.
create or replace function public.public_remove_preformed_teammate_v112(
  p_token uuid, p_tournament_id uuid, p_code text, p_team_id uuid, p_player_id uuid
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid;
  v_tour public.tournaments%rowtype;
  v_team public.teams%rowtype;
  v_removed integer:=0;
  v_invites integer:=0;
begin
  if p_code is null or p_code !~ '^[0-9]{6}$' then
    raise exception 'Code équipe invalide';
  end if;
  v_owner:=public.public_validate_team_code(p_token,p_tournament_id,p_code);
  if v_owner is null or p_player_id is null or p_player_id=v_owner then
    raise exception 'Le capitaine ne peut pas être retiré de son équipe';
  end if;
  select * into v_tour from public.tournaments where id=p_tournament_id for update;
  if not found or v_tour.status <> 'draft' or not coalesce(v_tour.registration_open,false)
    or (v_tour.format<>'league' and v_tour.registration_deadline is not null and v_tour.registration_deadline<=now())
    or v_tour.teams_published_at is not null or coalesce(v_tour.generated_team_count,0)>0
    or coalesce(v_tour.team_review_status,'not_started') in ('pending','approved')
    or exists(select 1 from public.matches m where m.tournament_id=p_tournament_id) then
    raise exception 'Les compositions sont verrouillées : contacte l’administrateur';
  end if;
  select * into v_team from public.teams
    where id=p_team_id and tournament_id=p_tournament_id and is_preformed=true
      and created_by_player_id=v_owner for update;
  if not found then raise exception 'Tu ne peux modifier que ton équipe'; end if;

  -- Expire the invitation (rather than recording a refusal by the teammate).
  update public.team_player_invitations
    set status='expired',responded_at=now()
    where tournament_id=p_tournament_id and team_id=v_team.id
      and player_id=p_player_id and status in ('pending','accepted');
  get diagnostics v_invites=row_count;
  delete from public.team_players where team_id=v_team.id and player_id=p_player_id;
  get diagnostics v_removed=row_count;
  if v_removed=0 and v_invites=0 then
    raise exception 'Ce joueur ne fait plus partie de cette équipe';
  end if;
  return jsonb_build_object('removed',v_removed>0,'invitation_cancelled',v_invites>0);
end $$;
revoke all on function public.public_remove_preformed_teammate_v112(uuid,uuid,text,uuid,uuid) from public;
grant execute on function public.public_remove_preformed_teammate_v112(uuid,uuid,text,uuid,uuid) to anon,authenticated;

-- Personal guests remain manageable from the individual path; a teammate in
-- a player's own preformed team must be handled through the team-code flow.
create or replace function public.public_remove_own_tournament_guest(p_token uuid,p_tournament_id uuid,p_host_player_id uuid,p_guest_player_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  if not exists(select 1 from public.tournaments t join public.workspaces w on w.id=t.workspace_id
    join public.players h on h.workspace_id=t.workspace_id and h.id=p_host_player_id
    where t.id=p_tournament_id and w.public_token=p_token and w.public_enabled and h.active and h.is_group_member)
  then raise exception 'Membre ou lien invalide'; end if;
  if not exists(select 1 from public.tournament_players where tournament_id=p_tournament_id
      and player_id=p_guest_player_id and registered_by_player_id=p_host_player_id)
  then raise exception 'Tu peux retirer uniquement les invités que tu as inscrits'; end if;
  if exists(select 1 from public.teams t join public.team_players tp on tp.team_id=t.id
    where t.tournament_id=p_tournament_id and t.is_preformed=true
      and t.created_by_player_id=p_host_player_id and tp.player_id=p_guest_player_id)
  then raise exception 'Ce joueur fait partie de ton équipe : utilise ton code équipe pour modifier la composition'; end if;
  return public.public_tournament_registration(p_token,p_tournament_id,p_guest_player_id,'absent');
end $$;
