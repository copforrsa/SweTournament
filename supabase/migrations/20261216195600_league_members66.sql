create function private.join_league66() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.league_players(league_id,player_id)
 select distinct t.league_id,p.id from public.tournaments t join public.teams a on a.tournament_id=t.id join public.team_players tp on tp.team_id=a.id join public.players p on p.id=tp.player_id and p.workspace_id=t.workspace_id
 where t.id=new.tournament_id and t.format='league' and t.league_id is not null and a.id in(new.home_team_id,new.away_team_id) and p.is_group_member
 on conflict(league_id,player_id) do nothing;
 return new;
end $$;
revoke all on function private.join_league66() from public,anon,authenticated;
create trigger league_join66 after insert or update of status on public.matches for each row when (new.status='finished') execute function private.join_league66();
