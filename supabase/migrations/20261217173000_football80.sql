create table private.football80(
 uid uuid primary key references auth.users(id) on delete cascade,
 level10 smallint check(level10 between 1 and 10),
 position_name text check(length(position_name)<=50),
 favorite_player text check(length(favorite_player)<=80),
 favorite_team text check(length(favorite_team)<=80)
);
revoke all on private.football80 from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.sync_swe_identity_from_auth_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
declare v_name text; v_email text;
begin
  v_email:=lower(trim(coalesce(new.email,'')));
  v_name:=coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'),''),nullif(split_part(v_email,'@',1),''),'Joueur SWÉ');
  insert into public.global_player_profiles(user_id,public_player_id,display_name,normalized_email)
  values(new.id,public.make_swe_public_player_id(),v_name,nullif(v_email,''))
  on conflict(user_id) do update set normalized_email=excluded.normalized_email,updated_at=now();
  if tg_op='INSERT' and (new.raw_user_meta_data->>'swe_level10') ~ '^([1-9]|10)$' then
    insert into private.football80(uid,level10) values(new.id,(new.raw_user_meta_data->>'swe_level10')::smallint)
      on conflict(uid) do nothing;
    update public.global_player_profiles set self_skill_level=((new.raw_user_meta_data->>'swe_level10')::int+1)/2 where user_id=new.id and self_skill_level is null;
  end if;
  if coalesce((new.raw_user_meta_data->>'swe_consent_accepted')::boolean,false) then
    insert into public.user_data_consents(user_id,terms_version,privacy_version,source)
    values(new.id,'2026-09-05-beta','2026-09-05-beta','signup')
    on conflict(user_id,terms_version,privacy_version) do update set revoked_at=null,accepted_at=coalesce(public.user_data_consents.accepted_at,now());
  end if;
  return new;
end $function$
;
create function public.save_football80(p_level integer,p_position text,p_player text,p_team text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_level is null or p_level not between 1 and 10 then raise exception 'Indique ton niveau de 1 à 10';end if;
 insert into private.football80(uid,level10,position_name,favorite_player,favorite_team)
 values(auth.uid(),p_level,nullif(trim(p_position),''),nullif(trim(p_player),''),nullif(trim(p_team),''))
 on conflict(uid) do update set level10=excluded.level10,position_name=excluded.position_name,favorite_player=excluded.favorite_player,favorite_team=excluded.favorite_team;
 update public.global_player_profiles set self_skill_level=(p_level+1)/2 where user_id=auth.uid();
end $$;
create function public.save_identity80(p_first text,p_last text,p_nickname text,p_birth date,p_skill smallint,p_avatar_url text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if p_skill is null or p_skill not between 1 and 10 then raise exception 'Indique ton niveau de 1 à 10';end if;
 result:=public.save_my_player_identity_v52(p_first,p_last,p_nickname,p_birth,((p_skill+1)/2)::smallint,p_avatar_url);
 insert into private.football80(uid,level10) values(auth.uid(),p_skill) on conflict(uid) do update set level10=excluded.level10;
 return result;
end $$;
revoke all on function public.save_identity80(text,text,text,date,smallint,text),public.save_football80(integer,text,text,text) from public,anon;
grant execute on function public.save_identity80(text,text,text,date,smallint,text),public.save_football80(integer,text,text,text) to authenticated;
CREATE OR REPLACE FUNCTION public.my_player_identity_form_v52()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare g public.global_player_profiles%rowtype;
begin
 if auth.uid() is null then raise exception 'Connexion requise'; end if;
 select * into g from public.global_player_profiles where user_id=auth.uid();
 if not found then return jsonb_build_object('exists',false,'complete',false);end if;
 return jsonb_build_object('exists',true,'first_name',g.first_name,'last_name',g.last_name,'nickname',g.nickname,'avatar_url',g.avatar_url,'birth_date',g.birth_date,'skill_level',g.self_skill_level,'level10',coalesce((select level10 from private.football80 where uid=auth.uid()),2*g.self_skill_level),'favorites',(select jsonb_build_object('position',position_name,'player',favorite_player,'team',favorite_team) from private.football80 where uid=auth.uid()),'complete',nullif(trim(coalesce(g.first_name,'')),'') is not null and nullif(trim(coalesce(g.last_name,'')),'') is not null and nullif(trim(coalesce(g.nickname,'')),'') is not null and g.birth_date is not null and g.self_skill_level is not null and nullif(g.avatar_url,'') is not null);
end $function$
;
CREATE OR REPLACE FUNCTION public.admin_player_identity_cards_v52(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if not private.is_workspace_admin(p_workspace_id) then raise exception 'Réservé à l’administrateur du groupe'; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
 'player_id',p.id,'name',p.name,'member',p.is_group_member,
 'guest_of',host.name,'first_name',gp.first_name,'last_name',gp.last_name,
 'nickname',gp.nickname,'birth_date',gp.birth_date,'avatar_url',gp.avatar_url,
 'skill_level',gp.self_skill_level,'level10',coalesce((select level10 from private.football80 where uid=gp.user_id),2*gp.self_skill_level),
 'simple_late',(select count(*) from public.community_swe_withdrawals w where w.global_player_id=p.global_player_id and w.is_late),
 'late_withdrawals',coalesce(stats.late,0),
 'eligible_registrations',coalesce(stats.total,0),
 'late_withdrawal_pct',case when coalesce(stats.total,0)>0 then round(stats.late::numeric*100/stats.total,1) else null end
 ) order by p.name),'[]'::jsonb) into result
 from public.players p left join public.global_player_profiles gp on gp.id=p.global_player_id
 left join public.players host on host.id=p.guest_of_player_id
 left join lateral (
 select count(*) filter(where tp.deregistered_at is not null and tp.deregistered_at>= (t.tournament_date::timestamp + coalesce(t.start_time,time '09:00') - interval '24 hours') and tp.deregistered_at < (t.tournament_date::timestamp + coalesce(t.start_time,time '09:00'))) as late,
 count(*) as total
 from public.tournament_players tp join public.tournaments t on t.id=tp.tournament_id
 where tp.player_id=p.id and t.tournament_date<current_date and tp.registered_at<=(t.tournament_date::timestamp + coalesce(t.start_time,time '09:00') - interval '24 hours')
 )stats on true
 where p.workspace_id=p_workspace_id;
 return result;
end $function$
;
