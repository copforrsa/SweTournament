CREATE OR REPLACE FUNCTION public.public_tournament_registration(p_token uuid, p_tournament_id uuid, p_player_id uuid, p_action text DEFAULT 'join'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  w_id uuid;
  t public.tournaments%rowtype;
  v_status text;
  v_is_sub boolean;
  v_position integer;
  v_sub_position integer;
begin
  select id into w_id from public.workspaces where public_token=p_token and public_enabled=true;
  if w_id is null then raise exception 'Lien public invalide ou désactivé'; end if;
  select * into t from public.tournaments where id=p_tournament_id and workspace_id=w_id;
  if not found then raise exception 'Tournoi introuvable'; end if;
  if t.format='league' then
    select * into strict t from public.tournaments where id=p_tournament_id and workspace_id=w_id for update;
    if t.registration_deadline<=now() or exists(select from public.matches where tournament_id=t.id and status<>'scheduled')
       or not exists(select from public.leagues where id=t.league_id and status<>'finished') then raise exception 'Inscriptions closes'; end if;
  end if;
  if t.status='finished' then raise exception 'Ce tournoi est terminé'; end if;
  if not t.registration_open then raise exception 'Les inscriptions sont fermées'; end if;
  if not exists(select 1 from public.players where id=p_player_id and workspace_id=w_id and active=true) then raise exception 'Joueur introuvable ou inactif'; end if;

  if t.format='league' then
    if lower(coalesce(p_action,'join')) in ('leave','cancel','absent') then
      update public.tournament_players set present=false,registration_status='cancelled',is_substitute=false,deregistered_at=now()
      where tournament_id=t.id and player_id=p_player_id and present;
      delete from public.team_players a using public.teams b where a.team_id=b.id and b.tournament_id=t.id and a.player_id=p_player_id;
      v_status:='absent';
      if (select count(*) from public.tournament_players where tournament_id=t.id and present and registration_status='confirmed')<coalesce(t.max_players,2*t.team_size,10) then
        update public.tournament_players set registration_status='confirmed',is_substitute=false where tournament_id=t.id and player_id=(
          select player_id from public.tournament_players where tournament_id=t.id and present and registration_status='waitlist'
          order by registered_at nulls last,player_id limit 1 for update);
      end if;
    else
      select registration_status into v_status from public.tournament_players where tournament_id=t.id and player_id=p_player_id and present;
      if found then return jsonb_build_object('status',v_status);end if;
      select case when count(*)>=coalesce(t.max_players,2*t.team_size,10) then 'waitlist' else 'confirmed' end into v_status
      from public.tournament_players where tournament_id=t.id and present and registration_status='confirmed';
      insert into public.tournament_players(tournament_id,player_id,present,registration_status,is_substitute,registered_at,deregistered_at)
      values(t.id,p_player_id,true,v_status,false,clock_timestamp(),null)
      on conflict (tournament_id,player_id) do update set present=true,registration_status=excluded.registration_status,is_substitute=false,registered_at=excluded.registered_at,deregistered_at=null;
    end if;
    -- Après tirage, seule la place libre est attribuée.
    insert into public.team_players(team_id,player_id)
    select b.id,a.player_id from public.teams b cross join public.tournament_players a
    where b.tournament_id=t.id and a.tournament_id=t.id and a.present and a.registration_status='confirmed'
    and (select count(*) from public.team_players x where x.team_id=b.id)<coalesce(t.team_size,5)
    and not exists(select from public.team_players x join public.teams y on y.id=x.team_id where y.tournament_id=t.id and x.player_id=a.player_id)
    order by a.registered_at nulls last,a.player_id,b.id limit 1;
    return jsonb_build_object('status',v_status);
  end if;

  if lower(coalesce(p_action,'join')) in ('leave','cancel','absent') then
    update public.tournament_players
    set present=false,registration_status='cancelled',is_substitute=false,deregistered_at=now()
    where tournament_id=t.id and player_id=p_player_id;
    perform public.rebalance_tournament_registration_statuses(t.id);
    return jsonb_build_object('status','absent');
  end if;

  insert into public.tournament_players(tournament_id,player_id,present,registration_status,is_substitute,registered_at,deregistered_at)
  values(t.id,p_player_id,true,'confirmed',false,now(),null)
  on conflict (tournament_id,player_id) do update
  set present=true,registration_status='confirmed',is_substitute=false,registered_at=now(),deregistered_at=null;

  perform public.rebalance_tournament_registration_statuses(t.id);
  select registration_status,coalesce(is_substitute,false) into v_status,v_is_sub
  from public.tournament_players where tournament_id=t.id and player_id=p_player_id;

  select pos into v_position from (
    select player_id,row_number() over(order by registered_at asc nulls last,player_id)::integer pos
    from public.tournament_players where tournament_id=t.id and present=true
  ) q where player_id=p_player_id;

  if v_is_sub then
    select pos into v_sub_position from (
      select player_id,row_number() over(order by registered_at asc nulls last,player_id)::integer pos
      from public.tournament_players
      where tournament_id=t.id and present=true and registration_status='confirmed' and is_substitute=true
    ) q where player_id=p_player_id;
  end if;

  return jsonb_build_object('status',v_status,'is_substitute',v_is_sub,'position',v_position,'substitute_position',v_sub_position);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_add_registered_member_to_league_session(p_tournament_id uuid, p_player_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare v_workspace uuid; v_league uuid; v_format text; v_capacity integer; v_confirmed integer; v_status text;
begin
 select workspace_id,league_id,format,max_players into v_workspace,v_league,v_format,v_capacity from public.tournaments where id=p_tournament_id and status<>'finished' for update;
 if v_workspace is null then raise exception 'Swé de Ligue introuvable ou terminé'; end if;
 if v_format<>'league' or v_league is null then raise exception 'Cette action est réservée à un Swé de Ligue'; end if;
 if not private.is_workspace_admin(v_workspace) then raise exception 'Seul l’administrateur peut ajouter manuellement un inscrit'; end if;
 if not exists(select 1 from public.players p where p.id=p_player_id and p.workspace_id=v_workspace and p.active=true and p.is_group_member=true) then raise exception 'Ce joueur n’est pas un membre actif du groupe'; end if;
 if exists(select from public.teams where tournament_id=p_tournament_id) then raise exception 'Tirage déjà effectué';end if;
 select registration_status into v_status from public.tournament_players where tournament_id=p_tournament_id and player_id=p_player_id and present;
 if found then return v_status;end if;
 select count(*) into v_confirmed from public.tournament_players where tournament_id=p_tournament_id and present=true and coalesce(registration_status,'confirmed')<>'waitlist';
 v_status:=case when v_confirmed<coalesce(v_capacity,100) then 'confirmed' else 'waitlist' end;
 insert into public.tournament_players(tournament_id,player_id,present,registration_status,registered_at) values(p_tournament_id,p_player_id,true,v_status,now()) on conflict(tournament_id,player_id) do update set present=true,registration_status=excluded.registration_status,registered_at=clock_timestamp(),deregistered_at=null;
 return v_status;
end;$function$;

CREATE OR REPLACE FUNCTION public.league_action66(tid66 uuid, act text, ids uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tournaments; link uuid; total int;
begin
 select * into t from public.tournaments where id=tid66 and format='league' and (private.is_workspace_admin(workspace_id) or (act='draw' and (private.is_workspace_operational_admin(workspace_id) or private.coorganizer_has_permission(workspace_id,'generate_teams')))) for update;
 if auth.uid() is null or t.id is null then raise exception 'Accès refusé';end if;
 if act='off' then delete from private.league_share66 where tid=t.id;return '{}'::jsonb;end if;
 if act='share' then insert into private.league_share66(tid) values(t.id) on conflict do nothing; select token into link from private.league_share66 where tid=t.id;return jsonb_build_object('token',link);end if;
 if t.status='finished' or not exists(select from public.leagues where id=t.league_id and status<>'finished') or exists(select from public.teams where tournament_id=t.id) then raise exception 'Tirage déjà effectué ou compétition terminée';end if;
 if act='draw' then
 if (select count(*) from public.tournament_players where tournament_id=t.id and present and registration_status='confirmed')<2*coalesce(t.team_size,5) then raise exception 'Il manque des joueurs confirmés';end if;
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
end $function$;

CREATE OR REPLACE FUNCTION public.league_watch66(key66 uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('title',t.name,'date',t.tournament_date,'size',t.team_size,'time',t.start_time,'capacity',t.max_players,'players',(
 select jsonb_agg(jsonb_build_object('name',p.name,'side',case when a.registration_status='waitlist' then 'Liste d’attente' when a.is_substitute and b.name is null then 'Remplaçants' else b.name end) order by a.registered_at nulls last,a.player_id)
 from public.tournament_players a join public.players p on p.id=a.player_id and p.workspace_id=t.workspace_id
 left join (select tp.player_id,tm.name from public.teams tm join public.team_players tp on tp.team_id=tm.id where tm.tournament_id=t.id) b on b.player_id=a.player_id
 where a.tournament_id=t.id and a.present))
 from private.league_share66 s join public.tournaments t on t.id=s.tid where s.token=key66 and t.format='league'
$function$;

create function private.promoted74() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.swe_organizer_notifications_v54(recipient_user_id,workspace_id,tournament_id,event_type,title,body)
 select g.user_id,t.workspace_id,t.id,'league_promoted','Ta place est confirmée !','Une place s’est libérée pour '||coalesce(t.name,'le SWÉ')||'. Tu es inscrit pour le '||to_char(t.tournament_date,'DD/MM/YYYY')||coalesce(' à '||left(t.start_time::text,5),'')||'.'
 from public.tournaments t join public.players p on p.workspace_id=t.workspace_id and p.id=new.player_id join public.global_player_profiles g on g.id=p.global_player_id
 where t.id=new.tournament_id and t.format='league' and g.user_id is not null;
 return new;
end $$;
create trigger promoted74 after update of registration_status on public.tournament_players for each row when(old.registration_status='waitlist' and new.registration_status='confirmed' and new.present) execute function private.promoted74();

create function public.league_state74(tid74 uuid,token74 uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('token',s.token,'open',t.registration_open and t.status<>'finished' and l.status<>'finished' and (t.registration_deadline is null or t.registration_deadline>now()) and not exists(select from public.matches where tournament_id=t.id and status<>'scheduled'),
 'players',(select jsonb_agg(jsonb_build_object('player_id',a.player_id,'registration_status',a.registration_status,'present',true) order by a.registered_at nulls last,a.player_id) from public.tournament_players a where a.tournament_id=t.id and a.present))
 from public.tournaments t join public.workspaces w on w.id=t.workspace_id join public.leagues l on l.id=t.league_id left join private.league_share66 s on s.tid=t.id
 where t.id=tid74 and t.format='league' and w.public_enabled and w.public_token=token74
$$;
grant execute on function public.league_state74(uuid,uuid) to anon,authenticated;
