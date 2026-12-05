create or replace function public.super_admin_merge_anis_u15()
returns void language plpgsql security definer set search_path = '' as $$
declare
  src uuid;
  dst uuid;
  matches_before uuid[];
  goals_before uuid[];
  fk record;
  remaining boolean;
begin
  if auth.uid() is null or not private.is_platform_super_admin() then
    raise exception 'Session super admin requise';
  end if;

  select a.source_player_id, a.canonical_player_id into strict src, dst
  from private.player_identity_aliases a
  join public.players s on s.id=a.source_player_id and s.workspace_id=a.workspace_id
  join public.players d on d.id=a.canonical_player_id and d.workspace_id=a.workspace_id
  where not s.active and s.name='Anis' and d.active and d.name='Anis U15'
  for update of a,s,d;

  select array_agg(match_id) into matches_before from public.match_player_assignments where player_id=src;
  select array_agg(id) into goals_before from public.goals where scorer_player_id=src;
  if coalesce(cardinality(matches_before),0)<>10 or coalesce(cardinality(goals_before),0)<>1 then
    raise exception 'Historique modifié. Vérifie les deux fiches avant la fusion.';
  end if;

  -- On a shared registration keep the original invitation and earliest arrival.
  -- Only collapse rows whose remaining registration and payment data agree.
  if exists (
    select 1 from public.tournament_players s join public.tournament_players d using(tournament_id)
    where s.player_id=src and d.player_id=dst and (
      (to_jsonb(s)-array['player_id','registered_at','is_substitute','registered_by_player_id','cooler_choice_cents']) is distinct from
      (to_jsonb(d)-array['player_id','registered_at','is_substitute','registered_by_player_id','cooler_choice_cents'])
      or coalesce(s.cooler_choice_cents,0)<>coalesce(d.cooler_choice_cents,0)
      or (d.registered_by_player_id is not null and s.registered_by_player_id is distinct from d.registered_by_player_id)
    )
  ) then raise exception 'Les inscriptions communes divergent.'; end if;

  update public.tournament_players d set registered_at=least(d.registered_at,s.registered_at),
    registered_by_player_id=coalesce(d.registered_by_player_id,s.registered_by_player_id),
    is_substitute=d.is_substitute and s.is_substitute,
    cooler_choice_cents=coalesce(d.cooler_choice_cents,s.cooler_choice_cents)
  from public.tournament_players s where s.player_id=src and d.player_id=dst and s.tournament_id=d.tournament_id;
  delete from public.tournament_players s using public.tournament_players d
    where s.player_id=src and d.player_id=dst and s.tournament_id=d.tournament_id;
  update public.tournament_players set player_id=dst where player_id=src;
  update public.team_players set player_id=dst where player_id=src;
  update public.team_player_invitations set player_id=dst where player_id=src;
  update public.player_withdrawal_events set player_id=dst where player_id=src;
  update public.match_player_assignments set player_id=dst where player_id=src;
  update public.goals set scorer_player_id=dst where scorer_player_id=src;

  if (select count(*) from public.match_player_assignments where player_id=dst and match_id=any(matches_before))<>10
    or (select count(*) from public.goals where scorer_player_id=dst and id=any(goals_before))<>1 then
    raise exception 'Transfert incomplet';
  end if;
  delete from private.player_identity_aliases where source_player_id=src and canonical_player_id=dst;

  -- Refuse cascades or SET NULL on unexpected remaining player references.
  for fk in select c.conrelid::regclass as tbl,a.attname as col from pg_catalog.pg_constraint c
    join pg_catalog.pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
    where c.contype='f' and c.confrelid='public.players'::regclass loop
    execute format('select exists(select from %s where %I=$1)',fk.tbl,fk.col) into remaining using src;
    if remaining then raise exception 'Référence restante dans %',fk.tbl; end if;
  end loop;
  delete from public.players where id=src;
end;
$$;
revoke all on function public.super_admin_merge_anis_u15() from public, anon;
grant execute on function public.super_admin_merge_anis_u15() to authenticated;
CREATE OR REPLACE FUNCTION private.guard_quick_match_player_available()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  wid uuid;
  tid uuid;
  v_trusted_seed boolean := false;
begin
  select t.workspace_id,t.id into wid,tid
    from public.matches m
    join public.tournaments t on t.id=m.tournament_id
    where m.id=new.match_id;

  -- Only the nested match-insert -> roster-seeding trigger may use this path.
  -- All teams and players must match the stored official generated fixture.
  if pg_trigger_depth()>=2 then
    select exists(
      select 1
      from public.matches m
      join public.tournaments t on t.id=m.tournament_id
      join public.team_players tp
        on tp.team_id=new.team_id and tp.player_id=new.player_id
      where m.id=new.match_id
        and t.format='king_of_pitch'
        and t.rotation_mode='king_of_pitch'
        and coalesce((t.rotation_state->>'initialized')::boolean,false)
        and coalesce((t.rotation_state->>'version')::int,0)=2
        and m.rotation_generated=true
        and m.rotation_role in ('king','middle','stream')
        and new.team_id in (m.home_team_id,m.away_team_id)
    ) into v_trusted_seed;
  end if;

  -- A platform administrator may reconcile an archived alias on a finished fixture.
  if tg_op='UPDATE' and private.is_platform_super_admin() and
     new.match_id=old.match_id and new.team_id is not distinct from old.team_id and
     exists(select 1 from private.player_identity_aliases a
       join public.players s on s.id=a.source_player_id and not s.active
       join public.players d on d.id=a.canonical_player_id and d.active
       join public.tournaments t on t.workspace_id=a.workspace_id and t.id=tid and t.status='finished'
       where a.source_player_id=old.player_id and a.canonical_player_id=new.player_id
         and s.workspace_id=wid and d.workspace_id=wid) then
    return new;
  end if;
  if not v_trusted_seed then
    if auth.uid() is null then raise exception 'Connexion requise'; end if;
    if not (private.is_workspace_operational_admin(wid)
            or private.coorganizer_can_edit_tournament(tid)) then
      raise exception 'Droit de saisie des scores requis';
    end if;
  end if;

  -- Injury restrictions remain enforced for both automated and manual entries.
  if new.team_id is not null and exists(
    select 1 from public.players p
    join public.player_unavailability u on u.global_player_id=p.global_player_id
    where p.id=new.player_id and u.active=true
      and u.availability_mode='injured_unavailable'
      and (u.unavailable_until is null or u.unavailable_until>=current_date)
  ) then
    raise exception 'Ce joueur est indisponible';
  end if;
  return new;
end;
$function$
