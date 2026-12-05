begin;
do $test$
declare
  admin_id uuid:=gen_random_uuid(); token uuid:=gen_random_uuid();
  ws uuid; tour uuid; player uuid; receipt uuid; sheet jsonb;
begin
  insert into auth.users(id) values(admin_id);
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  insert into public.workspaces(name,owner_user_id,public_token,public_enabled)
    values('Essai glacière',admin_id,token,true) returning id into ws;
  insert into public.workspace_members(workspace_id,user_id,role,active) values(ws,admin_id,'admin',true) on conflict do nothing;
  insert into public.tournaments(workspace_id,name,tournament_date,registration_deadline,short_code,registration_open,entry_fee_cents,third_half_active,admin_payment_link_enabled,admin_payment_provider,admin_payment_link)
    values(ws,'Essai sans encaissement',current_date+2,now()+interval '1 day',upper(substr(replace(token::text,'-',''),1,6)),true,800,true,true,'Revolut','https://revolut.me/qa') returning id into tour;
  insert into public.players(workspace_id,name,is_group_member) values(ws,'Joueur essai',true) returning id into player;
  insert into public.tournament_players(tournament_id,player_id,present,payment_preference) values(tour,player,true,'onsite');
  execute 'set local role anon';
  perform public.request_cooler_extra(token,tour,player,500);
  perform public.request_cooler_extra(token,tour,player,500);
  sheet:=public.get_public_third_half_contributions_v1(token,tour);
  if jsonb_array_length(sheet->'cooler_pending')<>1 or (sheet->>'money_pool_cents')::int<>0 then
    raise exception 'Déclaration dupliquée ou déjà encaissée';
  end if;
  execute 'reset role';
  execute 'set local role authenticated';
  select id into strict receipt from public.admin_cooler_extras(tour) where player_id=player and cents=500 and status='pending';
  perform public.review_cooler_extra(receipt,true);
  if not exists (select from public.admin_cooler_extras(tour) where id=receipt and status='confirmed') then raise exception 'Validation absente'; end if;
  execute 'reset role';
  sheet:=public.get_public_third_half_contributions_v1(token,tour);
  if jsonb_array_length(sheet->'cooler_pending')<>0 or (sheet->>'money_pool_cents')::int<>500 or (sheet->'contributions'->0->>'confirmed_cents')::int<>500 then
    raise exception 'Le montant validé doit être compté une fois';
  end if;
  if not exists (select from public.tournament_players where tournament_id=tour and player_id=player and payment_preference='onsite' and manual_paid_at is null) then
    raise exception 'La validation de la glacière a modifié le règlement du tournoi';
  end if;
end $test$;
select 'Déclaration, contrôle admin et cumul vérifiés' as resultat;
rollback;
