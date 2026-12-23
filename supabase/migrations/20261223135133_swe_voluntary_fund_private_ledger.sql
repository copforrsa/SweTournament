-- Participation volontaire : caisse distincte des inscriptions et anciennes cagnottes.
create table public.swe_fund_delegates (
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 granted_by uuid references auth.users(id) on delete set null default auth.uid(),
 granted_at timestamptz not null default now(), primary key(workspace_id,user_id)
);
create table public.swe_fund_settings (
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 season_id uuid not null references public.seasons(id) on delete cascade,
 starts_on date not null, tournament_cents integer check(tournament_cents between 0 and 100000),
 pack_cents integer check(pack_cents between 0 and 1000000),
 updated_at timestamptz not null default now(), primary key(workspace_id,season_id)
);
create table public.swe_fund_entries (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete restrict,
 season_id uuid not null references public.seasons(id) on delete restrict,
 tournament_id uuid references public.tournaments(id) on delete restrict,
 player_id uuid references public.players(id) on delete restrict,
 kind text not null check(kind in ('tournament','pack','expense')),
 category text check(category in ('cooler','health','prize')),
 amount_cents integer not null check(amount_cents between 1 and 1000000),
 method text check(method in ('cash','transfer','other')),
 note text not null default '' check(char_length(note)<=250),
 occurred_on date not null default (now() at time zone 'America/Martinique')::date,
 recorded_by uuid references auth.users(id) on delete set null default auth.uid(),
 created_at timestamptz not null default now(),
 voided_at timestamptz, voided_by uuid references auth.users(id) on delete set null,
 void_reason text check(char_length(void_reason)<=250),
 check ((kind='tournament' and tournament_id is not null and player_id is not null and category is null and method is not null)
 or (kind='pack' and tournament_id is null and player_id is not null and category is null and method is not null)
 or (kind='expense' and player_id is null and category is not null and nullif(btrim(note),'') is not null)),
 check((voided_at is null and voided_by is null and void_reason is null) or (voided_at is not null and nullif(btrim(void_reason),'') is not null))
);
create unique index swe_fund_active_player_receipt on public.swe_fund_entries(workspace_id,season_id,tournament_id,player_id,kind) nulls not distinct where kind in ('tournament','pack') and voided_at is null;
create index swe_fund_entries_scope on public.swe_fund_entries(workspace_id,season_id,tournament_id);
create table public.swe_fund_budgets (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete restrict,
 season_id uuid not null references public.seasons(id) on delete restrict,
 tournament_id uuid references public.tournaments(id) on delete restrict,
 cooler_cents integer not null default 0 check(cooler_cents between 0 and 10000000),
 health_cents integer not null default 0 check(health_cents between 0 and 10000000),
 prize_cents integer not null default 0 check(prize_cents between 0 and 10000000),
 updated_by uuid references auth.users(id) on delete set null default auth.uid(), updated_at timestamptz not null default now(),
 unique nulls not distinct(workspace_id,season_id,tournament_id)
);
create or replace function private.swe_fund_eligible(w uuid,u uuid) returns boolean language sql stable security definer set search_path='' as $$
 select u is not null and (
  exists(select 1 from public.workspace_members m where m.workspace_id=w and m.user_id=u and m.active)
  or (not exists(select 1 from public.workspace_members m where m.workspace_id=w and m.user_id=u and not m.active)
   and exists(select 1 from public.players p join public.global_player_profiles g on g.id=p.global_player_id
    where p.workspace_id=w and p.active and p.is_group_member and g.user_id=u))
 ) and exists(select 1 from auth.users a where a.id=u and a.deleted_at is null and (a.banned_until is null or a.banned_until<now()))
$$;
create or replace function private.swe_fund_manage(w uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (private.is_workspace_admin(w) or
 (private.swe_fund_eligible(w,auth.uid()) and exists(select 1 from public.swe_fund_delegates d where d.workspace_id=w and d.user_id=auth.uid())))
$$;
create or replace function private.swe_fund_grant_ok(w uuid,u uuid) returns boolean language sql stable security definer set search_path='' as $$
 select private.is_workspace_admin(w) and private.swe_fund_eligible(w,u)
$$;
revoke all on function private.swe_fund_eligible(uuid,uuid) from public,anon,authenticated;
revoke all on function private.swe_fund_manage(uuid), private.swe_fund_grant_ok(uuid,uuid) from public,anon;
grant execute on function private.swe_fund_manage(uuid), private.swe_fund_grant_ok(uuid,uuid) to authenticated;
alter table public.swe_fund_delegates enable row level security;
alter table public.swe_fund_settings enable row level security;
alter table public.swe_fund_entries enable row level security;
alter table public.swe_fund_budgets enable row level security;
revoke all on public.swe_fund_delegates,public.swe_fund_settings,public.swe_fund_entries,public.swe_fund_budgets from public,anon,authenticated;
grant select,insert,delete on public.swe_fund_delegates to authenticated;
grant select,insert,update on public.swe_fund_settings,public.swe_fund_budgets to authenticated;
grant select,insert on public.swe_fund_entries to authenticated;
grant update(voided_at,voided_by,void_reason) on public.swe_fund_entries to authenticated;
create policy swe_fund_delegates_read on public.swe_fund_delegates for select to authenticated using(private.is_workspace_admin(workspace_id) or user_id=auth.uid());
create policy swe_fund_delegates_grant on public.swe_fund_delegates for insert to authenticated with check(private.swe_fund_grant_ok(workspace_id,user_id) and granted_by=auth.uid());
create policy swe_fund_delegates_revoke on public.swe_fund_delegates for delete to authenticated using(private.is_workspace_admin(workspace_id));
create policy swe_fund_settings_read on public.swe_fund_settings for select to authenticated using(private.swe_fund_manage(workspace_id));
create policy swe_fund_settings_write on public.swe_fund_settings for all to authenticated using(private.is_workspace_admin(workspace_id)) with check(private.is_workspace_admin(workspace_id));
create policy swe_fund_entries_read on public.swe_fund_entries for select to authenticated using(private.swe_fund_manage(workspace_id));
create policy swe_fund_entries_add on public.swe_fund_entries for insert to authenticated with check(private.swe_fund_manage(workspace_id) and recorded_by=auth.uid() and voided_at is null);
create policy swe_fund_entries_void on public.swe_fund_entries for update to authenticated using(private.swe_fund_manage(workspace_id) and voided_at is null) with check(private.swe_fund_manage(workspace_id) and voided_at is not null and voided_by=auth.uid());
create policy swe_fund_budgets_read on public.swe_fund_budgets for select to authenticated using(private.swe_fund_manage(workspace_id));
create policy swe_fund_budgets_write on public.swe_fund_budgets for all to authenticated using(private.swe_fund_manage(workspace_id)) with check(private.swe_fund_manage(workspace_id) and updated_by=auth.uid());

create or replace function private.swe_fund_scope_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare s record; t record; available bigint; reserved bigint;
begin
 -- Serialize bookkeeping changes in each season; no cross-group or cross-season records.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.workspace_id::text||new.season_id::text,0));
 select starts_on,ends_on into s from public.seasons where id=new.season_id and workspace_id=new.workspace_id;
 if not found then raise exception 'Saison étrangère à ce groupe.';end if;
 if tg_table_name='swe_fund_settings' then
  if new.starts_on not between s.starts_on and s.ends_on then raise exception 'Date de début hors saison.';end if;
  if tg_op='UPDATE' and (new.workspace_id,new.season_id) is distinct from (old.workspace_id,old.season_id) then raise exception 'Groupe/saison immuables.';end if;
  new.updated_at:=now();return new;
 end if;
 if new.tournament_id is not null then
  select tournament_date into t from public.tournaments where id=new.tournament_id and workspace_id=new.workspace_id and season_id=new.season_id and format<>'league';
  if not found then raise exception 'Tournoi étranger à cette saison.';end if;
  if exists(select 1 from public.swe_fund_settings x where x.workspace_id=new.workspace_id and x.season_id=new.season_id and t.tournament_date<x.starts_on) then raise exception 'Tournoi antérieur à la période de participation.';end if;
 end if;
 if tg_table_name='swe_fund_entries' then
  if new.player_id is not null and not exists(select 1 from public.players p where p.id=new.player_id and p.workspace_id=new.workspace_id and p.is_group_member) then raise exception 'Sélectionne un membre du groupe.';end if;
  if tg_op='UPDATE' then
   if old.voided_at is not null or new.voided_at is null then raise exception 'Écriture déjà annulée.';end if;
   if old.kind in ('tournament','pack') then
    select coalesce(sum(amount_cents),0) into available from public.swe_fund_entries where workspace_id=new.workspace_id and season_id=new.season_id and tournament_id is not distinct from new.tournament_id and kind in ('tournament','pack') and voided_at is null and id<>old.id;
    select coalesce(sum(cooler_cents+health_cents+prize_cents),0) into reserved from public.swe_fund_budgets where workspace_id=new.workspace_id and season_id=new.season_id and tournament_id is not distinct from new.tournament_id;
    if reserved>available then raise exception 'Réduis d’abord la répartition prévue pour pouvoir annuler cet encaissement.';end if;
   end if;
   new.voided_at:=now();
  end if;
 else
  if tg_op='UPDATE' and (new.workspace_id,new.season_id,new.tournament_id) is distinct from (old.workspace_id,old.season_id,old.tournament_id) then raise exception 'Période de répartition immuable.';end if;
  select coalesce(sum(amount_cents),0) into available from public.swe_fund_entries where workspace_id=new.workspace_id and season_id=new.season_id and tournament_id is not distinct from new.tournament_id and kind in ('tournament','pack') and voided_at is null;
  if new.cooler_cents+new.health_cents+new.prize_cents>available then raise exception 'La répartition dépasse la somme réellement encaissée.';end if;
  new.updated_at:=now();
 end if;
 return new;
end $$;
revoke all on function private.swe_fund_scope_guard() from public,anon,authenticated;
create trigger swe_fund_settings_guard before insert or update on public.swe_fund_settings for each row execute function private.swe_fund_scope_guard();
create trigger swe_fund_entries_guard before insert or update on public.swe_fund_entries for each row execute function private.swe_fund_scope_guard();
create trigger swe_fund_budgets_guard before insert or update on public.swe_fund_budgets for each row execute function private.swe_fund_scope_guard();

-- Narrow catalog RPC: delegated linked players need not be promoted to co-organizers.
create or replace function private.swe_fund_groups_impl() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',w.id,'name',w.name,'admin',private.is_workspace_admin(w.id)) order by w.name),'[]'::jsonb)
 from public.workspaces w where auth.uid() is not null and private.swe_fund_manage(w.id)
$$;
create or replace function private.swe_fund_catalog_impl(w uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; admin boolean;
begin
 if auth.uid() is null or not private.swe_fund_manage(w) then raise insufficient_privilege;end if;
 admin:=private.is_workspace_admin(w);
 select jsonb_build_object(
 'admin',admin,
 'seasons',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'starts_on',s.starts_on,'ends_on',s.ends_on,'is_active',s.is_active) order by s.starts_on desc) from public.seasons s where s.workspace_id=w),'[]'::jsonb),
 'players',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'active',p.active) order by p.name) from public.players p where p.workspace_id=w and p.is_group_member),'[]'::jsonb),
 'tournaments',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'date',t.tournament_date,'season_id',t.season_id,'status',t.status,
 'participants',coalesce((select jsonb_agg(tp.player_id) from public.tournament_players tp where tp.tournament_id=t.id and tp.deregistered_at is null and (tp.present or (tp.registration_status='confirmed' and not tp.is_substitute))),'[]'::jsonb)) order by t.tournament_date desc) from public.tournaments t where t.workspace_id=w and t.season_id is not null and t.format<>'league'),'[]'::jsonb),
 'candidates',case when admin then coalesce((select jsonb_agg(jsonb_build_object('user_id',q.uid,'name',q.name) order by q.name) from (
 select distinct on(uid) uid,name from (
 select g.user_id uid,p.name,1 priority from public.players p join public.global_player_profiles g on g.id=p.global_player_id where p.workspace_id=w and p.active and p.is_group_member
 union all select m.user_id,coalesce(p.name,g.display_name,'Co-gestionnaire'),2 from public.workspace_members m left join public.players p on p.id=m.linked_player_id left join public.global_player_profiles g on g.user_id=m.user_id where m.workspace_id=w and m.active and m.role='coorganizer'
 ) x where uid is not null and private.swe_fund_eligible(w,uid) order by uid,priority,name
 ) q),'[]'::jsonb) else '[]'::jsonb end
 ) into result;
 return result;
end $$;
revoke all on function private.swe_fund_groups_impl(),private.swe_fund_catalog_impl(uuid) from public,anon;
grant execute on function private.swe_fund_groups_impl(),private.swe_fund_catalog_impl(uuid) to authenticated;
create or replace function public.swe_fund_groups() returns jsonb language sql stable security invoker set search_path='' as $$select private.swe_fund_groups_impl()$$;
create or replace function public.swe_fund_catalog(p_workspace uuid) returns jsonb language sql stable security invoker set search_path='' as $$select private.swe_fund_catalog_impl(p_workspace)$$;
revoke all on function public.swe_fund_groups(),public.swe_fund_catalog(uuid) from public,anon;
grant execute on function public.swe_fund_groups(),public.swe_fund_catalog(uuid) to authenticated;
