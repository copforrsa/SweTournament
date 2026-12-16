-- Save a payment preference only, never mark a transfer as settled.
create or replace function public.friday_choices56(p_token uuid,p_tournament uuid,p_host uuid,p_guests uuid[],p_mode text,p_extra integer,p_fee integer,p_link text)
returns boolean language plpgsql security definer set search_path='' as $$
declare r record; seen integer:=0;
begin
 if p_mode is null or p_mode not in ('online','onsite') or p_extra is null or p_extra<0 or p_fee<=0 or p_guests is null or cardinality(p_guests)>5 then raise exception 'Choix invalide'; end if;
 perform 1 from public.tournaments t join public.workspaces w on w.id=t.workspace_id
 where w.public_enabled and w.public_token=p_token and t.id=p_tournament and t.registration_open and t.status<>'finished'
 and t.admin_payment_link_enabled and t.admin_payment_provider='Revolut' and t.admin_payment_link=p_link and t.entry_fee_cents=p_fee
 and t.tournament_date>=(now() at time zone 'America/Martinique')::date for share of t;
 if not found then raise exception 'Tournoi ou tarif modifié. Actualise la feuille.'; end if;
 for r in select * from public.tournament_players where tournament_id=p_tournament and (player_id=p_host or player_id=any(p_guests)) order by player_id for update loop
   if r.present is not true or coalesce(r.registration_status,'confirmed')<>'confirmed' or r.is_substitute or r.manual_paid_at is not null
     or (r.player_id<>p_host and (r.registered_by_player_id is distinct from p_host or coalesce(r.cooler_choice_cents,0)>0 or r.payment_preference='online'))
     or public.public_tournament_payment_status(p_token,p_tournament,r.player_id)->>'payment_status'='paid'
   then raise exception 'Inscription ou paiement modifié. Vérifie les joueurs concernés.'; end if;
   perform public.public_set_tournament_payment_preference(p_token,p_tournament,r.player_id,p_mode,case when r.player_id=p_host then p_extra else 0 end);
   seen:=seen+1;
 end loop;
 if p_host is null or seen<>1+cardinality(p_guests) then raise exception 'Liste des invités modifiée'; end if;
 return true;
end $$;
revoke all on function public.friday_choices56(uuid,uuid,uuid,uuid[],text,integer,integer,text) from public;
grant execute on function public.friday_choices56(uuid,uuid,uuid,uuid[],text,integer,integer,text) to anon,authenticated;
