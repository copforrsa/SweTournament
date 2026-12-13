alter table public.community_swes add cooler_items jsonb not null default '{}';
alter table public.community_swe_participants add cooler_pick text;
alter table public.community_swe_guest_registrations add cooler_pick text;
create function private.cooler_state(mid uuid,tok uuid,admin_view boolean default false) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
with picks as (
 select p.cooler_pick item,coalesce(nullif(g.nickname,''),g.display_name,'Joueur') player,g.user_id=auth.uid() mine
 from community_swe_participants p join global_player_profiles g on g.id=p.global_player_id where p.swe_id=mid and p.status='confirmed' and p.joins_cooler
 union all select cooler_pick,display_name,auth.uid() is null and cancel_hash=sha256(convert_to(tok::text,'UTF8')) from community_swe_guest_registrations where swe_id=mid and joins_cooler)
select jsonb_build_object('items',s.cooler_items,'mine',(select item from picks where mine limit 1),
'taken',coalesce((select jsonb_object_agg(item,n) from (select item,count(*) n from picks where item is not null group by item) a),'{}'),
'roster',case when admin_view then (select jsonb_agg(jsonb_build_object('player',player,'item',item) order by item,player) from picks) end)
from community_swes s where id=mid
$$;
revoke all on function private.cooler_state from public,anon,authenticated;
do $$
declare src text;
begin
 src:=pg_get_functiondef('public.swe_cooler_manage(uuid,jsonb)'::regprocedure);
 src:=replace(src,'match_link:=nullif(trim(p_settings->>''match''),'''');','match_link:=m.payment_url;');
 src:=replace(src,'price:=(p_settings', $edit$
 if p_settings ? 'items' then
 if jsonb_typeof(p_settings->'items') is distinct from 'object' or (select count(*) from jsonb_each(p_settings->'items'))>40 or exists(select from jsonb_each(p_settings->'items') where length(trim(key)) not between 1 and 60 or key<>trim(key) or key='@pay' or value::text !~ '^[1-9][0-9]?$') then raise exception 'Liste invalide (40 articles maximum)';end if;
 if exists(select from jsonb_each_text(private.cooler_state(p_id,null)->'taken') where key<>'@pay' and coalesce((p_settings->'items'->>key)::int,0)<value::int) then raise exception 'Un article est déjà réservé. Actualise la liste.';end if;
 update community_swes set cooler_items=p_settings->'items' where id=p_id;
 end if;
 price:=(p_settings$edit$);
 execute replace(src,'return jsonb_build_object(','return private.cooler_state(p_id,null,true) || jsonb_build_object(');
 src:=pg_get_functiondef('public.public_community_swe_details_v2(uuid,uuid)'::regprocedure);
 execute replace(src,'then jsonb_build_object(''cents'',v_swe.cooler_cents','then private.cooler_state(p_swe_id,p_token) || jsonb_build_object(''cents'',v_swe.cooler_cents');
 src:=pg_get_functiondef('public.invalidate_community_swe_teams_v1()'::regprocedure);
 execute replace(src,'-''joins_cooler''','-''joins_cooler''-''cooler_pick''');
end $$;
create function public.swe_cooler_choose(p_id uuid,p_token uuid,p_pick text) returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare st jsonb; link text;
begin
 select cooler_url into link from community_swes where id=p_id for update;
 st:=private.cooler_state(p_id,p_token);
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
end $$;
grant execute on function public.swe_cooler_choose to authenticated,anon;
create or replace function private.swe_reset_cooler_on_leave() returns trigger language plpgsql as $$
begin new.joins_cooler:=false;new.cooler_pick:=null;return new;end $$;
create trigger clear_unjoined_pick before update of joins_cooler on public.community_swe_participants for each row when(not new.joins_cooler) execute function private.swe_reset_cooler_on_leave();
create trigger clear_guest_pick before update of joins_cooler on public.community_swe_guest_registrations for each row when(not new.joins_cooler) execute function private.swe_reset_cooler_on_leave();
