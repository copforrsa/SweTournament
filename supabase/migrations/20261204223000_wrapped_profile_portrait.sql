CREATE OR REPLACE FUNCTION public.swe_wrapped_open_profile(p_player uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.swe_wrapped_preview%rowtype; photo text; a jsonb; card jsonb; w constant uuid:='3a7b90b2-46a1-4125-9e6b-f580455b5cdb';
begin
select * into v from public.swe_wrapped_preview where player_id=p_player and workspace_id=w and season_id='90968c8a-4d66-40d3-9b42-386ce96b54e0';
if not found then return jsonb_build_object('access','missing'); end if;
select coalesce(nullif(g.avatar_url,''),nullif(p.avatar_url,'')) into photo from public.players p left join public.global_player_profiles g on g.id=p.global_player_id where p.id=p_player and p.workspace_id=w;
if auth.uid() is not null and (private.is_workspace_admin(w) or private.wrapped_owns_player(w,p_player)) then return jsonb_build_object('access','private','payload',v.payload || jsonb_build_object('avatar_url',photo)); end if;
select x into a from jsonb_array_elements(public.swe_wrapped_public_profiles()) x where x->>'id'=p_player::text;
if a is null then return jsonb_build_object('access','protected'); end if;
card:=public.swe_wrapped_public_card(p_player);
if card is not null then return jsonb_build_object('access',case when a->>'detailed'='true' then 'public' else 'preview' end,'payload',card || jsonb_build_object('avatar_url',photo)); end if;
return jsonb_build_object('access','protected','linked',coalesce((a->>'linked')::boolean,false),'can_verify_existing',auth.uid() is not null and exists(select 1 from public.players p join public.global_player_profiles g on g.id=p.global_player_id where p.id=p_player and p.workspace_id=w and g.user_id=auth.uid() and g.identity_status='active') and not exists(select 1 from public.player_identity_link_requests r where r.player_id=p_player and r.workspace_id=w and r.status in ('pending','approved')), 'my_pending',auth.uid() is not null and exists(select 1 from public.player_identity_link_requests r where r.player_id=p_player and r.workspace_id=w and r.requested_by_user_id=auth.uid() and r.status='pending'));
end;$function$
