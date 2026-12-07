-- One outstanding commitment per workspace player. Never published in the roster.
create table private.withdrawal_coolers (
  player_id uuid primary key references public.players(id) on delete cascade,
  commitment_id uuid not null default gen_random_uuid(),
  requested_at timestamptz not null default now(),
  requested_by uuid default auth.uid(),
  confirmed_at timestamptz,
  tournament_id uuid references public.tournaments(id) on delete set null,
  request_id uuid references public.global_player_tournament_requests(id) on delete set null
);
alter table private.withdrawal_coolers enable row level security;
revoke all on private.withdrawal_coolers from public,anon,authenticated;

create function private.admin_withdrawal_coolers(w uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.is_workspace_admin(w) then raise insufficient_privilege; end if;
  return coalesce((select jsonb_object_agg(c.player_id,jsonb_build_object(
      'confirmed_at',case when c.tournament_id is not null then c.confirmed_at end,
      'tournament',t.name,'date',t.tournament_date))
    from private.withdrawal_coolers c join public.players p on p.id=c.player_id
    left join public.tournaments t on t.id=c.tournament_id
    where p.workspace_id=w),'{}'::jsonb);
end $$;
revoke all on function private.admin_withdrawal_coolers(uuid) from public,anon;
grant execute on function private.admin_withdrawal_coolers(uuid) to authenticated;

create function public.admin_set_withdrawal_cooler_v1(p_workspace_id uuid,p_player_id uuid,p_required boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not private.is_workspace_admin(p_workspace_id) or p_required is null
    or not exists(select from public.players where id=p_player_id and workspace_id=p_workspace_id)
    then raise insufficient_privilege; end if;
  if p_required then
    insert into private.withdrawal_coolers(player_id) values(p_player_id)
    on conflict(player_id) do update set requested_at=now(),requested_by=auth.uid(),
      commitment_id=gen_random_uuid(),confirmed_at=null,tournament_id=null,request_id=null;
  else
    delete from private.withdrawal_coolers where player_id=p_player_id;
  end if;
  return private.admin_withdrawal_coolers(p_workspace_id);
end $$;
revoke all on function public.admin_set_withdrawal_cooler_v1(uuid,uuid,boolean) from public,anon;
grant execute on function public.admin_set_withdrawal_cooler_v1(uuid,uuid,boolean) to authenticated;

-- Include the admin-only flags in the existing request, without polling.
do $migration$
declare src text:=pg_get_functiondef('public.get_manager_overview_v1(uuid)'::regprocedure);
begin
  if position($mark$'billing',$mark$ in src)=0 then raise exception 'Unexpected overview'; end if;
  execute replace(src,$mark$'billing',$mark$,
    $mark$'withdrawal_coolers',private.admin_withdrawal_coolers(p_workspace_id),'billing',$mark$);
end $migration$;

-- Allow only the principal of the operation to confirm. Do not authorize a
-- captain to commit on behalf of another player. A failed write rolls it all back.
create function private.require_withdrawal_cooler(pid uuid,cid uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if current_setting('swe.cooler_consent',true) is distinct from cid::text||':'||pid::text then
    raise exception using errcode='SW412',
      message='Ce joueur doit d’abord confirmer sa glacière sur la feuille d’inscription.',
      detail=jsonb_build_object('player_id',pid,'commitment_id',cid)::text;
  end if;
end $$;
revoke all on function private.require_withdrawal_cooler(uuid,uuid) from public,anon,authenticated;

create function private.enforce_withdrawal_cooler() returns trigger
language plpgsql security definer set search_path='' as $$
declare c private.withdrawal_coolers%rowtype; was_active boolean:=false; active_now boolean:=false;
begin
  if tg_op<>'INSERT' then
    was_active:=(old.present and coalesce(old.registration_status,'') not in ('cancelled','late_withdrawal'))
      or coalesce(old.registration_status,'') in ('waitlist','payment_pending');
  end if;
  if tg_op<>'DELETE' then
    active_now:=(new.present and coalesce(new.registration_status,'') not in ('cancelled','late_withdrawal'))
      or coalesce(new.registration_status,'') in ('waitlist','payment_pending');
  end if;
  if was_active and (not active_now or old.player_id<>new.player_id or old.tournament_id<>new.tournament_id) then
    -- If the player withdraws, the next signup must ask again.
    update private.withdrawal_coolers set tournament_id=null,confirmed_at=null,request_id=null,
      commitment_id=gen_random_uuid() where player_id=old.player_id and tournament_id=old.tournament_id;
  elsif was_active then
    return null;
  end if;
  if not active_now then return null; end if;
  select * into c from private.withdrawal_coolers where player_id=new.player_id and tournament_id is null for update;
  if not found then return null; end if;
  if not exists(select from public.global_player_tournament_requests r join public.players p
      on p.global_player_id=r.global_player_id and p.workspace_id=r.workspace_id
      where r.id=c.request_id and r.tournament_id=new.tournament_id and r.status='pending' and p.id=new.player_id) then
    perform private.require_withdrawal_cooler(new.player_id,c.commitment_id);
  end if;
  update private.withdrawal_coolers set tournament_id=new.tournament_id,confirmed_at=clock_timestamp(),
    request_id=null where player_id=new.player_id;
  return null;
end $$;
revoke all on function private.enforce_withdrawal_cooler() from public,anon,authenticated;
-- AFTER avoids double checks on upserts. Ignore scores, payments and attendance edits.
create trigger check_withdrawal_cooler after insert or delete or update of present,registration_status,player_id,tournament_id
on public.tournament_players for each row execute function private.enforce_withdrawal_cooler();

create function private.check_cooler_request() returns trigger
language plpgsql security definer set search_path='' as $$
declare c private.withdrawal_coolers%rowtype;
begin
  select wc.* into c from private.withdrawal_coolers wc join public.players p on p.id=wc.player_id
    where p.workspace_id=new.workspace_id and p.global_player_id=new.global_player_id and wc.tournament_id is null
    for update of wc;
  if found then
    perform private.require_withdrawal_cooler(c.player_id,c.commitment_id);
    update private.withdrawal_coolers set request_id=new.id where player_id=c.player_id;
  end if;
  return null;
end $$;
revoke all on function private.check_cooler_request() from public,anon,authenticated;
create trigger check_cooler_request after insert or update of status on public.global_player_tournament_requests
for each row when (new.status='pending') execute function private.check_cooler_request();

-- Some team paths assign a player without inserting a registration.
create function private.check_cooler_team() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select from private.withdrawal_coolers wc join public.teams t on t.id=new.team_id
     where wc.player_id=new.player_id and wc.tournament_id is null
       and not exists(select from public.tournament_players tp where tp.tournament_id=t.tournament_id
         and tp.player_id=new.player_id and tp.present and tp.registration_status='confirmed')) then
    raise exception 'Ce joueur doit d’abord confirmer sa glacière sur la feuille d’inscription.';
  end if;
  return null;
end $$;
revoke all on function private.check_cooler_team() from public,anon,authenticated;
create trigger check_cooler_team after insert or update of player_id,team_id on public.team_players
for each row execute function private.check_cooler_team();

-- Explicit opt-in retries only. SECURITY INVOKER retains the original grants,
-- identity checks and public-link validation. No dynamic SQL or persistent token.
create function public.confirm_cooler_and_register_v1(p_operation text,p_args jsonb,p_commitment_id uuid,
    p_player_id uuid,p_confirmed boolean) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare t uuid:=(p_args->>'p_tournament_id')::uuid; token uuid:=(p_args->>'p_token')::uuid;
  pid uuid:=(p_args->>'p_player_id')::uuid; result jsonb;
  pledge integer:=coalesce((p_args->>'p_third_half_pledge_cents')::integer,0);
begin
  if p_confirmed is not true or p_commitment_id is null or p_player_id is null
    or (p_operation not in ('join_discoverable_tournament','respond_global_player_tournament_invite','request_discoverable_tournament')
      and pid is distinct from p_player_id) then raise exception 'Confirmation de la glacière requise.'; end if;
  perform set_config('swe.cooler_consent',p_commitment_id::text||':'||p_player_id::text,true);
  case p_operation
    when 'public_tournament_registration' then result:=public.public_tournament_registration(token,t,pid,'join');
    when 'public_finalize_swe_registration' then result:=public.public_finalize_swe_registration(token,t,pid,
      p_args->>'p_preference',(p_args->>'p_cooler_cents')::integer,p_args->>'p_item');
    when 'public_respond_team_invitation' then result:=public.public_respond_team_invitation(token,t,pid,true);
    when 'register_team_with_guest_levels' then
      result:=to_jsonb(public.register_team_with_guest_levels(token,t,pid,p_args->>'p_code',p_args->>'p_team_name',p_args->>'p_team_color',
        array(select jsonb_array_elements_text(p_args->'p_player_ids')::uuid),
        array(select jsonb_array_elements_text(p_args->'p_confirmed_player_ids')::uuid),
        array(select jsonb_array_elements_text(p_args->'p_guest_names')),
        array(select jsonb_array_elements_text(p_args->'p_levels')::numeric)));
    when 'join_discoverable_tournament' then result:=public.join_discoverable_tournament(t,pledge);
    when 'request_discoverable_tournament' then result:=public.request_discoverable_tournament(t,p_args->>'p_message',pledge);
    when 'respond_global_player_tournament_invite' then
      result:=public.respond_global_player_tournament_invite((p_args->>'p_invite_id')::uuid,true);
    else raise exception 'Inscription non reconnue.';
  end case;
  perform set_config('swe.cooler_consent','',true);
  return result;
end $$;
revoke all on function public.confirm_cooler_and_register_v1(text,jsonb,uuid,uuid,boolean) from public;
grant execute on function public.confirm_cooler_and_register_v1(text,jsonb,uuid,uuid,boolean) to anon,authenticated;
notify pgrst,'reload schema';
