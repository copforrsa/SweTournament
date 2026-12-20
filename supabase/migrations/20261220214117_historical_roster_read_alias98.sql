create or replace function private.swe_admin_finished_rosters98(p_tournament_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.tournaments%rowtype;
begin
 if not private.swe_roster_correction_actor98() then raise exception 'Accès Super Admin requis'; end if;
 if p_tournament_id is null then
  return coalesce((select jsonb_agg(x order by x.tournament_date desc,x.name) from (
   select tr.id,tr.name,tr.tournament_date,tr.format,w.name workspace_name,
     (select count(*) from public.teams tm where tm.tournament_id=tr.id) team_count
   from public.tournaments tr join public.workspaces w on w.id=tr.workspace_id
   where tr.status='finished' and exists(select 1 from public.teams tm where tm.tournament_id=tr.id)
  ) x),'[]'::jsonb);
 end if;
 select * into t from public.tournaments where id=p_tournament_id and status='finished';
 if not found then raise exception 'Tournoi terminé introuvable'; end if;
 return jsonb_build_object('id',t.id,'name',t.name,'date',t.tournament_date,
  'teams',coalesce((select jsonb_agg(jsonb_build_object('id',tm.id,'name',tm.name,'color',tm.color,'players',
    coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'matches',
      (select count(*) from public.match_player_assignments a join public.matches m on m.id=a.match_id where m.tournament_id=t.id and a.player_id=p.id and a.team_id is not null),
      'events',(select count(*) from public.goals g join public.matches m on m.id=g.match_id where m.tournament_id=t.id and p.id in(g.scorer_player_id,g.assister_player_id))) order by p.name)
      from public.team_players tp join public.players p on p.id=tp.player_id where tp.team_id=tm.id),'[]'::jsonb)) order by tm.name)
    from public.teams tm where tm.tournament_id=t.id),'[]'::jsonb),
  'candidates',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'active',p.active) order by p.name)
   from public.players p where p.workspace_id=t.workspace_id
    and not exists(select 1 from public.team_players tp join public.teams tm on tm.id=tp.team_id where tm.tournament_id=t.id and tp.player_id=p.id)
    and not exists(select 1 from public.match_player_assignments ma join public.matches m on m.id=ma.match_id where m.tournament_id=t.id and ma.player_id=p.id)),'[]'::jsonb));
end $$;
