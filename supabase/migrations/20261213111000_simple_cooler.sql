alter table public.community_swes add column cooler_cents integer check(cooler_cents between 0 and 999999),add column cooler_url text;
alter table public.community_swe_participants add column joins_cooler boolean not null default false;
alter table public.community_swe_guest_registrations add column joins_cooler boolean not null default false;
create table public.swe_cooler_orders(
 swe_id uuid primary key references public.community_swes on delete cascade,
 owner_id uuid not null,session_id text unique,paid_at timestamptz);
alter table public.swe_cooler_orders enable row level security;
revoke all on public.swe_cooler_orders from public,anon,authenticated;
grant select,insert,update on public.swe_cooler_orders to service_role;
create function public.swe_cooler_paid(p_id uuid,p_owner uuid,p_session text) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.swe_cooler_orders set paid_at=coalesce(paid_at,now()) where swe_id=p_id and owner_id=p_owner and session_id=p_session;
 if not found then raise exception 'Commande inconnue';end if;
 update public.community_swes set third_half_active=true where id=p_id and creator_user_id=p_owner and not third_half_active;
end $$;
revoke all on function public.swe_cooler_paid from public,anon,authenticated;
grant execute on function public.swe_cooler_paid to service_role;
create function public.swe_cooler_manage(p_id uuid,p_settings jsonb default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m community_swes; included boolean; price int; match_link text; cooler_link text; link text; names jsonb;
begin
 select * into m from community_swes where id=p_id and creator_user_id=auth.uid() and status='open' for update;
 if not found then raise exception 'SWÉ ouvert réservé à son organisateur';end if;
 included:=coalesce(community_swe_third_half_entitlement_v1(),false);
 if p_settings is not null then
  price:=(p_settings->>'cents')::int;
  match_link:=nullif(trim(p_settings->>'match'),'');
  cooler_link:=nullif(trim(p_settings->>'cooler'),'');
  foreach link in array array[match_link,cooler_link] loop
   if link is not null and (length(link)>2048 or link !~ '^https://([a-zA-Z0-9-]+[.])+[a-zA-Z]{2,63}([/?#][^[:space:][:cntrl:]]*)?$' or position(chr(92) in link)>0) then raise exception 'Lien HTTPS invalide';end if;
  end loop;
  if cooler_link is not null and coalesce(price,0)<=0 then raise exception 'Indique la contribution par personne';end if;
  if cooler_link=match_link then raise exception 'Utilise deux liens de paiement distincts';end if;
  update community_swes set payment_url=match_link,cooler_url=cooler_link,cooler_cents=price,third_half_active=third_half_active or included where id=p_id returning * into m;
 end if;
 select coalesce(jsonb_agg(label order by label),'[]') into names from (
 select coalesce(nullif(g.nickname,''),g.display_name,'Joueur') label from community_swe_participants p join global_player_profiles g on g.id=p.global_player_id where p.swe_id=p_id and p.status='confirmed' and p.joins_cooler
 union all select display_name from community_swe_guest_registrations where swe_id=p_id and joins_cooler) q;
 return jsonb_build_object('active',m.third_half_active,'included',included,'match',m.payment_url,'cooler',m.cooler_url,'cents',m.cooler_cents,'names',names,'title',m.title);
end $$;
revoke all on function public.swe_cooler_manage from public,anon;
grant execute on function public.swe_cooler_manage to authenticated;
create function public.swe_cooler_join(p_id uuid,p_join boolean,p_token uuid default null) returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not exists(select from community_swes where id=p_id and third_half_active and visibility='public' and status='open' and start_at>now()) then raise exception 'Glacière indisponible';end if;
 if auth.uid() is not null then
 update community_swe_participants p set joins_cooler=p_join from global_player_profiles g where g.id=p.global_player_id and g.user_id=auth.uid() and p.swe_id=p_id and p.status='confirmed';
 else
 update community_swe_guest_registrations set joins_cooler=p_join where swe_id=p_id and cancel_hash=sha256(convert_to(p_token::text,'UTF8'));
 end if;
 if not found then raise exception 'Inscription requise';end if;
 return p_join;
end $$;
grant execute on function public.swe_cooler_join to anon,authenticated;
do $$
declare src text:=pg_get_functiondef('public.public_community_swe_details_v2(uuid,uuid)'::regprocedure);
begin
 if position('select s.payment_url' in src)=0 or position('''organizer_name'',v_swe.organizer_name' in src)=0 then raise exception 'Unexpected invitation definition';end if;
 src:=replace(src,'select s.payment_url','select s.third_half_active,s.cooler_cents,s.cooler_url,s.creator_user_id,s.payment_url');
 execute replace(src,'''organizer_name'',v_swe.organizer_name',$fields$
 'owner',v_swe.creator_user_id=auth.uid(),
 'cooler',case when v_swe.third_half_active then jsonb_build_object('cents',v_swe.cooler_cents,'url',v_swe.cooler_url,
 'joined',case when auth.uid() is not null then exists(select from public.community_swe_participants p join public.global_player_profiles g on p.global_player_id=g.id where g.user_id=auth.uid() and p.swe_id=p_swe_id and p.status='confirmed' and p.joins_cooler)
 else exists(select from public.community_swe_guest_registrations where swe_id=p_swe_id and cancel_hash=sha256(convert_to(p_token::text,'UTF8')) and joins_cooler) end) end,
 'organizer_name',v_swe.organizer_name$fields$);
end $$;
create or replace function public.invalidate_community_swe_teams_v1() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and (to_jsonb(new)-'joins_cooler')=(to_jsonb(old)-'joins_cooler') then return new;end if;
 update public.community_swes set generated_teams=null where id=coalesce(new.swe_id,old.swe_id) and generated_teams is not null;
 return coalesce(new,old);
end $$;
create function private.swe_reset_cooler_on_leave() returns trigger language plpgsql as $$
begin new.joins_cooler:=false;return new;end $$;
create trigger swe_reset_cooler_on_leave before update of status on public.community_swe_participants for each row when(new.status<>'confirmed') execute function private.swe_reset_cooler_on_leave();
