create or replace function public.merge_workspace_players(p_source uuid,p_target uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  src alias for p_source;
  dst alias for p_target;
  source_row public.players;
  target_row public.players;
  match_ids uuid[];
  goal_ids uuid[];
  assist_ids uuid[];
  wrapped_seasons uuid[];
  fk record;
  remaining boolean;
begin
  if auth.uid() is null or src is null or dst is null or src=dst then
    raise exception 'Sélectionne deux joueurs distincts depuis une session admin.';
  end if;
  -- Check permissions before taking locks. Lock both players in a stable order.
  if not exists(select 1 from public.players s join public.players d using(workspace_id)
    where s.id=src and d.id=dst and (private.is_platform_super_admin() or private.is_workspace_admin(s.workspace_id))) then
    raise exception 'Ces deux fiches doivent appartenir à un espace que tu administres.';
  end if;
  perform 1 from public.players where id in (src,dst) order by id for update;
  select * into strict source_row from public.players where id=src;
  select * into strict target_row from public.players where id=dst;
  if source_row.workspace_id is distinct from target_row.workspace_id or
    not (private.is_platform_super_admin() or private.is_workspace_admin(source_row.workspace_id)) then
    raise exception 'Espace non autorisé.';
  end if;
  if source_row.global_player_id is not null and source_row.global_player_id is distinct from target_row.global_player_id then
    raise exception 'Conserve la fiche liée au compte SWÉ. Deux identités distinctes nécessitent une vérification.';
  end if;
  if exists(select from private.player_identity_aliases where
    canonical_player_id=src or source_player_id=dst or (source_player_id=src and canonical_player_id<>dst)) then
    raise exception 'Une fiche est déjà rattachée à une autre identité.';
  end if;
  if exists(select from public.goals where (scorer_player_id,assister_player_id) in ((src,dst),(dst,src))) then
    raise exception 'Les deux joueurs figurent comme buteur et passeur sur le même but.';
  end if;
  if exists(select from public.team_players a join public.teams x on x.id=a.team_id
    join public.teams y on y.tournament_id=x.tournament_id and y.id<>x.id
    join public.team_players b on b.team_id=y.id where a.player_id=src and b.player_id=dst) then
    raise exception 'Les deux fiches appartiennent à des équipes différentes dans un même tournoi.';
  end if;
  -- The recap is a per-player, per-season archive, including statistics not
  -- recoverable by simply adding two payloads (averages, ranks and history).
  select array(select season_id from public.swe_wrapped_preview where player_id=src
               order by season_id for update) into wrapped_seasons;
  if cardinality(wrapped_seasons)>0 then
    if exists(select from public.swe_wrapped_preview where player_id=src
              and workspace_id is distinct from source_row.workspace_id) then
      raise exception 'Le bilan Wrapped du doublon appartient à un autre espace.';
    end if;
    if exists(select from public.swe_wrapped_preview where player_id=dst and season_id=any(wrapped_seasons)) then
      raise exception 'Les deux fiches ont déjà un bilan Wrapped pour la même saison. Il faut vérifier les deux historiques avant de les réunir. La fusion a été annulée.';
    end if;
    -- Reassign before the goal triggers recalculate the totals for the season.
    update public.swe_wrapped_preview
       set player_id=dst, payload=jsonb_set(payload,'{name}',to_jsonb(target_row.name))
     where player_id=src and workspace_id=source_row.workspace_id;
    -- Visibility and detailed publication consent apply to the whole profile.
    -- Merging two identities must never broaden access to an archived recap.
    update public.players
       set wrapped_preview_hidden=source_row.wrapped_preview_hidden or target_row.wrapped_preview_hidden,
           wrapped_public_consent=source_row.wrapped_public_consent and target_row.wrapped_public_consent
     where id=dst and (wrapped_preview_hidden,wrapped_public_consent) is distinct from
       (source_row.wrapped_preview_hidden or target_row.wrapped_preview_hidden,
        source_row.wrapped_public_consent and target_row.wrapped_public_consent);
  end if;
  select array(select match_id from public.match_player_assignments where player_id=src) into match_ids;
  select array(select id from public.goals where scorer_player_id=src) into goal_ids;
  select array(select id from public.goals where assister_player_id=src) into assist_ids;

  -- Existing match guards recognize historical identity corrections via this mapping.
  insert into private.player_identity_aliases(source_player_id,canonical_player_id,workspace_id)
    values(src,dst,source_row.workspace_id) on conflict(source_player_id) do nothing;
  update public.players set active=false where id=src and active;
  -- On a shared registration keep the original invitation and earliest arrival.
  -- Only collapse rows whose remaining registration and payment data agree.
  if exists (
    select 1 from public.tournament_players s join public.tournament_players d using(tournament_id)
    where s.player_id=src and d.player_id=dst and (
      (to_jsonb(s)-array['player_id','registered_at','is_substitute','registered_by_player_id','cooler_choice_cents']) is distinct from
      (to_jsonb(d)-array['player_id','registered_at','is_substitute','registered_by_player_id','cooler_choice_cents'])
      or s.manual_paid_at is not null or coalesce(s.third_half_pledge_cents,0)>0 or coalesce(s.cooler_choice_cents,0)>0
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

  -- Collapse identical sporting entries. Diverging entries fail atomically.
  delete from public.team_players s using public.team_players d
    where s.player_id=src and d.player_id=dst and s.team_id=d.team_id
      and s.rating_at_join is not distinct from d.rating_at_join;
  update public.team_players set player_id=dst where player_id=src;
  delete from public.match_player_assignments s using public.match_player_assignments d
    where s.player_id=src and d.player_id=dst and s.match_id=d.match_id
      and (s.team_id is null or s.team_id=d.team_id);
  update public.match_player_assignments set player_id=dst where player_id=src;
  update public.goals set scorer_player_id=dst where scorer_player_id=src;
  update public.goals set assister_player_id=dst where assister_player_id=src;
  update public.tournament_players set registered_by_player_id=dst where registered_by_player_id=src;
  update public.team_player_invitations set player_id=dst where player_id=src;
  update public.team_player_invitations set invited_by_player_id=dst where invited_by_player_id=src;
  update public.teams set created_by_player_id=dst where created_by_player_id=src;
  update public.players set guest_of_player_id=dst where guest_of_player_id=src and id<>dst and workspace_id=source_row.workspace_id;
  update public.league_players set player_id=dst where player_id=src;
  update public.player_withdrawal_events set player_id=dst where player_id=src;
  update public.player_historical_withdrawals_v1 set player_id=dst where player_id=src;
  update public.player_skill_rating_history set player_id=dst where player_id=src;
  update public.player_skill_ratings set player_id=dst where player_id=src;
  update public.player_post_match_observations set player_id=dst where player_id=src;
  update public.guest_provisional_ratings set guest_player_id=dst where guest_player_id=src;
  update public.guest_provisional_ratings set host_player_id=dst where host_player_id=src;
  update private.registration_guest_estimates set player_id=dst where player_id=src;
  update public.player_private_contacts set player_id=dst where player_id=src;
  update public.third_half_funds set admin_contribution_player_id=dst where admin_contribution_player_id=src;
  update public.third_half_funds set responsible_player_id=dst where responsible_player_id=src;
  update public.third_half_revolut_confirmations_v1 set player_id=dst where player_id=src;
  update private.cooler_extras set player_id=dst where player_id=src;

  if cardinality(match_ids)<>(select count(*) from public.match_player_assignments where player_id=dst and match_id=any(match_ids))
    or cardinality(goal_ids)<>(select count(*) from public.goals where scorer_player_id=dst and id=any(goal_ids))
    or cardinality(assist_ids)<>(select count(*) from public.goals where assister_player_id=dst and id=any(assist_ids)) then
    raise exception 'Transfert incomplet.';
  end if;
  if exists(select from public.swe_wrapped_preview where player_id=src)
     or cardinality(wrapped_seasons)<>(select count(*) from public.swe_wrapped_preview
       where player_id=dst and workspace_id=target_row.workspace_id and season_id=any(wrapped_seasons)
         and payload->>'name'=target_row.name) then
    raise exception 'Le transfert du bilan Wrapped est incomplet. La fusion a été annulée.';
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
  return jsonb_build_object('matches',cardinality(match_ids),'goals',cardinality(goal_ids),'assists',cardinality(assist_ids),'wrapped',cardinality(wrapped_seasons));
exception when unique_violation then
  raise exception 'Deux enregistrements incompatibles existent déjà pour ce tournoi, ce match ou cette fiche. Fusion annulée.';
end;
$$;
revoke all on function public.merge_workspace_players(uuid,uuid) from public,anon;
grant execute on function public.merge_workspace_players(uuid,uuid) to authenticated;
