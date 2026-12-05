-- Run against the application schema in a disposable transaction.
begin;
do $test$
declare
  ws uuid; tok uuid:=gen_random_uuid(); tour uuid; player uuid; account uuid:=gen_random_uuid(); summary jsonb; msg text;
begin
  insert into auth.users(id) values(account);
  perform set_config('request.jwt.claim.sub',account::text,true);
  insert into public.workspaces(name,owner_user_id,public_token,public_enabled) values('Test apports',account,tok,true) returning id into ws;
  insert into public.workspace_entitlements(workspace_id,third_half_enabled) values(ws,true)
    on conflict(workspace_id) do update set third_half_enabled=true;
  insert into public.tournaments(workspace_id,name,tournament_date,third_half_active) values(ws,'Test glacière',current_date+2,true) returning id into tour;
  insert into public.players(workspace_id,name) values(ws,'Joueur test') returning id into player;
  insert into public.tournament_players(tournament_id,player_id,present,registration_status,third_half_participating,third_half_contribution_mode,third_half_pledge_cents,cooler_choice_cents,manual_paid_at)
    values(tour,player,true,'confirmed',true,'supplies',0,300,now());
  update public.tournament_players set third_half_contribution_item='beers_6' where tournament_id=tour and player_id=player;
  set local role anon;
  perform public.add_public_third_half_supply(tok,tour,player,'beers_6');
  perform public.add_public_third_half_supply(tok,tour,player,'ice');
  summary:=public.add_public_third_half_supply(tok,tour,player,'ice');
  if (summary->>'money_pool_cents')::int<>300 or
    (select count(*) from jsonb_array_elements(summary->'contributions') a where a->>'contribution_mode'='supplies')<>2 or
    not exists(select from jsonb_array_elements(summary->'contributions') a where a->>'contribution_item'='ice') then
    raise exception 'Unexpected items or cash after retry';
  end if;
  begin
    perform public.add_public_third_half_supply(gen_random_uuid(),tour,player,'cups');
  exception when raise_exception then msg:=sqlerrm; end;
  if msg is null then raise exception 'An unrelated public link was accepted'; end if;
  reset role;
  update public.tournament_players set present=false,registration_status='cancelled' where tournament_id=tour and player_id=player;
  if exists(select from public.tournament_players where tournament_id=tour and cardinality(third_half_extra_items)>0) then raise exception 'Cancelled extra retained'; end if;
  msg:=null;
  begin
    perform public.add_public_third_half_supply(tok,tour,player,'cups');
  exception when raise_exception then msg:=sqlerrm; end;
  if msg is null then raise exception 'A cancelled registration was accepted'; end if;
end $test$;
rollback;
