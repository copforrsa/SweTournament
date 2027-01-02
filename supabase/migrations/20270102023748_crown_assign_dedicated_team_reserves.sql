ALTER TABLE public.team_players ADD COLUMN IF NOT EXISTS is_crown_reserve boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION private.assign_crown_reserves(p_tournament_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE r record; target uuid;
BEGIN
 PERFORM 1 FROM public.tournaments WHERE id=p_tournament_id AND format='swe_crown' AND max_players>=35 FOR UPDATE;
 IF NOT FOUND OR (SELECT count(*) FROM public.teams WHERE tournament_id=p_tournament_id)<>6 THEN RETURN; END IF;
 FOR r IN SELECT tr.player_id FROM public.tournament_players tr WHERE tr.tournament_id=p_tournament_id AND tr.present AND coalesce(tr.registration_status,'confirmed')<>'waitlist' AND tr.is_substitute AND NOT EXISTS(SELECT 1 FROM public.team_players tp JOIN public.teams tm ON tm.id=tp.team_id WHERE tm.tournament_id=p_tournament_id AND tp.player_id=tr.player_id) ORDER BY tr.registered_at,tr.player_id LOOP
  SELECT tm.id INTO target FROM public.teams tm JOIN public.team_players tp ON tp.team_id=tm.id WHERE tm.tournament_id=p_tournament_id GROUP BY tm.id,tm.created_at HAVING count(*)=5 AND NOT bool_or(tp.is_crown_reserve) ORDER BY tm.created_at,tm.id LIMIT 1;
  IF target IS NULL THEN RAISE EXCEPTION 'Il manque une équipe disponible pour un remplaçant attitré'; END IF;
  INSERT INTO public.team_players(team_id,player_id,is_crown_reserve) VALUES(target,r.player_id,true);
 END LOOP;
END
$function$;
REVOKE ALL ON FUNCTION private.assign_crown_reserves(uuid) FROM PUBLIC, anon, authenticated;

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
           row_number() over(order by case when v_fixed and exists(select from public.team_players z join public.teams tm on tm.id=z.team_id where tm.tournament_id=p_tournament_id and tm.is_preformed and not z.is_crown_reserve and z.player_id=tr.player_id and private.is_locked_team_player_v4465(tm.id,z.player_id)) then 0 else 1 end, registered_at nulls last, player_id) as position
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
CREATE OR REPLACE FUNCTION public.generate_swe_tournament_teams(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare
  t public.tournaments%rowtype; v_can boolean; v_count integer; v_team_count integer; v_preformed_count integer; v_core_limit integer; v_pitch_count integer; v_sub_count integer; v_per integer;
  v_team_ids uuid[]:='{}'::uuid[]; v_names text[]:=array['Noirs','Bleus','Blancs','Rouges','Verts','Jaunes','Oranges','Violets']; v_colors text[]:=array['#111827','#2563eb','#f8fafc','#dc2626','#16a34a','#eab308','#f97316','#7c3aed'];
  v_team_id uuid; v_rec record; v_i integer:=0; v_idx integer; v_pitch_ids uuid[]; v_name text; v_roster_count integer; v_scores jsonb; v_fixed boolean;
begin
  select * into t from public.tournaments where id=p_tournament_id and status<>'finished' for update;
  if not found then raise exception 'Tournoi indisponible'; end if;
  if t.draw_room_first_enabled and current_setting('swe.draw_room_tournament',true) is distinct from t.id::text then raise exception 'Ouvre le salon pour lancer le tirage'; end if;
  if t.format='league' then raise exception 'Cette génération automatique est réservée aux tournois'; end if;
  v_can:=private.is_workspace_admin(t.workspace_id) or private.coorganizer_has_permission(t.workspace_id,'generate_teams');
  if not v_can then raise exception 'Autorisation refusée pour générer les équipes'; end if;
  v_per:=greatest(2,least(11,coalesce(t.team_size,5)));
  select count(*) into v_count from public.tournament_players where tournament_id=t.id and present=true and coalesce(registration_status,'confirmed')<>'waitlist';
  if v_count<(v_per*2) then raise exception 'Il faut au moins % joueurs confirmés pour créer 2 équipes de %',v_per*2,v_per; end if;
  if v_count>coalesce(t.max_players,100) then raise exception 'Le nombre de joueurs dépasse la capacité du tournoi'; end if;
  v_fixed:=t.format='swe_crown' and t.max_players>=35 and v_per=5;
  v_team_count:=case when v_fixed then least(6,floor(v_count::numeric/v_per)::integer) else floor(v_count::numeric/v_per)::integer end;
  v_core_limit:=v_team_count*v_per;
  v_sub_count:=greatest(0,v_count-v_core_limit);
  if v_team_count<=3 then v_pitch_count:=1; elsif v_team_count<=5 then v_pitch_count:=2; else v_pitch_count:=3; end if;
  delete from public.matches where tournament_id=t.id;
  update public.team_player_invitations set status='expired',responded_at=now() where tournament_id=t.id and status='pending';
  for v_rec in select id,created_by_player_id from public.teams where tournament_id=t.id and is_preformed=true order by created_at,id loop
    if v_fixed then delete from public.team_players where team_id=v_rec.id and is_crown_reserve; end if;
    select count(*) into v_roster_count from public.team_players where team_id=v_rec.id;
    if v_roster_count>v_per then raise exception 'Une équipe préinscrite contient plus de % joueurs',v_per; end if;
      delete from public.team_players tp using public.players p
      where tp.team_id=v_rec.id and p.id=tp.player_id
        and tp.player_id<>coalesce(v_rec.created_by_player_id,'00000000-0000-0000-0000-000000000000'::uuid)
        and not exists(select 1 from public.team_player_invitations i where i.tournament_id=t.id and i.team_id=v_rec.id and i.player_id=tp.player_id and i.status='accepted')
        and not exists(select 1 from public.players creator where creator.id=v_rec.created_by_player_id and p.guest_of_player_id=creator.id);
  end loop;
  delete from public.teams where tournament_id=t.id and coalesce(is_preformed,false)=false;
  select count(*) into v_preformed_count from public.teams where tournament_id=t.id and is_preformed=true;
  if v_preformed_count>v_team_count then raise exception 'Il faut au moins % joueurs pour conserver et compléter les % équipes déjà inscrites',v_preformed_count*v_per,v_preformed_count; end if;
  if v_fixed then perform private.recalculate_tournament_substitute_flags(t.id);
  else update public.tournament_players set is_substitute=false where tournament_id=t.id and t.id <> '9d38369a-499d-4757-bc6a-911186448271'::uuid; end if;
  -- Complete confirmed four-player sides from the unassigned group members.
  if v_per=5 then
    for v_rec in select tm.id from public.teams tm join public.team_players z on z.team_id=tm.id
      where tm.tournament_id=t.id and tm.is_preformed group by tm.id having count(*)=4 order by tm.id loop
      select tp.player_id into v_team_id from public.tournament_players tp join public.players p on p.id=tp.player_id
        where tp.tournament_id=t.id and tp.present and coalesce(tp.registration_status,'confirmed')<>'waitlist'
          and not coalesce(tp.is_substitute,false) and p.is_group_member
          and not exists(select 1 from public.team_players z join public.teams tm on tm.id=z.team_id where tm.tournament_id=t.id and z.player_id=tp.player_id)
        order by random() limit 1;
      if v_team_id is null then raise exception 'Il manque un membre du groupe inscrit en individuel pour compléter une équipe de quatre.'; end if;
      insert into public.team_players(team_id,player_id) values(v_rec.id,v_team_id);
    end loop;
  end if;
  if not v_fixed and v_sub_count>0 and t.id <> '9d38369a-499d-4757-bc6a-911186448271'::uuid then
    update public.tournament_players tp set is_substitute=true
    where tp.tournament_id=t.id and tp.player_id in (
      select x.player_id from public.tournament_players x
      where x.tournament_id=t.id and x.present=true and coalesce(x.registration_status,'confirmed')<>'waitlist'
        and not exists(select 1 from public.team_players z join public.teams tm on tm.id=z.team_id where tm.tournament_id=t.id and z.player_id=x.player_id)
      order by x.registered_at desc nulls last,x.player_id limit v_sub_count
    );
  end if;
  v_i:=0;
  while v_i<(v_team_count-v_preformed_count) loop
    v_idx:=1;
    loop
      v_name:=coalesce(v_names[v_idx],'Équipe '||(v_i+1));
      exit when not exists(select 1 from public.teams where tournament_id=t.id and lower(name)=lower(v_name));
      v_idx:=v_idx+1;
      if v_idx>array_length(v_names,1) then v_name:='Équipe auto '||(v_i+1); exit; end if;
    end loop;
    insert into public.teams(tournament_id,name,color,is_preformed) values(t.id,v_name,v_colors[(v_i % array_length(v_colors,1))+1],false) returning id into v_team_id;
    v_team_ids:=array_append(v_team_ids,v_team_id); v_i:=v_i+1;
  end loop;
  for v_rec in
    select tp.player_id,case when p.is_group_member=false then private.guest_draw_skill(t.id,p.id) else public.get_effective_player_rating(tp.player_id) end skill_level,random() rnd
    from public.tournament_players tp join public.players p on p.id=tp.player_id
    where tp.tournament_id=t.id and tp.present=true and coalesce(tp.registration_status,'confirmed')<>'waitlist' and coalesce(tp.is_substitute,false)=false
      and not exists(select 1 from public.team_players z join public.teams tm on tm.id=z.team_id where tm.tournament_id=t.id and z.player_id=tp.player_id)
    order by skill_level desc,rnd
  loop
    select tm.id into v_team_id from public.teams tm where tm.tournament_id=t.id and (select count(*) from public.team_players z where z.team_id=tm.id)<v_per
    order by (select coalesce(sum(case when p2.is_group_member=false then private.guest_draw_skill(t.id,p2.id) else coalesce(z2.rating_at_join,public.get_effective_player_rating(p2.id)) end),0) from public.team_players z2 join public.players p2 on p2.id=z2.player_id where z2.team_id=tm.id) asc,
      (select count(*) from public.team_players z3 where z3.team_id=tm.id) asc,random() limit 1;
    if v_team_id is null then exit; end if;
    insert into public.team_players(team_id,player_id) values(v_team_id,v_rec.player_id); v_team_id:=null;
  end loop;
  perform private.diversify_draw_v4466(t.id);
  if v_fixed and v_team_count=6 then perform private.assign_crown_reserves(t.id); end if;
  if t.complex_id is not null then
    select coalesce(array_agg(id order by sort_order,name),'{}'::uuid[]) into v_pitch_ids from (select id,sort_order,name from public.sports_pitches where complex_id=t.complex_id and active=true order by sort_order,name limit v_pitch_count)s;
  else v_pitch_ids:=coalesce(t.reserved_pitch_ids,'{}'::uuid[]); end if;
  update public.tournaments set generated_team_count=v_team_count,recommended_pitch_count=v_pitch_count,reserved_pitch_ids=case when coalesce(array_length(v_pitch_ids,1),0)>0 then v_pitch_ids else reserved_pitch_ids end,match_duration_minutes=10,odd_team_rotation_rule=(v_team_count%2=1) where id=t.id;
  select coalesce(jsonb_agg(jsonb_build_object('team_id',q.id,'team_name',q.name,'player_count',q.player_count,'score',q.score,'mention',q.mention) order by q.created_at),'[]'::jsonb) into v_scores
  from (select tm.id,tm.name,tm.created_at,count(tp.player_id)::integer player_count,round(coalesce(avg(case when p.is_group_member=false then coalesce((select r.rating_10/2 from public.guest_provisional_ratings r where r.tournament_id=p_tournament_id and r.guest_player_id=p.id),2.5) else coalesce(tp.rating_at_join,public.get_effective_player_rating(p.id)) end),0),2) score,
    case when avg(case when p.is_group_member=false then coalesce((select r.rating_10/2 from public.guest_provisional_ratings r where r.tournament_id=p_tournament_id and r.guest_player_id=p.id),2.5) else coalesce(tp.rating_at_join,public.get_effective_player_rating(p.id)) end)>=4.25 then 'Excellent' when avg(case when p.is_group_member=false then coalesce((select r.rating_10/2 from public.guest_provisional_ratings r where r.tournament_id=p_tournament_id and r.guest_player_id=p.id),2.5) else coalesce(tp.rating_at_join,public.get_effective_player_rating(p.id)) end)>=3.50 then 'Très solide' when avg(case when p.is_group_member=false then coalesce((select r.rating_10/2 from public.guest_provisional_ratings r where r.tournament_id=p_tournament_id and r.guest_player_id=p.id),2.5) else coalesce(tp.rating_at_join,public.get_effective_player_rating(p.id)) end)>=2.75 then 'Solide' when avg(case when p.is_group_member=false then coalesce((select r.rating_10/2 from public.guest_provisional_ratings r where r.tournament_id=p_tournament_id and r.guest_player_id=p.id),2.5) else coalesce(tp.rating_at_join,public.get_effective_player_rating(p.id)) end)>=2.00 then 'Équilibrée' else 'À renforcer' end mention
    from public.teams tm left join public.team_players tp on tp.team_id=tm.id left join public.players p on p.id=tp.player_id where tm.tournament_id=t.id group by tm.id,tm.name,tm.created_at)q;
  return jsonb_build_object('team_count',v_team_count,'player_count',v_count,'team_size',v_per,'core_player_count',v_core_limit,'substitute_count',v_sub_count,'pitch_count',v_pitch_count,'preformed_team_count',v_preformed_count,'odd_team_rule',(v_team_count%2=1),'match_duration_minutes',10,'team_scores',v_scores);
end $function$;

CREATE OR REPLACE FUNCTION public.manager_assign_tournament_player_to_team(p_team_id uuid, p_player_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare v_team public.teams%rowtype;v_t public.tournaments%rowtype;v_count integer;v_inviter uuid;v_team_size integer;v_reserve boolean:=false;v_fixed boolean;
begin
  select * into v_team from public.teams where id=p_team_id for update;
  if not found then raise exception 'Équipe introuvable'; end if;
  select * into v_t from public.tournaments where id=v_team.tournament_id and status<>'finished';
  if not found then raise exception 'Compétition introuvable ou terminée'; end if;
  v_team_size:=greatest(2,least(11,coalesce(v_t.team_size,5)));
  if not (private.is_workspace_operational_admin(v_t.workspace_id) or private.coorganizer_has_permission(v_t.workspace_id,'generate_teams')) then raise exception 'Autorisation refusée'; end if;
  if not exists(select 1 from public.players p join public.tournament_players tp on tp.player_id=p.id where p.id=p_player_id and p.workspace_id=v_t.workspace_id and p.active=true and tp.tournament_id=v_t.id and tp.present=true and coalesce(tp.registration_status,'confirmed')<>'waitlist') then raise exception 'Ce joueur doit être inscrit et confirmé'; end if;
  v_fixed:=v_t.format='swe_crown' and v_t.max_players>=35 and v_team_size=5;
  if v_fixed then select coalesce(is_substitute,false) into v_reserve from public.tournament_players where tournament_id=v_t.id and player_id=p_player_id; end if;
  select count(*) into v_count from public.team_players where team_id=v_team.id and player_id<>p_player_id and (not v_fixed or is_crown_reserve=v_reserve);
  if v_reserve and v_count>=1 then raise exception 'Cette équipe a déjà un remplaçant attitré'; end if;
  if not v_reserve and v_count>=v_team_size then raise exception 'Cette équipe contient déjà % joueurs',v_team_size; end if;
  delete from public.team_players tp using public.teams te where tp.team_id=te.id and te.tournament_id=v_t.id and tp.player_id=p_player_id;
  insert into public.team_players(team_id,player_id,is_crown_reserve) values(v_team.id,p_player_id,v_reserve) on conflict do nothing;
  update public.tournament_players set is_substitute=v_reserve where tournament_id=v_t.id and player_id=p_player_id;
  if not v_reserve and coalesce(v_team.is_preformed,false) and p_player_id<>coalesce(v_team.created_by_player_id,'00000000-0000-0000-0000-000000000000'::uuid) then
    v_inviter:=v_team.created_by_player_id;
    insert into public.team_player_invitations(tournament_id,team_id,player_id,invited_by_player_id,status,responded_at)
    values(v_t.id,v_team.id,p_player_id,v_inviter,'accepted',now())
    on conflict(tournament_id,player_id) do update set team_id=excluded.team_id,invited_by_player_id=excluded.invited_by_player_id,status='accepted',responded_at=now();
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.swe_crown_prepare_v1(p_tournament_id uuid, p_matches jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE t public.tournaments%rowtype; i int; h uuid;a uuid;p uuid;pn text;
 used_teams uuid[]:='{}'; used_pitches uuid[]:='{}';
 names text[]:=ARRAY['Carrefour','Mercedes','Boulogne'];
 roles text[]:=ARRAY['king','middle','stream'];
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE='42501'; END IF;
 SELECT * INTO t FROM public.tournaments WHERE id=p_tournament_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Tournoi introuvable'; END IF;
 IF NOT (private.is_workspace_operational_admin(t.workspace_id) OR private.is_platform_super_admin()) THEN
  RAISE EXCEPTION 'Droits organisateur requis' USING ERRCODE='42501'; END IF;
 IF t.format<>'swe_crown' OR t.status='finished' OR EXISTS(SELECT 1 FROM public.matches WHERE tournament_id=t.id) THEN
  RAISE EXCEPTION 'Préparation réservée à un nouveau tournoi Roi du terrain sans matchs'; END IF;
 IF coalesce(t.team_review_requested,false) AND t.team_review_status IS DISTINCT FROM 'approved' THEN
  RAISE EXCEPTION 'Valide les compositions avant de préparer les matchs'; END IF;
 IF (SELECT count(*) FROM public.teams WHERE tournament_id=t.id)<>6 OR cardinality(t.reserved_pitch_ids)<>3 THEN
  RAISE EXCEPTION 'Le Roi du terrain nécessite 6 équipes et 3 terrains réservés'; END IF;
 IF t.max_players>=35 THEN
  PERFORM private.assign_crown_reserves(t.id);
  IF EXISTS(SELECT 1 FROM public.teams tm LEFT JOIN public.team_players tp ON tp.team_id=tm.id WHERE tm.tournament_id=t.id GROUP BY tm.id HAVING count(tp.player_id) FILTER (WHERE NOT tp.is_crown_reserve)<>5 OR count(tp.player_id) FILTER (WHERE tp.is_crown_reserve)>1) THEN RAISE EXCEPTION 'Chaque équipe doit compter cinq titulaires et au maximum un remplaçant attitré'; END IF;
 END IF;
 IF jsonb_typeof(p_matches) IS DISTINCT FROM 'array' OR jsonb_array_length(p_matches)<>3 THEN
  RAISE EXCEPTION 'Prépare exactement trois matchs'; END IF;
 FOR i IN 1..3 LOOP
  h:=(p_matches->(i-1)->>'home_team_id')::uuid; a:=(p_matches->(i-1)->>'away_team_id')::uuid;
  p:=(p_matches->(i-1)->>'pitch_id')::uuid;
  IF h IS NULL OR a IS NULL OR h=a OR h=ANY(used_teams) OR a=ANY(used_teams)
    OR (SELECT count(*) FROM public.teams WHERE tournament_id=t.id AND id IN(h,a))<>2 THEN
   RAISE EXCEPTION 'Chaque équipe doit jouer une seule fois au premier tour'; END IF;
  IF p IS NULL OR p=ANY(used_pitches) OR NOT p=ANY(t.reserved_pitch_ids) THEN
   RAISE EXCEPTION 'Terrain réservé distinct requis'; END IF;
  SELECT name INTO pn FROM public.sports_pitches WHERE id=p AND active;
  IF lower(btrim(pn)) IS DISTINCT FROM lower(names[i]) THEN RAISE EXCEPTION 'Terrain % requis au match %',names[i],i; END IF;
  used_teams:=used_teams||ARRAY[h,a];used_pitches:=used_pitches||p;
 END LOOP;
 UPDATE public.tournaments SET rotation_mode='swe_crown',king_pitch_id=used_pitches[1],
 middle_pitch_id=used_pitches[2], stream_pitch_id=used_pitches[3],
 rotation_state=jsonb_build_object('version',2,'initialized',true,'opening_prepared',true,'team_count',6,
 'matches_per_round',3,'round',1,'king_holder_team_id',null,'complete',false)
 WHERE id=t.id;
 FOR i IN 1..3 LOOP
  INSERT INTO public.matches(tournament_id,home_team_id,away_team_id,match_order,pitch,status,round_label,rotation_role,rotation_generated)
  VALUES(t.id,used_teams[2*i-1],used_teams[2*i],i,names[i],'scheduled','Tour 1 · Roi du terrain',roles[i],true);
 END LOOP;
 RETURN jsonb_build_object('prepared',true,'matches',3);
END $function$;

CREATE OR REPLACE FUNCTION public.team_draw_room_publish_v1(p_tournament_id uuid, p_proposal_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare v_t public.tournaments%rowtype; v_snapshot jsonb; v_team record; v_player record; v_team_id uuid;
begin
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'Tournoi introuvable'; end if;
  if not private.is_workspace_admin(v_t.workspace_id) then raise exception 'Seul l’administrateur peut publier la composition'; end if;
  if v_t.status='finished' or v_t.team_review_status not in ('pending','redraw_requested') then raise exception 'Le salon est fermé'; end if;
  if exists(select 1 from public.matches where tournament_id=v_t.id) then raise exception 'Impossible de modifier les équipes après la création des matchs'; end if;
  select snapshot into v_snapshot from public.team_draw_room_proposals where id=p_proposal_id and tournament_id=v_t.id;
  if v_snapshot is null then raise exception 'Proposition introuvable'; end if;
  if not exists(select 1 from public.team_draw_room_proposals where id=p_proposal_id and is_current) then
    delete from public.team_players tp using public.teams tm where tm.id=tp.team_id and tm.tournament_id=v_t.id and tm.is_preformed and (tp.is_crown_reserve or not private.is_locked_team_player_v4465(tp.team_id,tp.player_id));
    delete from public.teams where tournament_id=v_t.id and coalesce(is_preformed,false)=false;
    for v_team in select * from jsonb_to_recordset(coalesce(v_snapshot->'teams','[]'::jsonb)) as x(team_id uuid,name text,color text,is_preformed boolean,players jsonb) loop
      if coalesce(v_team.is_preformed,false) then
        select id into v_team_id from public.teams where tournament_id=v_t.id and is_preformed and (id=v_team.team_id or (v_team.team_id is null and name=v_team.name)) limit 1;
        if v_team_id is null then raise exception 'Équipe préconstituée modifiée : relance le tirage'; end if;
        if exists(select 1 from public.team_players tp where tp.team_id=v_team_id and not tp.is_crown_reserve and private.is_locked_team_player_v4465(tp.team_id,tp.player_id) and not exists(select 1 from jsonb_array_elements(v_team.players) p where p->>'id'=tp.player_id::text)) then raise exception 'Les membres confirmés ont changé : relance le tirage'; end if;
        delete from public.team_players where team_id=v_team_id and (is_crown_reserve or not private.is_locked_team_player_v4465(team_id,player_id));
      else
      insert into public.teams(tournament_id,name,color,is_preformed) values(v_t.id,coalesce(v_team.name,'Équipe'),v_team.color,false) returning id into v_team_id;
      end if;
      for v_player in select * from jsonb_to_recordset(coalesce(v_team.players,'[]'::jsonb)) as y(id uuid,name text) loop
        if exists(select 1 from public.tournament_players tp where tp.tournament_id=v_t.id and tp.player_id=v_player.id and tp.present and coalesce(tp.registration_status,'confirmed')<>'waitlist') then
          insert into public.team_players(team_id,player_id,is_crown_reserve) values(v_team_id,v_player.id,coalesce(v_t.format='swe_crown' and v_t.max_players>=35 and (coalesce(v_snapshot->'substitute_player_ids','[]'::jsonb) ? v_player.id::text),false)) on conflict do nothing;
        end if;
      end loop;
    end loop;
    update public.tournament_players set is_substitute=false where tournament_id=v_t.id;
    update public.tournament_players set is_substitute=true where tournament_id=v_t.id and player_id in (
      select value::uuid from jsonb_array_elements_text(coalesce(v_snapshot->'substitute_player_ids','[]'::jsonb)) value
    );
  end if;
  if v_t.format='swe_crown' and v_t.max_players>=35 then perform private.assign_crown_reserves(v_t.id); end if;
  update public.team_draw_room_proposals set is_current=false where tournament_id=v_t.id and is_current;
  update public.team_draw_room_proposals set is_current=true,published_at=now() where tournament_id=v_t.id and id=p_proposal_id;
  update public.tournaments set team_review_status='approved',team_review_deadline=null,teams_published_at=now() where id=v_t.id;
  return jsonb_build_object('published',true,'proposal_id',p_proposal_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.sync_tournament_substitutes(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  t public.tournaments%rowtype;
  v_capacity integer:=0;
  v_assigned integer:=0;
  v_free integer:=0;
  v_substitutes integer:=0;
begin
  select * into t from public.tournaments where id=p_tournament_id and status<>'finished' for update;
  if not found then raise exception 'Tournoi indisponible'; end if;
  if (select auth.uid()) is null or not (private.is_workspace_admin(t.workspace_id) or private.coorganizer_has_permission(t.workspace_id,'generate_teams')) then
    raise exception 'Autorisation refusée pour gérer les compositions';
  end if;

  v_substitutes:=private.recalculate_tournament_substitute_flags(t.id);
  if t.format='swe_crown' and t.max_players>=35 then perform private.assign_crown_reserves(t.id); end if;
  select count(*)*(case when t.format='swe_crown' and t.max_players>=35 then 6 else greatest(2,least(11,coalesce(t.team_size,5))) end) into v_capacity
  from public.teams tm where tm.tournament_id=t.id;
  select count(distinct tp.player_id) into v_assigned
  from public.team_players tp
  join public.teams tm on tm.id=tp.team_id
  join public.tournament_players tr on tr.tournament_id=t.id and tr.player_id=tp.player_id
  where tm.tournament_id=t.id and tr.present and coalesce(tr.registration_status,'confirmed')<>'waitlist';
  v_free:=greatest(0,v_capacity-v_assigned);

  delete from public.match_player_assignments a using public.matches m
  where a.match_id=m.id and m.tournament_id=t.id and m.status='scheduled';
  insert into public.match_player_assignments(match_id,player_id,team_id)
  select m.id,tp.player_id,tm.id
  from public.matches m
  join public.teams tm on tm.id in (m.home_team_id,m.away_team_id)
  join public.team_players tp on tp.team_id=tm.id
  where m.tournament_id=t.id and m.status='scheduled'
  on conflict(match_id,player_id) do update set team_id=excluded.team_id;

  return jsonb_build_object('capacity',v_capacity,'assigned',v_assigned,'free_slots',v_free,'substitute_count',v_substitutes);
end $function$;