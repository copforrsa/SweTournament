-- Scoped public registration hint. Never return private phone numbers or emails.
-- Public links intentionally do not require a login; the tournament's enabled token is the capability.
create or replace function private.registration_contact_hint_v2(p_token uuid,p_tournament_id uuid,p_player_id uuid)
returns jsonb language sql stable set search_path to '' as $$
 select jsonb_build_object(
   'account_linked',g.user_id is not null,
   'phone_last2',case when g.user_id is null and c.phone_number ~ '^[+0-9(). -]+$'
     and char_length(c.phone_number)<=32
     and char_length(regexp_replace(c.phone_number,'[^0-9]','','g')) between 8 and 15
     then right(regexp_replace(c.phone_number,'[^0-9]','','g'),2) else null end
 )
 from public.tournaments t join public.workspaces w on w.id=t.workspace_id
 join public.players p on p.workspace_id=w.id and p.id=p_player_id and p.active
 left join public.global_player_profiles g on g.id=p.global_player_id
 left join public.player_private_contacts c on c.player_id=p.id and c.workspace_id=p.workspace_id
 where t.id=p_tournament_id and w.public_token=p_token and w.public_enabled
 and t.registration_open and t.status<>'finished' and (t.registration_deadline is null or t.registration_deadline>now())
$$;
revoke all on function private.registration_contact_hint_v2(uuid,uuid,uuid) from public,anon,authenticated;
create or replace function public.get_public_registration_contact_hint_v2(p_token uuid,p_tournament_id uuid,p_player_id uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
 select private.registration_contact_hint_v2(p_token,p_tournament_id,p_player_id)
$$;
revoke all on function public.get_public_registration_contact_hint_v2(uuid,uuid,uuid) from public;
grant execute on function public.get_public_registration_contact_hint_v2(uuid,uuid,uuid) to anon,authenticated,service_role;

create or replace function public.declare_tournament_registration_contact_v1(p_token uuid,p_tournament_id uuid,p_player_id uuid,p_email text,p_phone text,p_phone_confirmed boolean)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare wid uuid; e text:=lower(btrim(coalesce(p_email,''))); ph text:=btrim(coalesce(p_phone,'')); digits text; suffix text; hint jsonb;
begin
  hint:=private.registration_contact_hint_v2(p_token,p_tournament_id,p_player_id);
  if hint is null then raise exception 'Inscription indisponible.' using errcode='42501';end if;
  -- Already-linked profiles may register freely; no coordinates are collected.
  if coalesce((hint->>'account_linked')::boolean,false) then return jsonb_build_object('saved',false,'account_linked',true);end if;
  select workspace_id into strict wid from public.tournaments where id=p_tournament_id;
  if p_phone_confirmed is distinct from true then raise exception 'Confirme que ce numéro est bien le tien.'; end if;
  if char_length(e) not between 5 and 254 or e !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Adresse email invalide.'; end if;
  if ph ~ '^stored:[0-9]{2}$' then
    suffix:=right(ph,2);
    if hint->>'phone_last2' is distinct from suffix then raise exception 'Le numéro enregistré a changé. Ferme puis rouvre le formulaire.'; end if;
    select btrim(c.phone_number) into ph from public.player_private_contacts c where c.workspace_id=wid and c.player_id=p_player_id;
    if ph is null or right(regexp_replace(ph,'[^0-9]','','g'),2) is distinct from suffix then raise exception 'Le numéro enregistré a changé. Ferme puis rouvre le formulaire.'; end if;
  end if;
  digits:=regexp_replace(coalesce(ph,''),'[^0-9]','','g');
  if ph is null or char_length(ph)>32 or ph !~ '^[+0-9(). -]+$' or char_length(digits) not between 8 and 15 then raise exception 'Numéro de téléphone invalide.'; end if;
  insert into private.registration_contact_declarations_v1(tournament_id,player_id,workspace_id,email,phone)
    values(p_tournament_id,p_player_id,wid,e,ph)
    on conflict(tournament_id,player_id) do update set email=excluded.email,phone=excluded.phone,declared_at=now();
  return jsonb_build_object('saved',true);
end $$;
revoke all on function public.declare_tournament_registration_contact_v1(uuid,uuid,uuid,text,text,boolean) from public;
grant execute on function public.declare_tournament_registration_contact_v1(uuid,uuid,uuid,text,text,boolean) to anon,authenticated,service_role;
