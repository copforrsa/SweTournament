create table private.swe_cooler_transfers(
 swe_id uuid not null references public.community_swes(id) on delete cascade,
 subject text not null, player text not null, reference text not null unique,
 cents integer not null check(cents>0 and cents<=999999),
 declared_at timestamptz not null default now(), received_at timestamptz, received_by uuid,
 primary key(swe_id,subject), check((received_at is null)=(received_by is null))
);
alter table private.swe_cooler_transfers enable row level security;
revoke all on private.swe_cooler_transfers from public,anon,authenticated;
CREATE OR REPLACE FUNCTION private.swe_cooler_identity(mid uuid, tok uuid)
 RETURNS TABLE(subject text, player text, pick text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select 'p:'||p.global_player_id::text,coalesce(nullif(g.nickname,''),g.display_name,'Joueur'),p.cooler_pick
 from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id
 where p.swe_id=mid and p.status='confirmed' and g.user_id=auth.uid() and auth.uid() is not null
 union all
 select 'g:'||r.id::text,r.display_name,r.cooler_pick from public.community_swe_guest_registrations r
 where r.swe_id=mid and auth.uid() is null and tok is not null and r.cancel_hash=sha256(convert_to(tok::text,'UTF8'))
$function$;

CREATE OR REPLACE FUNCTION private.swe_cooler_reference(mid uuid, subject text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select 'SWE-'||upper(substr(md5(mid::text||':'||subject),1,16))
$function$;

CREATE OR REPLACE FUNCTION private.swe_cooler_transfer_state(mid uuid, tok uuid, admin_view boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('transfer',(
  select jsonb_build_object('reference',coalesce(t.reference,private.swe_cooler_reference(mid,i.subject)),
  'cents',coalesce(t.cents,m.cooler_cents),'status',case when t.received_at is not null then 'received' when t.declared_at is not null then 'declared' else 'chosen' end)
  from private.swe_cooler_identity(mid,tok) i join public.community_swes m on m.id=mid
  left join private.swe_cooler_transfers t on t.swe_id=mid and t.subject=i.subject
  where i.pick='@pay' or t.subject is not null limit 1
 ),'transfers',case when admin_view and exists(select from public.community_swes where id=mid and creator_user_id=auth.uid()) then
 (select coalesce(jsonb_agg(jsonb_build_object('reference',reference,'player',player,'cents',cents,'status',case when received_at is null then 'declared' else 'received' end) order by declared_at),'[]'::jsonb) from private.swe_cooler_transfers where swe_id=mid)
 else null end)
$function$;

CREATE OR REPLACE FUNCTION public.swe_cooler_declare_transfer(p_id uuid, p_token uuid DEFAULT NULL::uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.community_swes; i record;
begin
 select * into m from public.community_swes where id=p_id and (third_half_active or private.swe_cooler_test_enabled(id)) and visibility='public' and status='open' and start_at>now() for update;
 if not found or m.cooler_url is null or coalesce(m.cooler_cents,0)<=0 then raise exception 'Virement indisponible';end if;
 select * into i from private.swe_cooler_identity(p_id,p_token) limit 1;
 if not found or i.pick is distinct from '@pay' then raise exception 'Choisis le virement avant de le déclarer';end if;
 insert into private.swe_cooler_transfers(swe_id,subject,player,reference,cents) values(p_id,i.subject,i.player,private.swe_cooler_reference(p_id,i.subject),m.cooler_cents) on conflict(swe_id,subject) do nothing;
 return true;
end $function$;

CREATE OR REPLACE FUNCTION public.swe_cooler_receive_transfer(p_id uuid, p_reference text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or not exists(select from public.community_swes where id=p_id and creator_user_id=auth.uid()) then raise exception 'Réservé au créateur du SWÉ' using errcode='42501';end if;
 update private.swe_cooler_transfers set received_at=coalesce(received_at,now()),received_by=coalesce(received_by,auth.uid()) where swe_id=p_id and reference=p_reference;
 if not found then raise exception 'Virement déclaré introuvable';end if;
 return true;
end $function$;

CREATE OR REPLACE FUNCTION private.cooler_state(mid uuid, tok uuid, admin_view boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare st jsonb:=(private.cooler_state_raw(mid,tok,admin_view)||private.swe_cooler_transfer_state(mid,tok,admin_view)); allowed boolean:=private.cooler_adult(); restricted jsonb;
begin
 select coalesce(jsonb_agg(key),'[]') into restricted from jsonb_each(st->'items') where private.cooler_alcohol(key);
 if allowed then return st||jsonb_build_object('adult',true,'alcohol',restricted);end if;
 return st||jsonb_build_object('adult',false,'alcohol','[]'::jsonb,
 'items',(st->'items')-array(select jsonb_array_elements_text(restricted)),
 'taken',coalesce((select jsonb_object_agg(key,value) from jsonb_each(st->'taken') where not private.cooler_alcohol(key)),'{}'),
 'mine',case when not private.cooler_alcohol(st->>'mine') then st->>'mine' end,
 'roster',case when admin_view then (select jsonb_agg(x) from jsonb_array_elements(nullif(st->'roster','null')) x where not private.cooler_alcohol(x->>'item')) end);
end $function$;

CREATE OR REPLACE FUNCTION public.swe_cooler_choose(p_id uuid, p_token uuid, p_pick text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare st jsonb; link text;
begin
 select cooler_url into link from community_swes where id=p_id for update;
 st:=private.cooler_state(p_id,p_token);
 if st->'transfer'->>'status' in ('declared','received') and p_pick is distinct from '@pay' then raise exception 'Virement déjà déclaré : contacte l’organisateur';end if;
 if p_pick='@pay' then
 if link is null then raise exception 'Virement indisponible';end if;
 elsif p_pick is not null and (not (st->'items' ? p_pick) or (p_pick is distinct from st->>'mine' and coalesce((st->'taken'->>p_pick)::int,0)>=(st->'items'->>p_pick)::int)) then raise exception 'Article déjà pris. Actualise la liste.';end if;
 perform public.swe_cooler_join(p_id,p_pick is not null,p_token);
 if auth.uid() is null then
 update community_swe_guest_registrations set cooler_pick=p_pick where swe_id=p_id and cancel_hash=sha256(convert_to(p_token::text,'UTF8'));
 else
 update community_swe_participants p set cooler_pick=p_pick from global_player_profiles g where g.id=p.global_player_id and g.user_id=auth.uid() and p.swe_id=p_id and p.status='confirmed';
 end if;
 return true;
end $function$;

CREATE OR REPLACE FUNCTION public.swe_cooler_join(p_id uuid, p_join boolean, p_token uuid DEFAULT NULL::uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
 if not exists(select from community_swes where id=p_id and (third_half_active or private.swe_cooler_test_enabled(p_id)) and visibility='public' and status='open' and start_at>now()) then raise exception 'Glacière indisponible';end if;
 perform 1 from public.community_swes where id=p_id for update;
 if not p_join and exists(select from private.swe_cooler_transfers t join private.swe_cooler_identity(p_id,p_token) i on i.subject=t.subject where t.swe_id=p_id) then raise exception 'Virement déjà déclaré : contacte l’organisateur';end if;
 if auth.uid() is not null then
 update community_swe_participants p set joins_cooler=p_join from global_player_profiles g where g.id=p.global_player_id and g.user_id=auth.uid() and p.swe_id=p_id and p.status='confirmed';
 else
 update community_swe_guest_registrations set joins_cooler=p_join where swe_id=p_id and cancel_hash=sha256(convert_to(p_token::text,'UTF8'));
 end if;
 if not found then raise exception 'Inscription requise';end if;
 return p_join;
end $function$;

CREATE OR REPLACE FUNCTION public.swe_cooler_manage(p_id uuid, p_settings jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare m community_swes; included boolean; price int; match_link text; cooler_link text; link text; names jsonb;
begin
 select * into m from community_swes where id=p_id and creator_user_id=auth.uid() and status='open' for update;
 if not found then raise exception 'SWÉ ouvert réservé à son organisateur';end if;
 included:=coalesce(community_swe_third_half_entitlement_v1(),false);
 if p_settings is not null then
  
 
 if p_settings ? 'items' then
 if not private.cooler_adult() then
 if exists(select from jsonb_each(p_settings->'items') where private.cooler_alcohol(key)) then raise exception 'Article non autorisé pour ce profil';end if;
 p_settings:=jsonb_set(p_settings,'{items}',(p_settings->'items')||coalesce((select jsonb_object_agg(key,value) from jsonb_each(m.cooler_items) where private.cooler_alcohol(key)),'{}'));
 end if;
 
 if jsonb_typeof(p_settings->'items') is distinct from 'object' or (select count(*) from jsonb_each(p_settings->'items'))>40 or exists(select from jsonb_each(p_settings->'items') where length(trim(key)) not between 1 and 60 or key<>trim(key) or key='@pay' or value::text !~ '^[1-9][0-9]?$') then raise exception 'Liste invalide (40 articles maximum)';end if;
 if exists(select from jsonb_each_text(private.cooler_state(p_id,null)->'taken') where key<>'@pay' and coalesce((p_settings->'items'->>key)::int,0)<value::int) then raise exception 'Un article est déjà réservé. Actualise la liste.';end if;
 update community_swes set cooler_items=p_settings->'items' where id=p_id;
 end if;
 price:=(p_settings->>'cents')::int;
  match_link:=m.payment_url;
  cooler_link:=nullif(trim(p_settings->>'cooler'),'');
  foreach link in array array[match_link,cooler_link] loop
   if link is not null and (length(link)>2048 or link !~ '^https://([a-zA-Z0-9-]+[.])+[a-zA-Z]{2,63}([/?#][^[:space:][:cntrl:]]*)?$' or position(chr(92) in link)>0) then raise exception 'Lien HTTPS invalide';end if;
  end loop;
  if cooler_link is not null and coalesce(price,0)<=0 then raise exception 'Indique la contribution par personne';end if;
  if (price is distinct from m.cooler_cents or cooler_link is distinct from m.cooler_url) and (
 exists(select from private.swe_cooler_transfers where swe_id=p_id) or exists(select from public.community_swe_participants where swe_id=p_id and status='confirmed' and joins_cooler and cooler_pick='@pay') or exists(select from public.community_swe_guest_registrations where swe_id=p_id and joins_cooler and cooler_pick='@pay')
 ) then raise exception 'Montant et lien verrouillés : des joueurs ont choisi le virement';end if;
 if cooler_link=match_link then raise exception 'Utilise deux liens de paiement distincts';end if;
  update community_swes set payment_url=match_link,cooler_url=cooler_link,cooler_cents=price,third_half_active=third_half_active or included where id=p_id returning * into m;
 end if;
 select coalesce(jsonb_agg(label order by label),'[]') into names from (
 select coalesce(nullif(g.nickname,''),g.display_name,'Joueur') label from community_swe_participants p join global_player_profiles g on g.id=p.global_player_id where p.swe_id=p_id and p.status='confirmed' and p.joins_cooler
 union all select display_name from community_swe_guest_registrations where swe_id=p_id and joins_cooler) q;
 return private.cooler_state(p_id,null,true) || jsonb_build_object('test',private.swe_cooler_test_enabled(p_id),'active',m.third_half_active or private.swe_cooler_test_enabled(p_id),'included',included,'match',m.payment_url,'cooler',m.cooler_url,'cents',m.cooler_cents,'names',names,'title',m.title);
end $function$;
revoke all on function private.swe_cooler_identity(uuid,uuid),private.swe_cooler_reference(uuid,text),private.swe_cooler_transfer_state(uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.swe_cooler_declare_transfer(uuid,uuid),public.swe_cooler_receive_transfer(uuid,text) from public,anon,authenticated;
grant execute on function public.swe_cooler_declare_transfer(uuid,uuid) to anon,authenticated;
grant execute on function public.swe_cooler_receive_transfer(uuid,text) to authenticated;
