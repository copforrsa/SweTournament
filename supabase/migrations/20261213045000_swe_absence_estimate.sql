create or replace function public.swe_review_v1(p_notification bigint,p_answers jsonb default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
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
 return '{"done":true}';
end $$;

-- Only signed-in accounts receive a review invitation, never guests.
create function private.swe_review_accounts_only() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from auth.users u where u.id=new.recipient_user_id and u.deleted_at is null and not coalesce(u.is_anonymous,false)) then return null; end if;
 return new;
end $$;
create trigger swe_review_accounts_only before insert on public.swe_organizer_notifications_v54 for each row when(new.has_review) execute function private.swe_review_accounts_only();
create function private.swe_end_absences() returns void language sql security definer set search_path='' as $$
 with expired as (
 update public.player_unavailability set active=false,updated_at=now()
 where active and availability_mode='injured_unavailable' and unavailable_until<(now() at time zone 'America/Martinique')::date
 returning global_player_id,restore_notify_upcoming_swes,id)
 update public.global_player_profiles g set notify_upcoming_swes=true,updated_at=now()
 from expired e where e.global_player_id=g.id and e.restore_notify_upcoming_swes and not exists(select from public.player_unavailability a where a.global_player_id=g.id and a.active and a.id<>e.id)
$$;
revoke all on function private.swe_end_absences() from public,anon,authenticated;
select cron.schedule('swe-resume-injury-alerts','0 4 * * *','select private.swe_end_absences()');
do $$
declare fn regprocedure;
begin
 foreach fn in array array['public.get_my_player_unavailability_v2()'::regprocedure,'public.get_workspace_player_health_status_v1(uuid)'::regprocedure] loop
 execute replace(pg_get_functiondef(fn),'unavailable_until>=current_date','unavailable_until>=(now() at time zone ''America/Martinique'')::date');
 end loop;
end $$;
