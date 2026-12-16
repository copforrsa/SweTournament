create or replace function public.league_action66(tid66 uuid,act text,ids uuid[] default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.tournaments; link uuid; total int;
begin
 select * into t from public.tournaments where id=tid66 and format='league' and (private.is_workspace_admin(workspace_id) or (act='draw' and (private.is_workspace_operational_admin(workspace_id) or private.coorganizer_has_permission(workspace_id,'generate_teams')))) for update;
 if auth.uid() is null or t.id is null then raise exception 'Accès refusé';end if;
 if act='off' then delete from private.league_share66 where tid=t.id;return '{}'::jsonb;end if;
 if act='share' then insert into private.league_share66(tid) values(t.id) on conflict do nothing; select token into link from private.league_share66 where tid=t.id;return jsonb_build_object('token',link);end if;
 if t.status='finished' or not exists(select from public.leagues where id=t.league_id and status<>'finished') or exists(select from public.teams where tournament_id=t.id) then raise exception 'Tirage déjà effectué ou compétition terminée';end if;
 if act='draw' then
 update public.tournaments set registration_open=false where id=t.id;
 update public.global_player_tournament_invites set status='cancelled' where tournament_id=t.id and status='pending';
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
