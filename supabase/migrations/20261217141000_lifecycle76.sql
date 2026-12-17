alter table public.swe_organizer_notifications_v54 add column review_match_id uuid;
create unique index match_review76 on public.swe_organizer_notifications_v54(review_match_id,recipient_user_id) where review_match_id is not null;
alter table public.community_swe_participants drop constraint community_swe_participants_status_check,add constraint community_swe_participants_status_check check(status in ('invited','requested','confirmed','declined','withdrawn','rejected','expired'));
create function private.expire76() returns void language plpgsql security definer set search_path='' as $$
begin
 update public.community_swe_participants p set status='expired' from public.community_swes s where p.swe_id=s.id and p.status='invited' and (s.start_at<=now() or s.status='finished');
 update public.global_player_tournament_invites i set status='cancelled' from public.tournaments t where i.tournament_id=t.id and i.status='pending' and (coalesce(t.registration_deadline,(t.tournament_date+coalesce(t.start_time::time,time '23:59')) at time zone 'America/Martinique')<=now() or t.status='finished' or (t.format='league' and exists(select from public.matches where tournament_id=t.id and status='finished')));
end $$;
revoke all on function private.expire76() from public,anon,authenticated;
select cron.schedule('swe-expire76','* * * * *','select private.expire76()');
create function private.invite76() returns trigger language plpgsql security definer set search_path='' as $$
declare cid uuid;tid uuid;wid uuid;label text;deadline timestamptz;
begin
 if tg_op='UPDATE' and old.status=new.status then return new;end if;
 if tg_table_name='community_swe_participants' then
 if new.status<>'invited' then return new;end if;
 select id,title,start_at into cid,label,deadline from public.community_swes where id=new.swe_id and status='open';
 else
 if new.status<>'pending' then return new;end if;
 select t.id,t.workspace_id,t.name,coalesce(t.registration_deadline,(t.tournament_date+coalesce(t.start_time::time,time '23:59')) at time zone 'America/Martinique') into tid,wid,label,deadline from public.tournaments t where t.id=new.tournament_id and t.registration_open and t.status<>'finished' and coalesce(t.registration_deadline,(t.tournament_date+coalesce(t.start_time::time,time '23:59')) at time zone 'America/Martinique')>now() and not exists(select from public.matches m where m.tournament_id=t.id and m.status='finished' and t.format='league');
 end if;
 if deadline is null or deadline<=now() then raise exception 'Les invitations sont closes';end if;
 insert into public.swe_organizer_notifications_v54(recipient_user_id,community_id,tournament_id,workspace_id,event_type,title,body)
 select user_id,cid,tid,wid,'invitation76','Invitation · '||coalesce(label,'SWÉ'),'Réponds dans « Les invitations » avant le '||to_char(deadline at time zone 'America/Martinique','DD/MM à HH24:MI')||' (Martinique).' from public.global_player_profiles where id=new.global_player_id and user_id is not null;
 return new;
end $$;
create trigger invite76 after insert or update of status on public.community_swe_participants for each row execute function private.invite76();
create trigger invite76 after insert or update of status on public.global_player_tournament_invites for each row execute function private.invite76();
CREATE OR REPLACE FUNCTION public.public_community_swe_details_v2(p_swe_id uuid, p_token uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_swe record; v_count int;
begin
 select s.status,s.third_half_active,s.cooler_cents,s.cooler_url,s.creator_user_id,s.payment_url,coalesce(nullif(trim(g.nickname),''),nullif(trim(g.display_name),''),'Organisateur SWÉ') as organizer_name,s.venue_kind,s.id,s.title,s.start_at,s.max_players,s.onsite_entry_fee_cents,s.terrain_label,
        case when s.venue_kind='complex' then c.name else v.name end as venue_name,
        case when s.venue_kind='complex' then coalesce(c.address,c.city) else v.address end as venue_address,
        case when s.venue_kind='complex' then c.latitude when v.share_on_swe then v.latitude else null end as venue_latitude,
        case when s.venue_kind='complex' then c.longitude when v.share_on_swe then v.longitude else null end as venue_longitude
 into v_swe from public.community_swes s
 left join public.global_player_profiles g on g.id=s.creator_global_player_id
 left join public.sports_complexes c on c.id=s.complex_id
 left join public.community_venues v on v.id=s.community_venue_id
 where s.id=p_swe_id and (s.visibility='public' or s.creator_user_id=auth.uid() or exists(select from public.community_swe_participants p join public.global_player_profiles gp on gp.id=p.global_player_id where p.swe_id=s.id and gp.user_id=auth.uid() and p.status in ('confirmed','invited','expired'))) and s.status in ('open','finished');
 if not found then return jsonb_build_object('available',false); end if;
 if v_swe.status='finished' or v_swe.start_at<=now() then
 return jsonb_build_object('available',false,'closed',true,'title',v_swe.title,'start_at',v_swe.start_at,'finished',v_swe.status='finished','review',(select n.id from public.swe_organizer_notifications_v54 n where n.community_id=p_swe_id and n.recipient_user_id=auth.uid() and n.has_review limit 1));end if;
 select (select count(*) from public.community_swe_participants p where p.swe_id=p_swe_id and p.status='confirmed')
      + (select count(*) from public.community_swe_guest_registrations g where g.swe_id=p_swe_id) into v_count;
 return jsonb_build_object('available',true,'my_status',(select p.status from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id where p.swe_id=p_swe_id and g.user_id=auth.uid()),
   'my_guest',exists(select 1 from public.community_swe_guest_registrations where swe_id=p_swe_id and cancel_hash=sha256(convert_to(p_token::text,'UTF8'))),
   'late_if_leave',v_count>=v_swe.max_players and v_swe.start_at<=now()+interval '2 hours',
   'players',coalesce((select jsonb_agg(q.label order by q.label) from (
     select coalesce(nullif(trim(g.nickname),''),nullif(trim(g.first_name),''),'Joueur SWÉ') label from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id where p.swe_id=p_swe_id and p.status='confirmed'
     union all select display_name from public.community_swe_guest_registrations where swe_id=p_swe_id
   ) q),'[]'::jsonb),

 'owner',v_swe.creator_user_id=auth.uid(),
 'cooler',case when v_swe.third_half_active or private.swe_cooler_test_enabled(p_swe_id) then private.cooler_state(p_swe_id,p_token) || jsonb_build_object('cents',v_swe.cooler_cents,'url',v_swe.cooler_url,
 'joined',case when auth.uid() is not null then exists(select from public.community_swe_participants p join public.global_player_profiles g on p.global_player_id=g.id where g.user_id=auth.uid() and p.swe_id=p_swe_id and p.status='confirmed' and p.joins_cooler)
 else exists(select from public.community_swe_guest_registrations where swe_id=p_swe_id and cancel_hash=sha256(convert_to(p_token::text,'UTF8')) and joins_cooler) end) end,
 'organizer_name',v_swe.organizer_name,'payment_url',v_swe.payment_url,'venue_kind',v_swe.venue_kind,'id',v_swe.id,'title',v_swe.title,
   'start_at',v_swe.start_at,'max_players',v_swe.max_players,'confirmed',v_count,
   'remaining',greatest(0,v_swe.max_players-v_count),'terrain_label',v_swe.terrain_label,
   'venue_name',v_swe.venue_name,'venue_address',v_swe.venue_address,
   'venue_latitude',v_swe.venue_latitude,'venue_longitude',v_swe.venue_longitude,
   'onsite_entry_fee_cents',v_swe.onsite_entry_fee_cents);
end $function$;
CREATE OR REPLACE FUNCTION public.respond_community_swe_invite(p_swe_id uuid, p_accept boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_gp uuid; v_status text;
begin
 if auth.uid() is null then raise exception 'Connexion requise'; end if;
 select id into v_gp from public.global_player_profiles where user_id=auth.uid();
 if v_gp is null then raise exception 'Profil joueur introuvable'; end if;
 perform 1 from public.community_swes where id=p_swe_id and status='open' and start_at>now() for update;
 if not found then raise exception 'Invitation expirée';end if;
 select status into v_status from public.community_swe_participants where swe_id=p_swe_id and global_player_id=v_gp for update;
 if v_status is distinct from 'invited' then raise exception 'Invitation introuvable ou déjà traitée'; end if;
 if p_accept and (select count(*) from public.community_swe_participants where swe_id=p_swe_id and status='confirmed')+(select count(*) from public.community_swe_guest_registrations where swe_id=p_swe_id)>=(select max_players from public.community_swes where id=p_swe_id) then raise exception 'Match complet';end if;
 update public.community_swe_participants set status=case when p_accept then 'confirmed' else 'declined' end,responded_at=now() where swe_id=p_swe_id and global_player_id=v_gp;
 return jsonb_build_object('status',case when p_accept then 'confirmed' else 'declined' end);
end $function$;
CREATE OR REPLACE FUNCTION public.respond_global_player_tournament_invite(p_invite_id uuid, p_accept boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_profile uuid; v_i public.global_player_tournament_invites%rowtype; v_p uuid; v_t public.tournaments%rowtype; v_status text;
begin
  perform private.require_player_account_access_v4469();
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select id into v_profile from public.global_player_profiles where user_id=auth.uid();
  if v_profile is null then raise exception 'Profil joueur introuvable'; end if;
  select * into v_i from public.global_player_tournament_invites where id=p_invite_id and global_player_id=v_profile and status='pending' for update;
  if not found then raise exception 'Invitation introuvable ou déjà traitée'; end if;
  perform 1 from public.tournaments t where t.id=v_i.tournament_id and t.registration_open and t.status<>'finished' and coalesce(t.registration_deadline,(t.tournament_date+coalesce(t.start_time::time,time '23:59')) at time zone 'America/Martinique')>now() and not exists(select from public.matches m where m.tournament_id=t.id and m.status='finished' and t.format='league') for update;
  if not found then raise exception 'Invitation expirée';end if;
  if not coalesce(p_accept,false) then
    update public.global_player_tournament_invites set status='declined',responded_at=now() where id=v_i.id;
    return jsonb_build_object('status','declined');
  end if;
  select * into v_t from public.tournaments where id=v_i.tournament_id and workspace_id=v_i.workspace_id and status<>'finished';
  if not found then raise exception 'Ce Swé n’est plus disponible'; end if;
  select id into v_p from public.players where workspace_id=v_i.workspace_id and global_player_id=v_profile limit 1;
  if v_p is null then
    insert into public.players(workspace_id,name,active,is_group_member,global_player_id)
    select v_i.workspace_id,g.display_name,true,false,g.id from public.global_player_profiles g where g.id=v_profile
    returning id into v_p;
  end if;
  insert into public.tournament_players(tournament_id,player_id,present,registration_status,is_substitute,registered_at,deregistered_at)
  values(v_i.tournament_id,v_p,true,'confirmed',false,now(),null)
  on conflict(tournament_id,player_id) do update set present=true,registration_status='confirmed',is_substitute=false,registered_at=now(),deregistered_at=null;
  perform public.rebalance_tournament_registration_statuses(v_i.tournament_id);
  select registration_status into v_status from public.tournament_players where tournament_id=v_i.tournament_id and player_id=v_p;
  update public.global_player_tournament_invites set status='accepted',responded_at=now() where id=v_i.id;
  return jsonb_build_object('status',v_status,'player_id',v_p,'workspace_id',v_i.workspace_id,'tournament_id',v_i.tournament_id);
end $function$;
CREATE OR REPLACE FUNCTION public.swe_received_invites_v1(p_workspace uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
with me as (select id from public.global_player_profiles where user_id=auth.uid()),
inbox as (
 select 'simple' as kind,false as request,s.id,s.title,s.start_at,
 coalesce(g.nickname,g.display_name,'Organisateur') as contact,null::uuid as player,s.start_at as expires_at
 from public.community_swe_participants p join me on me.id=p.global_player_id
 join public.community_swes s on s.id=p.swe_id
 left join public.global_player_profiles g on g.id=s.creator_global_player_id
 where p.status='invited' and s.status='open' and s.start_at>now()
 union all
 select 'simple',true,s.id,s.title,s.start_at,coalesce(g.nickname,g.display_name,'Joueur'),g.id,s.start_at
 from public.community_swes s join public.community_swe_participants p on p.swe_id=s.id
 join public.global_player_profiles g on g.id=p.global_player_id
 where s.creator_user_id=auth.uid() and p.status='requested' and s.moderation_mode='manual' and s.status='open' and s.start_at>now()
 union all
 select case when t.format='league' then 'league' else 'tournaments' end,false,i.id,t.name,
 (t.tournament_date+coalesce(t.start_time::time,time '00:00')) at time zone 'America/Martinique',w.name,null::uuid,coalesce(t.registration_deadline,(t.tournament_date+coalesce(t.start_time::time,time '23:59')) at time zone 'America/Martinique')
 from public.global_player_tournament_invites i join me on me.id=i.global_player_id
 join public.tournaments t on t.id=i.tournament_id and t.workspace_id=i.workspace_id
 join public.workspaces w on w.id=t.workspace_id
 where i.status='pending' and t.registration_open and t.status<>'finished' and coalesce(t.registration_deadline,(t.tournament_date+coalesce(t.start_time::time,time '23:59')) at time zone 'America/Martinique')>now() and not exists(select from public.matches m where m.tournament_id=t.id and m.status='finished' and t.format='league')
 union all
 select case when t.format='league' then 'league' else 'tournaments' end,true,r.id,t.name,
 (t.tournament_date+coalesce(t.start_time::time,time '00:00')) at time zone 'America/Martinique',coalesce(g.nickname,g.display_name,'Joueur'),null::uuid,coalesce(t.registration_deadline,(t.tournament_date+coalesce(t.start_time::time,time '23:59')) at time zone 'America/Martinique')
 from public.global_player_tournament_requests r join public.tournaments t on t.id=r.tournament_id and t.workspace_id=r.workspace_id
 join public.global_player_profiles g on g.id=r.global_player_id
 where r.workspace_id=p_workspace and private.is_workspace_admin(p_workspace) and r.status='pending' and t.registration_open and t.status<>'finished' and coalesce(t.registration_deadline,(t.tournament_date+coalesce(t.start_time::time,time '23:59')) at time zone 'America/Martinique')>now() and not exists(select from public.matches m where m.tournament_id=t.id and m.status='finished' and t.format='league')
)
select coalesce(jsonb_agg(to_jsonb(inbox) order by start_at),'[]'::jsonb) from inbox where auth.uid() is not null
$function$;
create function public.league_results76(lid uuid) returns table(tid uuid,score text) language sql stable security definer set search_path='' as $$
 select t.id,string_agg(coalesce(h.name,'A')||' '||m.home_score||' – '||m.away_score||' '||coalesce(a.name,'B'),' · ' order by m.match_order)
 from public.tournaments t join public.matches m on m.tournament_id=t.id left join public.teams h on h.id=m.home_team_id left join public.teams a on a.id=m.away_team_id
 where t.league_id=lid and t.format='league' and private.is_workspace_member(t.workspace_id)
 group by t.id having bool_and(m.status='finished')
$$;
revoke all on function public.league_results76(uuid) from public,anon;
grant execute on function public.league_results76(uuid) to authenticated;
create view private.match_roster76 as
 select distinct m.id mid,r.id,r.name,r.uid,coalesce(a.team_id,r.team_id) team_id
 from public.matches m join private.swe_review_tournament_roster r on r.event_id=m.tournament_id
 left join public.match_player_assignments a on a.match_id=m.id and a.player_id=r.id
 where coalesce(a.team_id,r.team_id) in (m.home_team_id,m.away_team_id);
revoke all on private.match_roster76 from public,anon,authenticated;
CREATE OR REPLACE FUNCTION private.swe_notify_match_changes_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_workspace uuid; v_tourname text; v_home text; v_away text; v_title text; v_body text; v_type text;
begin
 select t.workspace_id,t.name into v_workspace,v_tourname from public.tournaments t where t.id=new.tournament_id;
 select name into v_home from public.teams where id=new.home_team_id;
 select name into v_away from public.teams where id=new.away_team_id;
 if (tg_op='INSERT' or old.status is distinct from new.status) and new.status='finished' then
  v_type:='match_result';v_title:='🏆 Résultat · '||coalesce(v_tourname,'SWÉ');
  v_body:=coalesce(v_home,'Équipe 1')||' '||coalesce(new.home_score,0)||'–'||coalesce(new.away_score,0)||' '||coalesce(v_away,'Équipe 2');
  insert into public.swe_organizer_notifications_v54(recipient_user_id,workspace_id,tournament_id,event_type,title,body,has_review,review_match_id)
  select distinct uid,v_workspace,new.tournament_id,v_type,'Note ton match · '||coalesce(v_tourname,'SWÉ'),v_body||' · Donne ton avis sur le match.',true,new.id from private.match_roster76 where mid=new.id and uid is not null on conflict do nothing;
  return null;
 elsif old.status is distinct from new.status and new.status in ('live','in_progress','playing') then
  v_type:='match_started';v_title:='⚽ Match en cours';
  v_body:=coalesce(v_home,'Équipe 1')||' contre '||coalesce(v_away,'Équipe 2')||' · '||coalesce(new.pitch,'Terrain à confirmer');
 elsif old.pitch is distinct from new.pitch and old.pitch is not null and new.pitch is not null and new.status<>'finished' then
  v_type:='pitch_changed';v_title:='📍 Changement de terrain';
  v_body:=coalesce(v_home,'Équipe 1')||' – '||coalesce(v_away,'Équipe 2')||' : '||new.pitch;
 else return null; end if;
 insert into public.swe_organizer_notifications_v54(recipient_user_id,workspace_id,tournament_id,event_type,title,body)
 select distinct wm.user_id,v_workspace,new.tournament_id,v_type,v_title,v_body
 from public.workspace_members wm
 join public.team_players tp on tp.player_id=wm.linked_player_id
 where wm.workspace_id=v_workspace and wm.active=true and tp.team_id in(new.home_team_id,new.away_team_id);
 return null;
end $function$;
create trigger initial_result76 after insert on public.matches for each row when(new.status='finished') execute function private.swe_notify_match_changes_v1();
CREATE OR REPLACE FUNCTION public.swe_review_v1(p_notification bigint, p_answers jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n swe_organizer_notifications_v54; roster jsonb; label text; m text; k text; injury text; days_off int; v_profile uuid; prior boolean;
 today date:=(now() at time zone 'America/Martinique')::date;
begin
 select * into n from swe_organizer_notifications_v54 where id=p_notification and recipient_user_id=auth.uid() and has_review for update;
 if not found then raise exception 'Ce bilan est réservé aux participants connectés.'; end if;
 if exists(select from swe_after_game where notification_id=n.id) then return '{"done":true}'; end if;
 if n.community_id is not null then
 select title into label from community_swes where id=n.community_id and status='finished';
 with members as (
 select md5(p.swe_id::text||'member:'||g.id::text) key,coalesce(nullif(trim(g.display_name),''),'Joueur SWÉ') name,g.user_id uid from community_swe_participants p join global_player_profiles g on g.id=p.global_player_id where p.swe_id=n.community_id and p.status='confirmed'
 union all select md5(swe_id::text||'guest:'||id::text),display_name,null::uuid from community_swe_guest_registrations where swe_id=n.community_id),
 sides as (select side,player from community_swes c cross join unnest(array['a','b']) side cross join lateral jsonb_array_elements(c.generated_teams->side) player where c.id=n.community_id),
 r as (select members.*,s.side from members left join sides s on s.player->>'vote_key'=members.key or (s.player->>'vote_key' is null and s.player->>'name'=members.name and (select count(*) from members z where z.name=members.name)=1))
 select jsonb_agg(jsonb_build_object('id',key,'name',name,'team',side in(select side from r where uid=auth.uid() and side is not null)) order by name) into roster from r where uid is distinct from auth.uid();
 elsif n.review_match_id is not null then
 select n.body into label from matches where id=n.review_match_id and tournament_id=n.tournament_id and status='finished';
 with r as (select * from private.match_roster76 where mid=n.review_match_id)
 select jsonb_agg(jsonb_build_object('id',id,'name',name,'team',team_id in(select team_id from r where uid=auth.uid())) order by name) into roster from r where uid is distinct from auth.uid();
 else
 select name into label from tournaments where id=n.tournament_id and status='finished';
 with r as (select * from private.swe_review_tournament_roster where event_id=n.tournament_id)
 select jsonb_agg(jsonb_build_object('id',id,'name',name,'team',team_id in(select team_id from r where uid=auth.uid() and team_id is not null)) order by name) into roster from r where uid is distinct from auth.uid();
 end if;
 if label is null then raise exception 'Événement non terminé';end if;
 if p_answers is null then return jsonb_build_object('name',label,'players',coalesce(roster,'[]'));end if;
 m:=nullif(p_answers->>'mvp','');k:=nullif(p_answers->>'keeper','');injury:=p_answers->>'injury';
 if m is not null and not exists(select from jsonb_array_elements(roster) a where a->>'id'=m) then raise exception 'Joueur non valide';end if;
 if k is not null and not exists(select from jsonb_array_elements(roster) a where a->>'id'=k and a->>'team'='true') then raise exception 'Gardien hors équipe';end if;
 insert into swe_after_game(notification_id,spirit,level,mvp,keeper) values(n.id,(p_answers->>'spirit')::smallint,(p_answers->>'level')::smallint,m,k);
 if injury in ('injured_playable','injured_unavailable') then
 select id,notify_upcoming_swes into v_profile,prior from public.global_player_profiles where user_id=auth.uid() limit 1 for update;
 if found then
  if injury='injured_unavailable' then
   days_off:=nullif(p_answers->>'days','unknown')::int;
   if days_off not between 1 and 365 then raise exception 'Indique une durée de 1 à 365 jours.';end if;
  end if;
  if exists(select from public.player_unavailability where global_player_id=v_profile and active and restore_notify_upcoming_swes) then prior:=true;end if;
  update public.player_unavailability set active=false,updated_at=now() where global_player_id=v_profile and active;
  update public.global_player_profiles set notify_upcoming_swes=case when injury='injured_unavailable' then false else prior end,updated_at=now() where id=v_profile;
  insert into public.player_unavailability(global_player_id,unavailable_from,unavailable_until,reason,active,availability_mode,restore_notify_upcoming_swes)
  values(v_profile,today,today+days_off-1,'injury',true,injury,case when injury='injured_unavailable' then prior end);
 end if;
 end if;
 return jsonb_build_object('done',true,'phrases',(
 select jsonb_object_agg(topic,options) from (
 select topic,jsonb_agg(phrase order by phrase) as options
 from private.swe_review_phrases
 where (topic='spirit' and score=(p_answers->>'spirit')::smallint)
 or (topic='level' and score=(p_answers->>'level')::smallint)
 group by topic
 union all
 select 'injury',jsonb_agg(message order by message)
 from private.swe_injury_messages where situation=case
 when injury='injured_playable' then 'playable'
 when injury='injured_unavailable' and days_off is null and coalesce(p_answers->>'days','unknown')='unknown' then 'unknown'
 when injury='injured_unavailable' then 'away' end
 having count(*)>0) suggestions));
end $function$;
CREATE OR REPLACE FUNCTION private.swe_notify_tournament_finished_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if new.status='finished' and old.status is distinct from 'finished' then
 insert into public.swe_organizer_notifications_v54(recipient_user_id,workspace_id,tournament_id,event_type,title,body,has_review)
 select distinct uid,new.workspace_id,new.id,'tournament_finished','Comment s’est passé ton tournoi ?',left(new.name,65)||' · Une blessure ? Note le jeu et choisis ton homme du match.',true
 from private.swe_review_tournament_roster where event_id=new.id and uid is not null and not exists(select from public.swe_organizer_notifications_v54 n where n.recipient_user_id=uid and n.tournament_id=new.id and n.review_match_id is not null) on conflict do nothing;
 perform private.swe_tournament_lifecycle_recipients_v1(new.id,'tournament_finished','🏁 Tournoi terminé',coalesce(new.name,'Tournoi SWÉ')||' est terminé. Merci pour votre participation !');
 begin
  if exists(select from public.swe_organizer_notifications_v54 n
    join public.swe_push_subscriptions s on s.user_id=n.recipient_user_id
    where n.tournament_id=new.id and n.event_type='tournament_finished' and n.created_at=now()) then
   perform public.swe_dispatch_pending_v1();
  end if;
 exception when others then
  raise warning 'SWÉ push deferred to scheduled delivery (%)',sqlstate;
 end;
 end if;
 return new;
end $function$;
