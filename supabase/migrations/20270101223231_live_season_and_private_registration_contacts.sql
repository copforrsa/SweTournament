-- Declarations are unverified contact details, never a proof of account ownership.
create table private.registration_contact_declarations_v1 (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null check (char_length(email) between 5 and 254),
  phone text not null check (char_length(phone) between 8 and 32),
  declared_at timestamptz not null default now(),
  primary key (tournament_id,player_id)
);
alter table private.registration_contact_declarations_v1 enable row level security;
revoke all on private.registration_contact_declarations_v1 from public, anon, authenticated;
create index registration_contact_declarations_workspace_player_v1 on private.registration_contact_declarations_v1(workspace_id,player_id,declared_at desc);

create or replace function public.declare_tournament_registration_contact_v1(p_token uuid,p_tournament_id uuid,p_player_id uuid,p_email text,p_phone text,p_phone_confirmed boolean)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare wid uuid; e text:=lower(btrim(coalesce(p_email,''))); ph text:=btrim(coalesce(p_phone,'')); digits text;
begin
  if p_phone_confirmed is distinct from true then raise exception 'Confirme que ce numéro est bien le tien.'; end if;
  if char_length(e) not between 5 and 254 or e !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Adresse email invalide.'; end if;
  digits:=regexp_replace(ph,'[^0-9]','','g');
  if char_length(ph)>32 or ph !~ '^[+0-9(). -]+$' or char_length(digits) not between 8 and 15 then raise exception 'Numéro de téléphone invalide.'; end if;
  select t.workspace_id into wid from public.tournaments t join public.workspaces w on w.id=t.workspace_id
  join public.players p on p.workspace_id=w.id and p.id=p_player_id and p.active
  where t.id=p_tournament_id and w.public_token=p_token and w.public_enabled and t.registration_open and t.status<>'finished'
    and t.registration_deadline>now();
  if not found then raise exception 'Inscription indisponible.' using errcode='42501';end if;
  insert into private.registration_contact_declarations_v1(tournament_id,player_id,workspace_id,email,phone)
    values(p_tournament_id,p_player_id,wid,e,ph)
    on conflict(tournament_id,player_id) do update set email=excluded.email,phone=excluded.phone,declared_at=now();
  return jsonb_build_object('saved',true);
end $$;
revoke all on function public.declare_tournament_registration_contact_v1(uuid,uuid,uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.declare_tournament_registration_contact_v1(uuid,uuid,uuid,text,text,boolean) to anon,authenticated;

create or replace function private.admin_registration_contact_v1(p_workspace_id uuid,p_player_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare r record;
begin
 if auth.uid() is null or not private.is_workspace_admin(p_workspace_id) then raise exception 'Accès administrateur requis' using errcode='42501';end if;
 select d.email,d.phone,d.declared_at,t.name as tournament_name,
   case when nullif(regexp_replace(coalesce(c.phone_number,''),'[^0-9]','','g'),'') is null then 'unknown'
        when right(regexp_replace(c.phone_number,'[^0-9]','','g'),9)=right(regexp_replace(d.phone,'[^0-9]','','g'),9) then 'match' else 'different' end as phone_match
 into r from private.registration_contact_declarations_v1 d join public.tournaments t on t.id=d.tournament_id and t.workspace_id=d.workspace_id
 join public.tournament_players tp on tp.tournament_id=d.tournament_id and tp.player_id=d.player_id and tp.present and tp.registration_status in ('confirmed','waitlist')
 left join public.player_private_contacts c on c.player_id=d.player_id and c.workspace_id=d.workspace_id
 where d.workspace_id=p_workspace_id and d.player_id=p_player_id order by d.declared_at desc limit 1;
 if not found then return null; end if;
 return to_jsonb(r);
end $$;
revoke all on function private.admin_registration_contact_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function private.admin_registration_contact_v1(uuid,uuid) to authenticated;
create or replace function public.admin_registration_contact_v1(p_workspace_id uuid,p_player_id uuid)
returns jsonb language sql stable set search_path to '' as $$ select private.admin_registration_contact_v1(p_workspace_id,p_player_id) $$;
revoke all on function public.admin_registration_contact_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.admin_registration_contact_v1(uuid,uuid) to authenticated;

-- The season id is public tournament metadata; rankings remain in the authenticated player RPC.
CREATE OR REPLACE FUNCTION public.get_public_live_tournament_v1(p_token uuid, p_tournament_id uuid, p_revision text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tour public.tournaments;
  review_enabled boolean;
  mvp_enabled boolean;
  snapshot jsonb;
  revision text;
begin
  select t.* into tour from public.tournaments t join public.workspaces w on w.id=t.workspace_id
    where t.id=p_tournament_id and w.public_enabled and w.public_token=p_token;
  if not found then return null; end if;
  review_enabled:=public.team_review_entitled(tour.workspace_id);
  select coalesce(e.player_ratings_enabled,false) and coalesce(e.top_player_enabled,false) into mvp_enabled from public.workspace_entitlements e where e.workspace_id=tour.workspace_id;
  mvp_enabled:=coalesce(mvp_enabled,false);
  if review_enabled and tour.team_review_status='pending' and not tour.draw_room_first_enabled then
    perform public.finalize_tournament_team_review(tour.id);
    select * into tour from public.tournaments where id=p_tournament_id;
  end if;
  with visible_teams as materialized (
    select t.* from public.teams t where t.tournament_id=tour.id and tour.teams_published_at is not null
  ), members as materialized (
    select r.* from public.team_players r join visible_teams t on t.id=r.team_id
  ), team_stats as (
    select t.id,t.tournament_id,t.name,t.color,t.created_at,count(r.player_id) as members,
      coalesce(avg(case when p.is_group_member=false then 2.5 else coalesce(r.rating_at_join,public.get_effective_player_rating(p.id)) end),0) as score,
      (private.team_coorganizer_rating_summary(t.id)->>'score')::numeric as coorg_team_score
    from visible_teams t left join members r on r.team_id=t.id left join public.players p on p.id=r.player_id
    group by t.id,t.tournament_id,t.name,t.color,t.created_at
  ), games as materialized (
    select m.id,m.tournament_id,m.home_team_id,m.away_team_id,m.match_order,m.status,m.home_score,m.away_score,
      m.started_at,m.finished_at,m.pitch,m.round_label,m.rotation_role,m.tie_break_winner_team_id,m.tie_break_method_used,m.king_custom_match,m.competition_type,m.format_stage,m.format_slot,m.rating_version,m.rating_actions,m.home_goalkeeper_id,m.away_goalkeeper_id
    from public.matches m where m.tournament_id=tour.id and tour.teams_published_at is not null
  ), events as materialized (
    select g.id,g.match_id,g.team_id,g.scorer_player_id,g.assister_player_id,g.is_own_goal,g.created_at
    from public.goals g join games m on m.id=g.match_id
  ), assignments as materialized (
    select a.match_id,a.player_id,a.team_id from public.match_player_assignments a join games m on m.id=a.match_id
    where mvp_enabled and (m.status='finished' or (tour.status='finished' and tour.tournament_date=date '2026-08-30' and m.home_score+m.away_score>0 and (select count(*) from events g where g.match_id=m.id)=m.home_score+m.away_score)) and a.team_id in(m.home_team_id,m.away_team_id)
  ), registered as materialized (
    select r.tournament_id,r.player_id,r.present,r.is_substitute,r.registration_status from public.tournament_players r where r.tournament_id=tour.id
  ), displayed_players as (
    select player_id from members union select player_id from registered
    union select scorer_player_id from events union select assister_player_id from events union select player_id from assignments
  )
  select jsonb_build_object(
    'mvp_enabled',mvp_enabled,
    'match_player_assignments',coalesce((select jsonb_agg(to_jsonb(a) order by a.match_id,a.player_id,a.team_id) from assignments a),'[]'::jsonb),
    'tournaments',jsonb_build_array(jsonb_build_object('id',tour.id,'name',tour.name,'status',tour.status,'format',tour.format,
      'season_id',tour.season_id,'rating_version',tour.rating_version,'tournament_date',tour.tournament_date,'rotation_mode',tour.rotation_mode,'king_pitch_id',tour.king_pitch_id,'teams_published_at',tour.teams_published_at,'rotation_state',case when tour.teams_published_at is not null then tour.rotation_state else null end)),
    'teams',coalesce((select jsonb_agg(jsonb_build_object('id',id,'tournament_id',tournament_id,'name',name,'color',color,
      'team_score',round(score,2),'coorg_team_score',coorg_team_score,'mention',case when members=0 then 'À composer'
        when score>=4.25 then 'Excellent' when score>=3.50 then 'Très solide' when score>=2.75 then 'Solide'
        when score>=2.00 then 'Équilibrée' else 'À renforcer' end) order by created_at,id) from team_stats),'[]'::jsonb),
    'team_players',coalesce((select jsonb_agg(jsonb_build_object('team_id',r.team_id,'player_id',r.player_id) order by r.team_id,r.player_id) from members r),'[]'::jsonb),
    'players',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'is_group_member',p.is_group_member) order by p.id)
      from public.players p join displayed_players x on x.player_id=p.id where p.workspace_id=tour.workspace_id),'[]'::jsonb),
    'tournament_players',coalesce((select jsonb_agg(to_jsonb(r) order by r.player_id) from registered r),'[]'::jsonb),
    'matches',coalesce((select jsonb_agg(to_jsonb(m) order by m.match_order,m.id) from games m),'[]'::jsonb),
    'goals',coalesce((select jsonb_agg(to_jsonb(g) order by g.created_at,g.id) from events g),'[]'::jsonb)
  ) into snapshot;
  revision:=md5(snapshot::text);
  if revision=p_revision then return jsonb_build_object('revision',revision); end if;
  return jsonb_build_object('revision',revision,'snapshot',snapshot);
end;
$function$;
