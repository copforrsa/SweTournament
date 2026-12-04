create table private.registration_guest_estimates (
 tournament_id uuid not null references public.tournaments(id) on delete cascade,
 player_id uuid not null references public.players(id) on delete cascade,
 rating numeric not null check (rating between 1 and 10 and rating*2=trunc(rating*2)),
 primary key(tournament_id,player_id)
);
revoke all on private.registration_guest_estimates from public,anon,authenticated;
create function private.guest_draw_skill(tid uuid,pid uuid) returns numeric language sql stable set search_path='' as $$
 select coalesce((select rating_10 from public.guest_provisional_ratings where tournament_id=tid and guest_player_id=pid),
 (select rating from private.registration_guest_estimates where tournament_id=tid and player_id=pid),5)/2
$$;
revoke all on function private.guest_draw_skill(uuid,uuid) from public,anon,authenticated;
create function public.register_guest_with_level(p_token uuid,p_tournament_id uuid,p_host_player_id uuid,p_guest_name text,p_phone_number text,p_add_as_member boolean,p_level numeric)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 result:=public.public_register_tournament_guest(p_token,p_tournament_id,p_host_player_id,p_guest_name,p_phone_number,p_add_as_member);
 insert into private.registration_guest_estimates values(p_tournament_id,(result->>'player_id')::uuid,p_level) on conflict do nothing;
 return result;
end $$;
create function public.register_team_with_guest_levels(p_token uuid,p_tournament_id uuid,p_player_id uuid,p_code text,p_team_name text,p_team_color text,p_player_ids uuid[],p_guest_names text[],p_levels numeric[])
returns uuid language plpgsql security definer set search_path='' as $$
declare team uuid; idx integer; pid uuid;
begin
 if cardinality(p_guest_names) is distinct from cardinality(p_levels) then raise exception 'Indique le niveau de chaque invité.'; end if;
 team:=public.public_create_team_with_member_code_v2(p_token,p_tournament_id,p_player_id,p_code,p_team_name,p_team_color,p_player_ids,p_guest_names);
 for idx in 1..coalesce(cardinality(p_guest_names),0) loop
 select p.id into strict pid from public.team_players z join public.players p on p.id=z.player_id where z.team_id=team and lower(p.name)=lower(trim(p_guest_names[idx]));
 insert into private.registration_guest_estimates values(p_tournament_id,pid,p_levels[idx]) on conflict do nothing;
 end loop;
 return team;
end $$;
grant execute on function public.register_guest_with_level(uuid,uuid,uuid,text,text,boolean,numeric), public.register_team_with_guest_levels(uuid,uuid,uuid,text,text,text,uuid[],text[],numeric[]) to anon,authenticated;
do $m$ declare base text; changed text;
begin
 base:=pg_get_functiondef('public.generate_swe_tournament_teams(uuid)'::regprocedure);
 changed:=replace(replace(base,'coalesce((select r.rating_10/2 from public.guest_provisional_ratings r where r.tournament_id=t.id and r.guest_player_id=p.id),2.5)','private.guest_draw_skill(t.id,p.id)'),'coalesce((select r.rating_10/2 from public.guest_provisional_ratings r where r.tournament_id=t.id and r.guest_player_id=p2.id),2.5)','private.guest_draw_skill(t.id,p2.id)');
 if position('private.guest_draw_skill(t.id,p.id)' in changed)=0 or position('private.guest_draw_skill(t.id,p2.id)' in changed)=0 then raise exception 'Unexpected generator'; end if;
 execute changed;
 base:=pg_get_functiondef('private.diversify_draw_v4466(uuid)'::regprocedure);
 changed:=replace(base,'when p.is_group_member=false then 2.5','when p.is_group_member=false then private.guest_draw_skill(p_tournament_id,p.id)');
 if changed=base then raise exception 'Unexpected draw'; end if;
 execute changed;
end $m$;
notify pgrst,'reload schema';
drop function public.register_team_with_guest_levels(uuid,uuid,uuid,text,text,text,uuid[],text[],numeric[]);
create function public.register_team_with_guest_levels(p_token uuid,p_tournament_id uuid,p_player_id uuid,p_code text,p_team_name text,p_team_color text,p_player_ids uuid[],p_confirmed_player_ids uuid[],p_guest_names text[],p_levels numeric[])
returns uuid language plpgsql security definer set search_path='' as $$
declare team uuid; idx integer; pid uuid;
begin
 if cardinality(p_guest_names) is distinct from cardinality(p_levels) then raise exception 'Indique le niveau de chaque invité.'; end if;
 team:=public.public_create_team_with_member_code_v3(p_token,p_tournament_id,p_player_id,p_code,p_team_name,p_team_color,p_player_ids,p_confirmed_player_ids,p_guest_names);
 for idx in 1..coalesce(cardinality(p_guest_names),0) loop
 select p.id into strict pid from public.team_players z join public.players p on p.id=z.player_id where z.team_id=team and lower(p.name)=lower(trim(p_guest_names[idx]));
 insert into private.registration_guest_estimates values(p_tournament_id,pid,p_levels[idx]) on conflict do nothing;
 end loop;
 return team;
end $$;
grant execute on function public.register_team_with_guest_levels(uuid,uuid,uuid,text,text,text,uuid[],uuid[],text[],numeric[]) to anon,authenticated;
notify pgrst,'reload schema';