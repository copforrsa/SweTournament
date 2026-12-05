begin;
do $test$
declare u uuid:=gen_random_uuid(); w uuid; tok uuid:=gen_random_uuid(); t uuid; cap uuid; member uuid; returning_guest uuid; team uuid; firstguest uuid; oldrev text; response jsonb;
begin
  insert into auth.users(id) values(u);
  perform set_config('request.jwt.claim.sub',u::text,true);
  insert into public.workspaces(name,owner_user_id,public_token,public_enabled) values('QA équipe',u,tok,true) returning id into w;
  insert into public.tournaments(workspace_id,name,tournament_date,registration_deadline,short_code,registration_open,entry_fee_cents) values(w,'Essai isolé',current_date+3,now()+interval '2 days',upper(substr(replace(tok::text,'-',''),1,6)),true,800) returning id into t;
  insert into public.players(workspace_id,name,is_group_member) values(w,'Capitaine',true) returning id into cap;
  insert into public.players(workspace_id,name,is_group_member) values(w,'Membre',true) returning id into member;
  insert into public.players(workspace_id,name,is_group_member) values(w,'Invité déjà inscrit',false) returning id into returning_guest;
  insert into public.player_team_codes(workspace_id,player_id,code,enabled) values(w,cap,'991177',true);
  insert into public.tournament_players(tournament_id,player_id,payment_preference,cooler_choice_cents,manual_paid_at) values(t,member,'online',300,now()),(t,returning_guest,'online',500,null);
  team:=public.register_team_with_guest_levels(tok,t,cap,'991177','Équipe exemple','#2563eb',array[member,returning_guest],array[member,returning_guest],array['Nouvel invité'],array[6]::numeric[]);
  select id into strict firstguest from public.players where workspace_id=w and name='Nouvel invité';
  if not exists(select from public.tournament_players where tournament_id=t and player_id=firstguest and payment_preference='onsite' and manual_paid_at is null) then raise exception 'Invité sans choix SP'; end if;
  if not exists(select from public.tournament_players where tournament_id=t and player_id=member and payment_preference='online' and manual_paid_at is not null and cooler_choice_cents=300) then raise exception 'Paiement membre modifié'; end if;
  if not exists(select from public.tournament_players where tournament_id=t and player_id=returning_guest and payment_preference='online' and manual_paid_at is null and cooler_choice_cents=500) then raise exception 'Choix invité écrasé'; end if;
  if not exists(select from public.tournament_players where tournament_id=t and player_id=cap and payment_preference is null) then raise exception 'Mode capitaine forcé'; end if;
  perform public.public_set_tournament_payment_preference(tok,t,cap,'online',300);
  if not exists(select from public.tournament_players where tournament_id=t and player_id=cap and payment_preference='online' and cooler_choice_cents=300 and manual_paid_at is null) then raise exception 'Paiement capitaine incorrect'; end if;
  oldrev:=public.get_public_registration_update_v1(tok,t,null)->>'revision';
  if public.get_public_registration_update_v1(tok,t,oldrev) ? 'snapshot' then raise exception 'lecture complète répétée'; end if;
  insert into public.stripe_payments(workspace_id,tournament_id,player_id,kind,amount_cents,status) values(w,t,returning_guest,'tournament_entry',800,'paid');
  response:=public.get_public_registration_update_v1(tok,t,oldrev);
  if not exists(select from jsonb_array_elements(response->'snapshot'->'tournament_players') item where (item->>'player_id')::uuid=returning_guest and item->'online_paid'='true'::jsonb) then raise exception 'confirmation en ligne absente'; end if;
end $test$;
select 'Parcours SQL validé' as resultat;
rollback;
