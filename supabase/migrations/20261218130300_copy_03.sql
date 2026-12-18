create function public.copy81(sid uuid,league81 boolean,kick timestamptz,title81 text,members uuid[],wid uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.community_swes;t public.tournaments;out81 jsonb;tid uuid;local81 timestamp:=kick at time zone 'America/Martinique';codes text[];
begin
 if auth.uid() is null or kick is null or kick<=now() or coalesce(length(trim(title81)),0) not between 1 and 120 then raise exception 'Vérifie le titre et la date';end if;
 if league81 then
 select * into t from public.tournaments where id=sid and format='league' and private.is_workspace_admin(workspace_id);
 if not found then raise exception 'Ligue inaccessible';end if;
 tid:=public.league_day70(t.league_id,local81::date,title81,2*coalesce(t.team_size,5),t.complex_id,t.reserved_pitch_ids[1],t.custom_venue_id,case when t.complex_id is null then t.venue end,t.venue_address,t.venue_latitude,t.venue_longitude,false,true,local81::time,coalesce(t.entry_fee_cents,0),null,0,kick-interval '1 minute',null,(select plan from private.ice70 i where i.tid=t.id));
 out81:=jsonb_build_object('id',tid,'invite_count',0);
 if cardinality(members)>0 then out81:=out81||jsonb_build_object('invite_count',public.league_action66(tid,'invite',members)->'sent');end if;
 else
 select * into s from public.community_swes where id=sid and creator_user_id=auth.uid();
 if not found then raise exception 'SWÉ inaccessible';end if;
 if cardinality(members)>0 then
 select array_agg(distinct g.public_player_id) into codes from public.players p join public.global_player_profiles g on g.id=p.global_player_id where p.workspace_id=wid and private.is_workspace_admin(wid) and p.active and p.is_group_member and p.id=any(members);
 if codes is null then raise exception 'Groupe non disponible';end if;
 end if;
 out81:=public.create_community_swe_v4(title81,case when exists(select from private.link78 l where l.sid=s.id) then 'link' when s.moderation_mode='manual' then 'manual' else s.visibility end,s.venue_kind,coalesce(s.complex_id,s.community_venue_id),kick,s.max_players,null,s.third_half_active,coalesce(codes,'{}'),s.terrain_label,s.payment_url);
 update public.community_swes set cooler_items=s.cooler_items,cooler_cents=s.cooler_cents,cooler_url=s.cooler_url where id=(out81->>'id')::uuid and third_half_active;
 end if;
 return out81;
end $$;
