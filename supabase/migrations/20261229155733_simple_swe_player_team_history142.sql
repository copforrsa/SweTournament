-- Identify the viewer's own team using immutable draw keys, not names. Keep archived compositions available after score submission.

CREATE OR REPLACE FUNCTION private.published_simple_swe_teams_v1(p_swe_id uuid,p_token uuid DEFAULT NULL::uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 WITH approved AS (
   SELECT s.id,s.generated_teams AS teams FROM public.community_swes s
   WHERE s.id=p_swe_id AND s.status IN ('open','finished') AND s.generated_teams->>'published_at' IS NOT NULL
   AND ((auth.uid() IS NOT NULL AND s.creator_user_id=auth.uid())
     OR EXISTS (SELECT 1 FROM public.community_swe_participants p JOIN public.global_player_profiles g ON g.id=p.global_player_id WHERE p.swe_id=s.id AND p.status='confirmed' AND g.user_id=auth.uid())
     OR (p_token IS NOT NULL AND EXISTS (SELECT 1 FROM public.community_swe_guest_registrations r WHERE r.swe_id=s.id AND r.cancel_hash=sha256(convert_to(p_token::text,'UTF8')))))
 ), roster AS (
   SELECT md5(p_swe_id::text||'member:'||p.global_player_id::text) AS vote_key,
     coalesce(nullif(trim(g.display_name),''),'Joueur SWÉ') AS original_name,
     coalesce(nullif(trim(g.nickname),''),nullif(trim(g.first_name),''),'Joueur SWÉ') AS name,'member'::text AS type,
     coalesce(g.user_id=auth.uid(),false) AS is_me
   FROM public.community_swe_participants p JOIN public.global_player_profiles g ON g.id=p.global_player_id
   JOIN approved a ON a.id=p.swe_id WHERE p.status='confirmed'
   UNION ALL
   SELECT md5(p_swe_id::text||'guest:'||r.id::text),r.display_name,r.display_name,'guest'::text,
     coalesce(r.cancel_hash=sha256(convert_to(p_token::text,'UTF8')),false)
   FROM public.community_swe_guest_registrations r JOIN approved a ON a.id=r.swe_id
 ), entries AS (
   SELECT k,e.ord,
     jsonb_build_object('name',coalesce(m.name,'Joueur SWÉ'),
       'type',CASE WHEN e.player->>'type'='guest' THEN 'guest' ELSE 'member' END,
       'me',coalesce(m.is_me,false)) AS player,
     coalesce(m.is_me,false) AS is_me
   FROM approved a CROSS JOIN unnest(array['a','b','substitutes']) AS fields(k)
   CROSS JOIN LATERAL jsonb_array_elements(coalesce(a.teams->k,'[]'::jsonb)) WITH ORDINALITY AS e(player,ord)
   LEFT JOIN LATERAL (
     SELECT min(r.name) AS name, (count(*)=1 AND bool_or(r.is_me)) AS is_me FROM roster r
     WHERE r.type=e.player->>'type' AND (r.vote_key=e.player->>'vote_key' OR (e.player->>'vote_key' IS NULL AND r.original_name=e.player->>'name'))
   ) m ON true
 )
 SELECT jsonb_build_object('published_at',approved.teams->>'published_at',
     'my_team',(SELECT CASE WHEN count(*)=1 THEN min(k) END FROM entries WHERE is_me),
     'a',coalesce((SELECT jsonb_agg(player ORDER BY ord) FROM entries WHERE k='a'),'[]'::jsonb),
     'b',coalesce((SELECT jsonb_agg(player ORDER BY ord) FROM entries WHERE k='b'),'[]'::jsonb),
     'substitutes',coalesce((SELECT jsonb_agg(player ORDER BY ord) FROM entries WHERE k='substitutes'),'[]'::jsonb))
 FROM approved
$$;
REVOKE ALL ON FUNCTION private.published_simple_swe_teams_v1(uuid,uuid) FROM public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.get_my_community_swes_v2()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_gp uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select id into v_gp from public.global_player_profiles where user_id=auth.uid();
  return jsonb_build_object(
    'can_invite_available',private.swe_available_invites_entitled_v1(),
    'simple_late_count',(select count(*) from public.community_swe_withdrawals where global_player_id=v_gp and is_late),
    'created',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',s.id,'title',s.title,'visibility',s.visibility,'moderation_mode',s.moderation_mode,'key78',(select secret from private.link78 where sid=s.id),'queue78',(select count(*) from public.community_swe_participants where swe_id=s.id and status='waiting'),
        'start_at',s.start_at,'score81',s.score81,'status',case when s.status='closed' and s.start_at<=now() then 'expired' else s.status end,'max_players',s.max_players,
        'confirmed',((select count(*) from public.community_swe_participants p where p.swe_id=s.id and p.status='confirmed') + (select count(*) from public.community_swe_guest_registrations g where g.swe_id=s.id)),
        'roster',coalesce((select jsonb_agg(jsonb_build_object(
           'name',coalesce(nullif(trim(g.nickname),''),nullif(trim(g.first_name),''),'Joueur SWÉ'),
           'status',p.status,
           'late',(select count(*) from public.community_swe_withdrawals w where w.global_player_id=g.id and w.is_late)
             +(select count(*) from public.player_withdrawal_events e where e.global_player_id=g.id and e.reason='late_withdrawal')
          ) order by g.nickname) from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id where p.swe_id=s.id and p.status in ('confirmed','requested')),'[]'::jsonb),
        'generated_teams',s.generated_teams,'published_teams',private.published_simple_swe_teams_v1(s.id,null), 'guest_names',coalesce((select jsonb_agg(g.display_name order by g.created_at) from public.community_swe_guest_registrations g where g.swe_id=s.id),'[]'::jsonb),
        'invitees',coalesce((select jsonb_agg(jsonb_build_object('name',coalesce(nullif(trim(g.nickname),''),nullif(trim(g.display_name),''),nullif(trim(g.first_name),''),g.public_player_id,'Joueur SWÉ'),'status',p.status) order by p.requested_at)
        from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id
        where p.swe_id=s.id and g.user_id is distinct from s.creator_user_id and (p.status='invited' or p.invited_by_user_id=s.creator_user_id)),'[]'::jsonb),
        'invited',(select count(*) from public.community_swe_participants p where p.swe_id=s.id and p.status='invited'),
        'requests',(select count(*) from public.community_swe_participants p where p.swe_id=s.id and p.status='requested'),
        'venue_kind',s.venue_kind,
        'venue_id',case when s.venue_kind='complex' then s.complex_id else s.community_venue_id end,
        'venue_name',case when s.venue_kind='complex' then c.name else cv.name end,
        'venue_address',case when s.venue_kind='complex' then coalesce(c.address,c.city) else cv.address end,
        'terrain_label',s.terrain_label,
        'reservation_reference',s.reservation_reference,
        'onsite_entry_fee_cents',s.onsite_entry_fee_cents,
        'third_half_active',s.third_half_active
      ) order by s.start_at)
      from public.community_swes s
      left join public.sports_complexes c on c.id=s.complex_id
      left join public.community_venues cv on cv.id=s.community_venue_id
      where s.creator_user_id=auth.uid()
    ),'[]'::jsonb),
    'participations',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',s.id,'title',s.title,'start_at',s.start_at,'visibility',s.visibility,'status',p.status,'match_status',s.status,'score81',s.score81,'max_players',s.max_players,'published_teams',private.published_simple_swe_teams_v1(s.id,null),
        'venue_name',case when s.venue_kind='complex' then c.name else cv.name end,
        'terrain_label',s.terrain_label
      ) order by s.start_at)
      from public.community_swe_participants p
      join public.community_swes s on s.id=p.swe_id
      left join public.sports_complexes c on c.id=s.complex_id
      left join public.community_venues cv on cv.id=s.community_venue_id
      where p.global_player_id=v_gp
    ),'[]'::jsonb)
  );
end
$function$
;

CREATE OR REPLACE FUNCTION public.result81(sid uuid, a integer, b integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if a is null or b is null or least(a,b)<0 then raise exception 'Renseigne les deux scores';end if;
 update public.community_swes s set score81=a::text||' – '||b::text where id=sid and creator_user_id=auth.uid() and status='open' and private.full81(s) and generated_teams->>'published_at' is not null;
 if not found then raise exception 'Valide et publie les équipes avant d’enregistrer le score final';end if;
 perform public.finish_community_swe_v1(sid);
end $function$
;

CREATE OR REPLACE FUNCTION public.finish_community_swe_v1(p_swe_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  update public.community_swes
     set status='finished',finished_at=now(),updated_at=now()
   where id=p_swe_id and creator_user_id=auth.uid() and status='open' and score81 is not null and generated_teams->>'published_at' is not null and private.full81(community_swes);
  if not found then raise exception 'SWÉ introuvable, déjà terminé ou équipes non validées'; end if;
  return jsonb_build_object('status','finished');
end $function$
;

CREATE OR REPLACE FUNCTION public.invalidate_community_swe_teams_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if tg_table_name='community_swe_participants' then
   if tg_op='INSERT' and new.status<>'confirmed' then return new; end if;
   if tg_op='DELETE' and old.status<>'confirmed' then return old; end if;
   if tg_op='UPDATE' then
     if old.status<>'confirmed' and new.status<>'confirmed' then return new; end if;
     if old.status=new.status and old.swe_id=new.swe_id and old.global_player_id=new.global_player_id then return new; end if;
   end if;
 else
   if tg_op='UPDATE' and old.swe_id=new.swe_id and old.display_name=new.display_name then return new; end if;
 end if;
 if tg_op<>'INSERT' then update public.community_swes set generated_teams=null where id=old.swe_id and status <> 'finished' and generated_teams is not null; end if;
 if tg_op<>'DELETE' then update public.community_swes set generated_teams=null where id=new.swe_id and status <> 'finished' and generated_teams is not null;end if;
 return coalesce(new,old);
end $function$
;

REVOKE ALL ON FUNCTION public.invalidate_community_swe_teams_v1() FROM public,anon,authenticated;