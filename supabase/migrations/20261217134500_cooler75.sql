alter table public.tournaments add column cooler_required boolean not null default false,
 add constraint cooler_required_prices check (not cooler_required or (entry_fee_cents>0 and admin_payment_link_enabled is true and admin_payment_provider='Revolut' and cardinality(coalesce(revolut_extras,array[300,500,1000]))>0 and 0<all(coalesce(revolut_extras,array[300,500,1000]))));
create function private.check_cooler75() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.payment_preference in ('online','onsite') and exists(select from public.tournaments t where t.id=new.tournament_id and t.cooler_required and
 (coalesce(new.cooler_choice_cents,0)<=0 or not(new.cooler_choice_cents=any(coalesce(t.revolut_extras,array[300,500,1000]))))) then
 raise exception 'La participation à la glacière est obligatoire pour chaque joueur.';
 end if;
 return new;
end $$;
create trigger check_cooler75 before insert or update of payment_preference,cooler_choice_cents on public.tournament_players for each row execute function private.check_cooler75();
CREATE OR REPLACE FUNCTION public.friday_choices56(p_token uuid, p_tournament uuid, p_host uuid, p_guests uuid[], p_mode text, p_extra integer, p_fee integer, p_link text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare mandatory boolean; r record; seen integer:=0;
begin
 if p_mode is null or p_mode not in ('online','onsite') or p_extra is null or p_extra<0 or p_fee<=0 or p_guests is null or cardinality(p_guests)>5 then raise exception 'Choix invalide'; end if;
 select t.cooler_required into mandatory from public.tournaments t join public.workspaces w on w.id=t.workspace_id
 where w.public_enabled and w.public_token=p_token and t.id=p_tournament and t.registration_open and t.status<>'finished'
 and t.admin_payment_link_enabled and t.admin_payment_provider='Revolut' and t.admin_payment_link=p_link and t.entry_fee_cents=p_fee
 and t.tournament_date>=(now() at time zone 'America/Martinique')::date for share of t;
 if not found then raise exception 'Tournoi ou tarif modifié. Actualise la feuille.'; end if;
 for r in select * from public.tournament_players where tournament_id=p_tournament and (player_id=p_host or player_id=any(p_guests)) order by player_id for update loop
   if r.present is not true or coalesce(r.registration_status,'confirmed')<>'confirmed' or r.is_substitute or r.manual_paid_at is not null
     or (r.player_id<>p_host and (r.registered_by_player_id is distinct from p_host or coalesce(r.cooler_choice_cents,0)>0 or r.payment_preference='online'))
     or public.public_tournament_payment_status(p_token,p_tournament,r.player_id)->>'payment_status'='paid'
   then raise exception 'Inscription ou paiement modifié. Vérifie les joueurs concernés.'; end if;
   perform public.public_set_tournament_payment_preference(p_token,p_tournament,r.player_id,p_mode,case when mandatory or r.player_id=p_host then p_extra else 0 end);
   seen:=seen+1;
 end loop;
 if p_host is null or seen<>1+cardinality(p_guests) then raise exception 'Liste des invités modifiée'; end if;
 return true;
end $function$
;
