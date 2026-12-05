begin;
do $test$
declare
  admin_id uuid:=gen_random_uuid(); token uuid:=gen_random_uuid(); ws uuid; tour uuid; player uuid; teammate uuid;
  summary jsonb; rejected boolean;
begin
  insert into auth.users(id) values(admin_id);
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  insert into public.workspaces(name,owner_user_id,public_token,public_enabled) values('Test retraits',admin_id,token,true) returning id into ws;
  insert into public.workspace_members(workspace_id,user_id,role,active) values(ws,admin_id,'admin',true) on conflict do nothing;
  insert into public.workspace_entitlements(workspace_id,third_half_enabled) values(ws,true) on conflict(workspace_id) do update set third_half_enabled=true;
  insert into public.tournaments(workspace_id,name,tournament_date,third_half_active,entry_fee_cents) values(ws,'Test apports et SP',current_date+2,true,800) returning id into tour;
  insert into public.players(workspace_id,name) values(ws,'Joueur test') returning id into player;
  insert into public.players(workspace_id,name) values(ws,'Coéquipier') returning id into teammate;
  insert into public.tournament_players(tournament_id,player_id,present,registration_status,third_half_participating,third_half_contribution_mode,third_half_contribution_item,third_half_extra_items,cooler_choice_cents,payment_preference,manual_paid_at)
    values(tour,player,true,'confirmed',true,'supplies','beers_6',array['ice','cups'],300,'online',now()),
          (tour,teammate,true,'confirmed',true,'supplies','ice','{}',0,'onsite',null);
  set local role anon;
  summary:=public.get_public_third_half_contributions_v1(token,tour);
  if (select count(*) from jsonb_array_elements(summary->'contributions') x where x->>'player_id'=player::text and (x->>'player_supplied')::boolean)<>3 then raise exception 'Missing personal supplies'; end if;
  perform public.remove_public_third_half_supply(token,tour,player,'ice');
  perform public.remove_public_third_half_supply(token,tour,player,'ice');
  summary:=public.remove_public_third_half_supply(token,tour,player,'beers_6');
  if (summary->>'money_pool_cents')::int<>300 or exists(select from jsonb_array_elements(summary->'contributions') x where x->>'player_id'=player::text and x->>'contribution_item' in ('beers_6','ice'))
     or not exists(select from jsonb_array_elements(summary->'contributions') x where x->>'player_id'=player::text and x->>'contribution_item'='cups')
     or not exists(select from jsonb_array_elements(summary->'contributions') x where x->>'player_id'=teammate::text and x->>'contribution_item'='ice') then raise exception 'Withdrawal changed another contribution'; end if;
  rejected:=false;
  begin perform public.remove_public_third_half_supply(gen_random_uuid(),tour,player,'cups');
  exception when raise_exception then rejected:=true; end;
  if not rejected then raise exception 'Unrelated tournament link accepted'; end if;
  reset role;
  set local role authenticated;
  rejected:=false;
  begin perform public.admin_entry_transfer_to_onsite(tour,player,300);
  exception when raise_exception then rejected:=true; end;
  if not rejected then raise exception 'Accepted a validated transfer'; end if;
  reset role;
  update public.tournament_players set manual_paid_at=null where tournament_id=tour and player_id=player;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  rejected:=false;
  begin perform public.admin_entry_transfer_to_onsite(tour,player,300);
  exception when raise_exception then rejected:=true; end;
  if not rejected then raise exception 'Accepted an unrelated account'; end if;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform public.admin_entry_transfer_to_onsite(tour,player,300);
  reset role;
  if not exists(select from public.tournament_players where tournament_id=tour and player_id=player and present and payment_preference='onsite'
    and manual_paid_at is null and cooler_choice_cents=300 and third_half_extra_items=array['cups']) then raise exception 'Incorrect onsite entry'; end if;
  summary:=public.get_public_third_half_contributions_v1(token,tour);
  if (summary->>'money_pool_cents')::int<>0 then raise exception 'Unreceived funds counted'; end if;
  update public.tournament_players set payment_preference='online' where tournament_id=tour and player_id=player;
  insert into public.stripe_payments(workspace_id,tournament_id,player_id,kind,amount_cents,status) values(ws,tour,player,'tournament_entry',1100,'paid');
  set local role authenticated;
  rejected:=false;
  begin perform public.admin_entry_transfer_to_onsite(tour,player,300);
  exception when raise_exception then rejected:=true; end;
  if not rejected then raise exception 'Accepted a captured card payment'; end if;
  reset role;
end $test$;
rollback;
