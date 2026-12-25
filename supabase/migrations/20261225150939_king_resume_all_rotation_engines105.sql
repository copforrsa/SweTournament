-- Resume the appropriate Roi du terrain rotation engine after a paused round.
CREATE OR REPLACE FUNCTION public.swe_king_set_stop_v1(p_tournament_id uuid, p_stop boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_t public.tournaments%rowtype;
 v_result jsonb;
begin
 select * into v_t from public.tournaments where id=p_tournament_id for update;
 if not found or v_t.format<>'king_of_pitch'
    or v_t.rotation_mode<>'king_of_pitch'
    or coalesce((v_t.rotation_state->>'initialized')::boolean,false)=false
    or coalesce((v_t.rotation_state->>'version')::integer,0)<2 then
   raise exception 'Circuit Roi du terrain inactif';
 end if;
 if not (private.is_workspace_admin(v_t.workspace_id) or private.is_platform_super_admin()) then
   raise exception 'Seul l’administrateur peut gérer les rotations' using errcode='42501';
 end if;
 if v_t.status='finished' then
   raise exception 'Le tournoi est terminé : impossible de générer de nouvelles rencontres';
 end if;
 update public.tournaments
   set rotation_state=jsonb_set(rotation_state,'{stop_after_round}',to_jsonb(p_stop),true)
   where id=p_tournament_id;
 if p_stop=false then
   case coalesce((v_t.rotation_state->>'version')::integer,0)
     when 2 then v_result:=private.swe_king_advance_v1(p_tournament_id);
     when 3 then v_result:=private.swe_king_advance_four_v1(p_tournament_id);
     when 4 then v_result:=private.swe_king_advance_odd_v1(p_tournament_id);
     else raise exception 'Version de rotation inconnue';
   end case;
 else
   v_result:=jsonb_build_object('generated',false,'reason','stopping');
 end if;
 return jsonb_build_object('stop_after_round',p_stop,'progression',v_result);
end;
$function$;
