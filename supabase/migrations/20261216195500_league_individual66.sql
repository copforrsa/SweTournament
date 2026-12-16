create function public.league_day66(p_league_id uuid,p_date date,p_name text,p_max_players integer,p_complex_id uuid,p_pitch_id uuid,p_start_time time,p_entry_fee_cents integer,p_reservation_reference text,p_cooler_suggested_cents integer,p_registration_deadline timestamptz) returns uuid language plpgsql security definer set search_path='' as $$
declare tid uuid;
begin
 if auth.uid() is null or p_max_players is null or p_max_players not between 4 and 22 or p_max_players%2<>0 or not exists(select from public.leagues where id=p_league_id and status<>'finished' and private.is_workspace_member(workspace_id)) then raise exception 'Ligue ou format indisponible'; end if;
 tid:=public.create_league_session_v2(p_league_id,p_date,p_name,p_max_players,p_complex_id,p_pitch_id,p_start_time,p_entry_fee_cents,p_reservation_reference,p_cooler_suggested_cents,p_registration_deadline);
 update public.tournaments set team_size=p_max_players/2 where id=tid;
 return tid;
end $$;
create function public.league_table66(lid uuid) returns table(pid uuid,player_name text,v bigint,n bigint,d bigint) language sql stable security definer set search_path='' as $$
 with results as (
 select distinct m.id,p.id pid,p.name::text pname,case when tp.team_id=m.home_team_id then m.home_score-m.away_score else m.away_score-m.home_score end diff
 from public.tournaments t join public.matches m on m.tournament_id=t.id join public.team_players tp on tp.team_id in(m.home_team_id,m.away_team_id) join public.players p on p.id=tp.player_id and p.workspace_id=t.workspace_id
 where t.format='league' and t.league_id=lid and private.is_workspace_member(t.workspace_id) and m.status='finished' and m.home_score is not null and m.away_score is not null)
 select r.pid,r.pname,count(*) filter(where diff>0),count(*) filter(where diff=0),count(*) filter(where diff<0) from results r group by r.pid,r.pname order by 3 desc,2
$$;
create table private.league_share66(tid uuid primary key references public.tournaments on delete cascade,token uuid unique not null default gen_random_uuid());
revoke all on private.league_share66 from public,anon,authenticated;
create function public.league_action66(tid66 uuid,act text,ids uuid[] default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.tournaments; link uuid; total int;
begin
 select * into t from public.tournaments where id=tid66 and format='league' and private.is_workspace_admin(workspace_id) for update;
 if auth.uid() is null or t.id is null then raise exception 'Accès refusé';end if;
 if act='off' then delete from private.league_share66 where tid=t.id;return '{}'::jsonb;end if;
 if act='share' then insert into private.league_share66(tid) values(t.id) on conflict do nothing; select token into link from private.league_share66 where tid=t.id;return jsonb_build_object('token',link);end if;
 if t.status='finished' or not exists(select from public.leagues where id=t.league_id and status<>'finished') or exists(select from public.teams where tournament_id=t.id) then raise exception 'Tirage déjà effectué ou compétition terminée';end if;
 if act='draw' then
 update public.tournaments set registration_open=false where id=t.id;
 return public.generate_league_two_teams(t.id);
 elsif act='invite' and t.registration_open and (t.registration_deadline is null or t.registration_deadline>now()) then
 insert into public.global_player_tournament_invites(global_player_id,workspace_id,tournament_id,invited_by,message,status,created_at)
 select distinct p.global_player_id,t.workspace_id,t.id,auth.uid(),'Rejoins le prochain SWÉ de ligue','pending',now() from public.players p where p.workspace_id=t.workspace_id and p.id=any(ids) and p.active and p.is_group_member and p.global_player_id is not null and not exists(select from public.tournament_players a where a.tournament_id=t.id and a.player_id=p.id and a.present)
 on conflict(global_player_id,tournament_id) do nothing;
 get diagnostics total=row_count;
 return jsonb_build_object('sent',total);
 end if;
 raise exception 'Inscriptions fermées';
end $$;
create function public.league_watch66(key66 uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('title',t.name,'date',t.tournament_date,'size',t.team_size,'players',(
 select jsonb_agg(jsonb_build_object('name',p.name,'side',case when a.registration_status='waitlist' or a.is_substitute then 'Remplaçants' else b.name end) order by p.name)
 from public.tournament_players a join public.players p on p.id=a.player_id and p.workspace_id=t.workspace_id
 left join (select tp.player_id,tm.name from public.teams tm join public.team_players tp on tp.team_id=tm.id where tm.tournament_id=t.id) b on b.player_id=a.player_id
 where a.tournament_id=t.id and a.present))
 from private.league_share66 s join public.tournaments t on t.id=s.tid where s.token=key66 and t.format='league'
$$;
revoke all on function public.league_day66(uuid,date,text,integer,uuid,uuid,time,integer,text,integer,timestamptz), public.league_table66(uuid),public.league_action66(uuid,text,uuid[]),public.league_watch66(uuid) from public,anon;
grant execute on function public.league_day66(uuid,date,text,integer,uuid,uuid,time,integer,text,integer,timestamptz), public.league_table66(uuid),public.league_action66(uuid,text,uuid[]) to authenticated;
grant execute on function public.league_watch66(uuid) to anon,authenticated;
