alter table public.community_venues add column withdrawn68 boolean not null default false, add column prior68 text;
CREATE OR REPLACE FUNCTION public.manage_simple_venues_v1(p_id uuid DEFAULT NULL::uuid, p_status text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or private.is_platform_super_admin() is not true then raise exception 'Super admin requis';end if;
 if p_id is not null then
  perform 1 from public.community_venues where id=p_id and not withdrawn68 for update;
  if not found then raise exception 'Lieu introuvable';end if;
  if p_status='delete' then
   if exists(select from public.community_swes where community_venue_id=p_id) then
    update public.community_venues set withdrawn68=true,status='hidden',updated_at=now() where id=p_id;
   else
    delete from public.community_venues where id=p_id;
   end if;
  elsif p_status='suspend' then
   update public.community_venues set prior68=status,status='hidden',updated_at=now() where id=p_id and status<>'hidden';
  elsif p_status='restore' then
   update public.community_venues set status=prior68,prior68=null,updated_at=now() where id=p_id and status='hidden' and prior68 in ('pending_review','active');
  elsif p_status in ('active','hidden') then
   update public.community_venues set status=p_status,updated_at=now() where id=p_id and share_on_swe and prior68 is null;
  else raise exception 'Statut invalide';end if;
  if not found then raise exception 'Action indisponible. Actualise les lieux.';end if;
 end if;
return coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'address',v.address,'surface',v.surface,'goals',v.has_goals,'lights',v.night_lights,'kept',v.grass_kept,'photos',v.photos,'latitude',v.latitude,'longitude',v.longitude,'status',v.status,'suspended',v.prior68 is not null,'prior',v.prior68,'linked',exists(select from public.community_swes s where s.community_venue_id=v.id),'shared',v.share_on_swe,'owner',coalesce(g.nickname,g.display_name,g.public_player_id::text,'Organisateur'),'created_at',v.created_at) order by (v.status='pending_review') desc,v.created_at desc) from public.community_venues v left join public.global_player_profiles g on g.user_id=v.owner_user_id where not v.withdrawn68),'[]'::jsonb);
end $function$;
