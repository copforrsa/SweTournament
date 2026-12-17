create or replace function public.save_football80(p_level integer,p_position text,p_player text,p_team text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_level not between 1 and 10 then raise exception 'Indique ton niveau de 1 à 10';end if;
 insert into private.football80(uid,level10,position_name,favorite_player,favorite_team)
 values(auth.uid(),p_level,nullif(trim(p_position),''),nullif(trim(p_player),''),nullif(trim(p_team),''))
 on conflict(uid) do update set level10=coalesce(excluded.level10,football80.level10),position_name=excluded.position_name,favorite_player=excluded.favorite_player,favorite_team=excluded.favorite_team;
 update public.global_player_profiles set self_skill_level=(p_level+1)/2 where user_id=auth.uid() and p_level is not null;
end $$;
