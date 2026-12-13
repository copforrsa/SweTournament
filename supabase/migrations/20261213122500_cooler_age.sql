create function private.cooler_adult() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.global_player_profiles where user_id=auth.uid() and birth_date + interval '18 years' < (now() at time zone 'America/Martinique')::date)
$$;
create function private.cooler_alcohol(label text) returns boolean language sql immutable as $$
 select coalesce(label ~* '\m(alcool[[:alpha:]]*|bi[eè]res?|rhums?|punchs?|vins?|vodkas?|whisk(ey|y)s?|champagnes?|gins?|tequilas?|cidres?|liqueurs?|pastis|mojitos?|rosés?|prosecco|cognac|sangria|heineken|desperados|lorraine)\M',false)
$$;
alter function private.cooler_state(uuid,uuid,boolean) rename to cooler_state_raw;
create function private.cooler_state(mid uuid,tok uuid,admin_view boolean default false) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare st jsonb:=private.cooler_state_raw(mid,tok,admin_view); allowed boolean:=private.cooler_adult(); restricted jsonb;
begin
 select coalesce(jsonb_agg(key),'[]') into restricted from jsonb_each(st->'items') where private.cooler_alcohol(key);
 if allowed then return st||jsonb_build_object('adult',true,'alcohol',restricted);end if;
 return st||jsonb_build_object('adult',false,'alcohol','[]'::jsonb,
 'items',(st->'items')-array(select jsonb_array_elements_text(restricted)),
 'taken',coalesce((select jsonb_object_agg(key,value) from jsonb_each(st->'taken') where not private.cooler_alcohol(key)),'{}'),
 'mine',case when not private.cooler_alcohol(st->>'mine') then st->>'mine' end,
 'roster',case when admin_view then (select jsonb_agg(x) from jsonb_array_elements(nullif(st->'roster','null')) x where not private.cooler_alcohol(x->>'item')) end);
end $$;
revoke all on function private.cooler_state(uuid,uuid,boolean),private.cooler_adult(),private.cooler_alcohol(text) from public,anon,authenticated;
do $$
declare src text:=pg_get_functiondef('public.swe_cooler_manage(uuid,jsonb)'::regprocedure);
begin
 if position('if p_settings ? ''items'' then' in src)=0 then raise exception 'Unexpected definition';end if;
 execute replace(src,'if p_settings ? ''items'' then',$edit$
 if p_settings ? 'items' then
 if not private.cooler_adult() then
 if exists(select from jsonb_each(p_settings->'items') where private.cooler_alcohol(key)) then raise exception 'Article non autorisé pour ce profil';end if;
 p_settings:=jsonb_set(p_settings,'{items}',(p_settings->'items')||coalesce((select jsonb_object_agg(key,value) from jsonb_each(m.cooler_items) where private.cooler_alcohol(key)),'{}'));
 end if;
 $edit$);
end $$;
