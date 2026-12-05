CREATE OR REPLACE FUNCTION public.previous_registration_guests(p_token uuid, p_host uuid)
 RETURNS TABLE(id uuid, name text, own boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select p.id,p.name,coalesce(p.guest_of_player_id=h.id,false) or exists(select from public.tournament_players r where r.player_id=p.id and r.registered_by_player_id=h.id)
 from public.workspaces w join public.players h on h.workspace_id=w.id and h.id=p_host and h.is_group_member join public.players p on p.workspace_id=w.id and not p.is_group_member
 where p.id <> '424e024a-c6b3-4715-865b-f14c1cef5762'::uuid and p.id <> 'e7ca3ea6-3254-4b72-9dda-56a8dbb1db68'::uuid and w.public_enabled and w.public_token=p_token and (p.guest_of_player_id is not null or exists(select from public.tournament_players r where r.player_id=p.id))
 order by 3 desc,p.name,p.id
$function$
;