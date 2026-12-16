create function public.league_place67(p_league_id uuid, p_date date, p_name text, p_max_players integer, p_complex_id uuid, p_pitch_id uuid, p_custom_venue_id uuid, p_custom_venue_name text, p_custom_venue_address text, p_custom_venue_latitude numeric, p_custom_venue_longitude numeric, p_save_custom_venue boolean, p_share_location boolean, p_start_time time without time zone, p_entry_fee_cents integer, p_reservation_reference text, p_cooler_suggested_cents integer, p_registration_deadline timestamp with time zone,p_community uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare tid uuid;wid uuid;v public.community_venues;
begin
 select workspace_id into wid from public.leagues where id=p_league_id and status='active';
 if auth.uid() is null or wid is null or private.is_workspace_member(wid) is not true or p_max_players is null or p_max_players not between 4 and 22 or p_max_players%2<>0 then raise exception 'Ligue ou format non disponible';end if;
 if p_community is not null then
 select * into v from public.community_venues where id=p_community and ((owner_user_id=auth.uid() and status<>'hidden' and public.can_create_community_venue()) or (status='active' and share_on_swe));
 if not found then raise exception 'Lieu non disponible';end if;
 p_custom_venue_id:=null;p_custom_venue_name:=v.name;p_custom_venue_address:=v.address;p_custom_venue_latitude:=v.latitude;p_custom_venue_longitude:=v.longitude;p_save_custom_venue:=false;
 end if;
 tid:=public.create_league_session_v3(p_league_id,p_date,p_name,p_max_players,p_complex_id,p_pitch_id,p_custom_venue_id,p_custom_venue_name,p_custom_venue_address,p_custom_venue_latitude,p_custom_venue_longitude,p_save_custom_venue,p_share_location,p_start_time,p_entry_fee_cents,p_reservation_reference,p_cooler_suggested_cents,p_registration_deadline);
 update public.tournaments set team_size=p_max_players/2 where id=tid;
 return tid;
end $$;
revoke all on function public.league_place67(uuid, date, text, integer, uuid, uuid, uuid, text, text, numeric, numeric, boolean, boolean, time without time zone, integer, text, integer, timestamp with time zone,uuid) from public,anon;
grant execute on function public.league_place67(uuid, date, text, integer, uuid, uuid, uuid, text, text, numeric, numeric, boolean, boolean, time without time zone, integer, text, integer, timestamp with time zone,uuid) to authenticated;
