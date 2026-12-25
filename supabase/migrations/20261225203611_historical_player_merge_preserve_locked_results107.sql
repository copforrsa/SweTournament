-- Restricted to an authorized administrator and a verified identity alias.
-- The private alias table has no write grants to authenticated clients.
CREATE OR REPLACE FUNCTION private.is_historical_identity_merge107(w uuid, src uuid, dst uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT auth.uid() IS NOT NULL AND src IS NOT NULL AND dst IS NOT NULL AND src<>dst
 AND (private.is_platform_super_admin() OR private.is_workspace_admin(w))
 AND EXISTS (SELECT 1 FROM private.player_identity_aliases a
   JOIN public.players s ON s.id=a.source_player_id AND s.workspace_id=w AND NOT s.active
   JOIN public.players d ON d.id=a.canonical_player_id AND d.workspace_id=w
   WHERE a.workspace_id=w AND a.source_player_id=src AND a.canonical_player_id=dst)
$$;
REVOKE ALL ON FUNCTION private.is_historical_identity_merge107(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.fast_conquest_team_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare tid uuid; t public.tournaments%rowtype; begin
 -- Identity merges only: never unlock a team or change any other roster field.
 if tg_table_name='team_players' and tg_op='UPDATE' then
   if new.team_id=old.team_id and (to_jsonb(new)-array['player_id','rating_at_join'])=(to_jsonb(old)-array['player_id','rating_at_join'])
     and exists(select from public.teams tm join public.tournaments tr on tr.id=tm.tournament_id
       where tm.id=old.team_id and tr.status='finished'
       and private.is_historical_identity_merge107(tr.workspace_id,old.player_id,new.player_id)) then
     new.rating_at_join:=old.rating_at_join; return new;
   end if;
 elsif tg_table_name='team_players' and tg_op='DELETE' then
   if exists(select from public.teams tm join public.tournaments tr on tr.id=tm.tournament_id
     join public.team_players d on d.team_id=old.team_id
     where tm.id=old.team_id and tr.status='finished' and d.rating_at_join is not distinct from old.rating_at_join
       and private.is_historical_identity_merge107(tr.workspace_id,old.player_id,d.player_id)) then return old; end if;
 end if;
 if tg_op='UPDATE' and tg_table_name='team_players' then
  if old.team_id=new.team_id and exists(select 1 from public.teams tm where tm.id=new.team_id and private.swe_roster_correction_context98(tm.tournament_id)) then return new; end if;
  if exists(select 1 from public.teams x join public.tournaments y on y.id=x.tournament_id join private.fast_conquest_sessions s on s.tournament_id=y.id where x.id=old.team_id and y.format='fast_conquest' and (s.locked or s.state is not null or s.vote_open)) then raise exception 'Équipe source verrouillée'; end if;
 end if;
 if tg_table_name='teams' then tid:=case when tg_op='DELETE' then old.tournament_id else new.tournament_id end; else select tournament_id into tid from public.teams where id=case when tg_op='DELETE' then old.team_id else new.team_id end; end if;
 select * into t from public.tournaments where id=tid;
 if t.format='fast_conquest' then
  if not private.fast_admin(t.workspace_id) then raise exception 'Composition réservée à l’organisateur'; end if;
  if exists(select 1 from private.fast_conquest_sessions where tournament_id=tid and (locked or state is not null or vote_open)) then raise exception 'Équipes verrouillées ou vote ouvert'; end if;
 end if;
 return case when tg_op='DELETE' then old else new end;
end $function$;

CREATE OR REPLACE FUNCTION private.fast_conquest_event_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.matches%rowtype; t public.tournaments%rowtype;
begin
  if tg_op='UPDATE' and new.match_id<>old.match_id and exists(
    select 1 from public.matches x join public.tournaments y on y.id=x.tournament_id
    where x.id=old.match_id and y.format='fast_conquest'
  ) then
    raise exception 'Réaffectation Fast Conquête interdite';
  end if;
  select * into m from public.matches where id=case when tg_op='DELETE' then old.match_id else new.match_id end;
  if not found then return case when tg_op='DELETE' then old else new end; end if;
  select * into t from public.tournaments where id=m.tournament_id;
  if t.format<>'fast_conquest' or current_setting('swe.fast_commit',true)='on' then
    return case when tg_op='DELETE' then old else new end;
  end if;
  if private.swe_roster_correction_context98(t.id) then return case when tg_op='DELETE' then old else new end; end if;
  -- In a finished fixture, the verified merge may replace only player identifiers.
  if t.status='finished' and m.status='finished' then
    if TG_OP='UPDATE' and TG_TABLE_NAME='match_player_assignments' then
      if (to_jsonb(new)-'player_id')=(to_jsonb(old)-'player_id')
        and private.is_historical_identity_merge107(t.workspace_id,old.player_id,new.player_id) then return new; end if;
    elsif TG_OP='DELETE' and TG_TABLE_NAME='match_player_assignments' then
      if exists(select from public.match_player_assignments d where d.match_id=old.match_id
        and (d.team_id is not distinct from old.team_id or old.team_id is null)
        and private.is_historical_identity_merge107(t.workspace_id,old.player_id,d.player_id)) then return old; end if;
    elsif TG_OP='UPDATE' and TG_TABLE_NAME='goals' then
      if (to_jsonb(new)-array['scorer_player_id','assister_player_id'])=(to_jsonb(old)-array['scorer_player_id','assister_player_id'])
        and (new.scorer_player_id is not distinct from old.scorer_player_id or private.is_historical_identity_merge107(t.workspace_id,old.scorer_player_id,new.scorer_player_id))
        and (new.assister_player_id is not distinct from old.assister_player_id or private.is_historical_identity_merge107(t.workspace_id,old.assister_player_id,new.assister_player_id))
        and (new.scorer_player_id,new.assister_player_id) is distinct from (old.scorer_player_id,old.assister_player_id) then return new; end if;
    end if;
  end if;
  -- Le Super Admin peut rectifier un but ou une passe après la clôture du tournoi.
  -- Les organisateurs et co-gestionnaires restent soumis aux règles de terrain habituelles.
  if private.is_platform_super_admin() then
    return case when tg_op='DELETE' then old else new end;
  end if;
  if not private.swe_workspace_full_access(t.workspace_id)
     or not (private.fast_admin(t.workspace_id) or private.fast_designated(t.id) and private.coorganizer_can_edit_tournament(t.id)) then
    raise exception 'Droit de saisie requis';
  end if;
  if m.pitch is null or m.status='finished' then raise exception 'Match à venir ou déjà terminé'; end if;
  if tg_op='UPDATE' and new.match_id is distinct from old.match_id then raise exception 'Réaffectation interdite'; end if;
  if tg_table_name='match_player_assignments' then
    if tg_op<>'DELETE' and exists(
      select 1 from private.fast_conquest_sub_refusals
      where tournament_id=t.id and team_id=new.team_id and player_id=new.player_id
    ) then raise exception 'Cette équipe refuse ce remplaçant'; end if;
  end if;
  return case when tg_op='DELETE' then old else new end;
end
$function$;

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

  -- Dedicated audited correction of historical rosters, independent of present-day injury status.
  if private.swe_roster_correction_context98(tid)
     and exists(select 1 from public.players where id=new.player_id and workspace_id=wid)
     and (new.team_id is null or exists(select 1 from public.matches m where m.id=new.match_id and new.team_id in (m.home_team_id,m.away_team_id))) then
    return new;
  end if;
  -- The verified merge is permitted to workspace administrators as well.
  if TG_OP='UPDATE' and (to_jsonb(new)-'player_id')=(to_jsonb(old)-'player_id')
     and exists(select from public.matches m join public.tournaments t on t.id=m.tournament_id
       where m.id=new.match_id and t.status='finished' and m.status='finished'
       and private.is_historical_identity_merge107(t.workspace_id,old.player_id,new.player_id)) then return new; end if;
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
$function$;

CREATE OR REPLACE FUNCTION private.sync_match_score()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_match uuid := coalesce(new.match_id, old.match_id);
  v_home uuid;
  v_away uuid;
  v_home_score integer;
  v_away_score integer;
begin
  -- Relabelling the same historical goal cannot change the match score, including manually corrected scores.
  if TG_OP='UPDATE' and (to_jsonb(new)-array['scorer_player_id','assister_player_id'])=(to_jsonb(old)-array['scorer_player_id','assister_player_id'])
    and (new.scorer_player_id,new.assister_player_id) is distinct from (old.scorer_player_id,old.assister_player_id)
    and exists(select from public.matches m join public.tournaments t on t.id=m.tournament_id
      where m.id=new.match_id and t.status='finished' and m.status='finished'
       and (new.scorer_player_id is not distinct from old.scorer_player_id or private.is_historical_identity_merge107(t.workspace_id,old.scorer_player_id,new.scorer_player_id))
       and (new.assister_player_id is not distinct from old.assister_player_id or private.is_historical_identity_merge107(t.workspace_id,old.assister_player_id,new.assister_player_id))) then return new; end if;
  select home_team_id, away_team_id into v_home, v_away from public.matches where id=v_match;
  if v_home is null then return coalesce(new,old); end if;
  select count(*) filter (where team_id=v_home), count(*) filter (where team_id=v_away)
  into v_home_score, v_away_score
  from public.goals where match_id=v_match;
  update public.matches set home_score=coalesce(v_home_score,0), away_score=coalesce(v_away_score,0) where id=v_match;
  return coalesce(new,old);
end;
$function$;

CREATE OR REPLACE FUNCTION public.merge_workspace_players(p_source uuid, p_target uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- Preserve the archived Fast Conquête evaluations, ratings and player comments.
  -- Uniqueness conflicts still abort the entire merge rather than silently erase a record.
  update private.fast_conquest_notes set player_id=dst where player_id=src;
  update private.fast_rating_adjustments set player_id=dst where player_id=src;
  update private.fast_conquest_sub_refusals set player_id=dst where player_id=src;
  update private.fast_conquest_votes set player_a=case when player_a=src then dst else player_a end,
    player_b=case when player_b=src then dst else player_b end where src in (player_a,player_b);
  update private.swe_group_player_phrases set player_id=dst where player_id=src;
  update private.swe_performance_phrase101 set player_id=dst where player_id=src;
  update private.swe_tournament_player_comment103 set player_id=dst where player_id=src;
  update private.swe_returns42 set player_id=dst where player_id=src;
  -- Retain the target active state and identity, without turning a returning member into a new guest.
  UPDATE public.players SET
    is_group_member=source_row.is_group_member OR target_row.is_group_member,
    joined_group_at=case when source_row.is_group_member or target_row.is_group_member then
      least(case when source_row.is_group_member then coalesce(source_row.joined_group_at,source_row.created_at) end,
            case when target_row.is_group_member then coalesce(target_row.joined_group_at,target_row.created_at) end)
      else target_row.joined_group_at end,
    was_guest=source_row.was_guest OR target_row.was_guest,
    activity_tracking_from=least(source_row.activity_tracking_from,target_row.activity_tracking_from)
    where id=dst;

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
$function$;