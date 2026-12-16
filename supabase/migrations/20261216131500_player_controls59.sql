create table private.controls59(
 pid uuid primary key references public.players on delete cascade,uid uuid,
 mode text not null check(mode in ('suspended','banned','archived','deleted')),
 expiry timestamptz, reason text not null, changed_by uuid not null,changed_at timestamptz default now());
alter table private.controls59 enable row level security;
revoke all on private.controls59 from public,anon,authenticated;
create table private.events59(pid uuid, actor uuid, action text, happened timestamptz default now());
revoke all on private.events59 from public,anon,authenticated;
create function public.player_controls59() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or private.is_platform_super_admin() is not true then raise exception 'Accès refusé';end if;
 return (select coalesce(jsonb_object_agg(pid,jsonb_build_object('mode',mode,'expiry',expiry,'reason',reason)),'{}') from private.controls59 where expiry is null or expiry>now());
end $$;
create function public.manage_player59(target uuid,expected_user uuid,action text,reason_text text,days_count integer,confirmation text) returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid; ids uuid[]; oldstate private.controls59; until_date timestamptz; prev timestamptz; actor uuid:=auth.uid();
begin
 if actor is null or private.is_platform_super_admin() is not true then raise exception 'Accès refusé';end if;
 if action is null or action not in ('suspended','banned','archived','restore','delete') then raise exception 'Action incorrecte'; end if;
 select g.user_id into u from public.players p left join public.global_player_profiles g on g.id=p.global_player_id where p.id=target for update of p;
 if not found or u is distinct from expected_user then raise exception 'Compte modifié, actualise la liste.';end if;
 if u is not null then
  select banned_until into prev from auth.users where id=u for update;
  if not found or u=actor or exists(select from public.platform_super_admins where user_id=u) or exists(select from public.workspaces where owner_user_id=u) or exists(select from public.workspace_members where user_id=u and active and role in ('admin','coorganizer')) then raise exception 'Compte protégé. Transfère les responsabilités de gestion avant cette opération.';end if;
 end if;
 select array_agg(p.id) into ids from public.players p left join public.global_player_profiles g on g.id=p.global_player_id where p.id=target or g.user_id=u;
 select * into oldstate from private.controls59 where pid=target and (expiry is null or expiry>now()) for update;
 if oldstate.mode='deleted' or (oldstate.mode is not null and oldstate.uid is distinct from u) then raise exception 'Fiche indisponible'; end if;
 if u is not null and prev>now() and prev is distinct from coalesce(oldstate.expiry,case when oldstate.mode is not null then '9999-12-30 00:00:00+00'::timestamptz end) then raise exception 'Une autre restriction est déjà active sur ce compte.';end if;
 if action='delete' then
  if oldstate.mode is distinct from 'archived' or confirmation is distinct from 'SUPPRIMER' or exists(select from unnest(ids) i where not exists(select from private.controls59 c where c.pid=i and c.mode='archived' and c.uid is not distinct from u)) then raise exception 'Archive et confirmation requises.';end if;
  if exists(select from public.community_swes where creator_user_id=u) or exists(select from public.community_venues where owner_user_id=u) then raise exception 'Transfère les SWÉ et lieux de ce compte avant suppression.';end if;
  delete from private.portraits58 where player_id=any(ids);
  delete from private.swe_group_player_phrases where player_id=any(ids);
  update private.controls59 set mode='deleted',uid=null,reason='',changed_at=now(),changed_by=actor where pid=any(ids);
  update public.players set active=false,global_player_id=null,avatar_url=null,name='Ancien joueur '||left(id::text,8),is_group_member=false where id=any(ids);
  if u is not null then
   update public.tournament_players set attendance_updated_by=null where attendance_updated_by=u;
   delete from auth.users where id=u;
   if not found then raise exception 'Suppression impossible';end if;
  end if;
 else
  if action='restore' then
   if oldstate.mode is null then raise exception 'Aucune restriction active.';end if;
   delete from private.controls59 where pid=any(ids);
  else
   if oldstate.mode='archived' then raise exception 'Restaure cette fiche avant toute modification.';end if;
   if length(trim(coalesce(reason_text,''))) not between 1 and 240 then raise exception 'Précise le motif.';end if;
   if action='banned' then
    if days_count is null or days_count not between 1 and 3650 then raise exception 'Durée incorrecte.';end if;
    until_date:=now()+days_count*interval '1 day';
   end if;
   insert into private.controls59(pid,uid,mode,expiry,reason,changed_by) select i,u,action,until_date,trim(reason_text),actor from unnest(ids) i
    on conflict(pid) do update set uid=u,mode=action,expiry=until_date,reason=trim(reason_text),changed_by=actor,changed_at=now();
  end if;
  if u is not null then
   update auth.users set banned_until=case when action='restore' then null else coalesce(until_date,'9999-12-30 00:00:00+00'::timestamptz) end where id=u;
   if action<>'restore' then delete from auth.sessions where user_id=u;end if;
  end if;
 end if;
 insert into private.events59(pid,actor,action) values(target,actor,action);
 return true;
exception when foreign_key_violation then raise exception 'Compte encore lié à des données protégées. Aucune modification enregistrée.';
end $$;
revoke all on function public.manage_player59(uuid,uuid,text,text,integer,text),public.player_controls59() from public,anon;
grant execute on function public.manage_player59(uuid,uuid,text,text,integer,text),public.player_controls59() to authenticated;
create function private.check_control59() returns trigger language plpgsql security definer set search_path='' as $$
declare pid59 uuid; uid59 uuid;
begin
 if tg_table_name='tournament_players' then
  if new.registration_status='cancelled' or (tg_op='UPDATE' and new.present is not true and new.registration_status is distinct from 'waitlist') then return new;end if;
  pid59:=new.player_id;
  select g.user_id into uid59 from public.players p join public.global_player_profiles g on g.id=p.global_player_id where p.id=pid59;
 elsif tg_table_name='players' then
  if new.global_player_id is not distinct from old.global_player_id then return new;end if;
  pid59:=new.id;
  if new.global_player_id is null and exists(select from private.controls59 where pid=pid59 and mode='deleted') then return new;end if;
  select user_id into uid59 from public.global_player_profiles where id=new.global_player_id;
 else
  if new.status::text not in ('accepted','confirmed','requested','joined','pending','registered') then return new;end if;
  select user_id into uid59 from public.global_player_profiles where id=new.global_player_id;
 end if;
 if exists(select from private.controls59 where (pid=pid59 or uid=uid59) and (expiry is null or expiry>now())) then raise exception 'Inscription indisponible pour ce joueur. Contacte le gestionnaire.';end if;
 return new;
end $$;
create trigger registration59 before insert or update of present,registration_status,player_id on public.tournament_players for each row execute function private.check_control59();
create trigger community59 before insert or update of status,global_player_id on public.community_swe_participants for each row execute function private.check_control59();
create trigger relink59 before update of global_player_id on public.players for each row execute function private.check_control59();
