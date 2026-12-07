begin;
do $test$
declare
  a uuid:=gen_random_uuid(); co uuid:=gen_random_uuid(); w uuid; tok uuid:=gen_random_uuid();
  t uuid; prior uuid; pid uuid; cap uuid; cid uuid; info text; args jsonb; r jsonb;
begin
  insert into auth.users(id) values(a),(co);
  perform set_config('request.jwt.claim.sub',a::text,true);
  insert into public.workspaces(name,owner_user_id,public_token,public_enabled) values('QA glacière',a,tok,true) returning id into w;
  insert into public.workspace_members(workspace_id,user_id,role,active) values(w,a,'admin',true),(w,co,'coorganizer',true) on conflict do nothing;
  insert into public.tournaments(workspace_id,name,tournament_date,registration_deadline,short_code,registration_open,entry_fee_cents)
    values(w,'Prochain Swé',current_date+3,now()+interval '2 days',upper(substr(tok::text,1,6)),true,800) returning id into t;
  insert into public.tournaments(workspace_id,name,tournament_date,registration_deadline,short_code,registration_open)
    values(w,'Ancien Swé',current_date-1,now()-interval '2 days',upper(substr(a::text,1,6)),false) returning id into prior;
  insert into public.players(workspace_id,name,is_group_member) values(w,'Test joueur',true) returning id into pid;
  insert into public.players(workspace_id,name,is_group_member) values(w,'Capitaine',true) returning id into cap;
  insert into public.player_team_codes(workspace_id,player_id,code,enabled) values(w,cap,'991177',true);
  insert into public.tournament_players(tournament_id,player_id,present,registration_status) values(prior,pid,true,'confirmed');
  set local role authenticated;
  r:=public.admin_set_withdrawal_cooler_v1(w,pid,true);
  if not (r ? pid::text) or r->pid::text->>'confirmed_at' is not null then raise exception 'Missing flag'; end if;
  perform set_config('request.jwt.claim.sub',co::text,true);
  if public.get_manager_overview_v1(w) ? 'withdrawal_coolers' then raise exception 'Coorg read'; end if;
  begin
    perform public.admin_set_withdrawal_cooler_v1(w,pid,false);
    raise exception 'Coorg write';
  exception when insufficient_privilege then null; end;
  reset role;
  update public.tournament_players set registration_status='confirmed' where tournament_id=prior and player_id=pid;
  begin
    insert into public.tournament_players(tournament_id,player_id,present,registration_status) values(t,pid,false,'waitlist');
    raise exception 'Waitlist bypass';
  exception when sqlstate 'SW412' then null; end;
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  begin
    perform public.admin_set_withdrawal_cooler_v1(w,pid,false);
    raise exception 'Anon write';
  exception when insufficient_privilege then null; end;
  args:=jsonb_build_object('p_token',tok,'p_tournament_id',t,'p_player_id',pid,'p_preference','onsite','p_cooler_cents',0,'p_item',null);
  begin
    perform public.public_tournament_registration(tok,t,pid,'join');
    raise exception 'Registration bypass';
  exception when sqlstate 'SW412' then get stacked diagnostics info=pg_exception_detail; end;
  cid:=(info::jsonb->>'commitment_id')::uuid;
  begin
    perform public.confirm_cooler_and_register_v1('public_tournament_registration',args,cid,pid,false);
    raise exception 'Unchecked';
  exception when raise_exception then if sqlerrm='Unchecked' then raise; end if; end;
  begin
    perform public.register_team_with_guest_levels(tok,t,cap,'991177','Équipe exemple','#2563eb',array[pid],array[pid],array[]::text[],array[]::numeric[]);
    raise exception 'Captain bypass';
  exception when raise_exception or sqlstate 'SW412' then if sqlerrm not like '%glacière%' then raise; end if; end;
  reset role;
  if exists(select from public.tournament_players where tournament_id=t) or exists(select from public.teams where tournament_id=t) then raise exception 'Partial write'; end if;
  set local role anon;
  r:=public.confirm_cooler_and_register_v1('public_finalize_swe_registration',args,cid,pid,true);
  if r->>'status' is distinct from 'confirmed' then raise exception 'Confirmation %',r; end if;
  reset role;
  perform set_config('request.jwt.claim.sub',a::text,true);
  set local role authenticated;
  r:=public.get_manager_overview_v1(w)->'withdrawal_coolers'->pid::text;
  if r->>'confirmed_at' is null or r->>'tournament' is distinct from 'Prochain Swé' then raise exception 'Missing proof %',r; end if;
  perform public.public_tournament_registration(tok,t,pid,'leave');
  begin
    perform public.confirm_cooler_and_register_v1('public_tournament_registration',args,cid,pid,true);
    raise exception 'Stale consent';
  exception when sqlstate 'SW412' then get stacked diagnostics info=pg_exception_detail; end;
  perform public.confirm_cooler_and_register_v1('public_tournament_registration',args,(info::jsonb->>'commitment_id')::uuid,pid,true);
  perform public.public_tournament_registration(tok,t,pid,'leave');
  perform public.admin_set_withdrawal_cooler_v1(w,pid,false);
  perform public.public_tournament_registration(tok,t,pid,'join');
  reset role;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.admin_set_withdrawal_cooler_v1(w,cap,true);
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  begin
    perform public.register_team_with_guest_levels(tok,t,cap,'991177','Équipe exemple','#2563eb',array[pid],array[pid],array[]::text[],array[]::numeric[]);
    raise exception 'Captain registration bypass';
  exception when sqlstate 'SW412' then get stacked diagnostics info=pg_exception_detail; end;
  args:=args||jsonb_build_object('p_player_id',cap,'p_code','991177','p_team_name','Équipe exemple','p_team_color','#2563eb',
    'p_player_ids',array[pid],'p_confirmed_player_ids',array[pid],'p_guest_names',array[]::text[],'p_levels',array[]::numeric[]);
  perform public.confirm_cooler_and_register_v1('register_team_with_guest_levels',args,(info::jsonb->>'commitment_id')::uuid,cap,true);
  reset role;
  if not exists(select from private.withdrawal_coolers where player_id=cap and tournament_id=t and confirmed_at is not null) then raise exception 'Captain proof'; end if;
  if not exists(select from public.tournament_players where player_id=pid and tournament_id=prior and present and registration_status='confirmed') then raise exception 'History changed'; end if;
end $test$;
rollback;
