create table private.ice70(tid uuid primary key references public.tournaments on delete cascade,plan jsonb not null);
create table private.claim70(tid uuid references private.ice70 on delete cascade,pid uuid references public.players on delete cascade,item text,primary key(tid,pid,item));
revoke all on private.ice70,private.claim70 from public,anon,authenticated;
create function public.league_day70(p_league_id uuid, p_date date, p_name text, p_max_players integer, p_complex_id uuid, p_pitch_id uuid, p_custom_venue_id uuid, p_custom_venue_name text, p_custom_venue_address text, p_custom_venue_latitude numeric, p_custom_venue_longitude numeric, p_save_custom_venue boolean, p_share_location boolean, p_start_time time without time zone, p_entry_fee_cents integer, p_reservation_reference text, p_cooler_suggested_cents integer, p_registration_deadline timestamp with time zone,p_community uuid,p_plan jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare tid uuid; item record; n int:=0;
begin
 p_share_location:=true;
 p_cooler_suggested_cents:=0;
 tid:=public.league_place67(p_league_id,p_date,p_name,p_max_players,p_complex_id,p_pitch_id,p_custom_venue_id,p_custom_venue_name,p_custom_venue_address,p_custom_venue_latitude,p_custom_venue_longitude,p_save_custom_venue,p_share_location,p_start_time,p_entry_fee_cents,p_reservation_reference,p_cooler_suggested_cents,p_registration_deadline,p_community);
 if p_plan is not null then
 if not exists(select from public.tournaments t join public.workspace_entitlements e on e.workspace_id=t.workspace_id where t.id=tid and e.third_half_enabled and private.is_workspace_admin(t.workspace_id)) then raise exception 'Option glacière indisponible';end if;
 if jsonb_typeof(p_plan->'items') is distinct from 'object' or length(p_plan::text)>6000 then raise exception 'Liste invalide';end if;
 for item in select * from jsonb_each_text(p_plan->'items') loop
 n:=n+1;
 if n>30 or length(trim(item.key)) not between 1 and 60 or item.value is null or item.value::int not between 1 and 100 then raise exception 'Article ou quantité invalide';end if;
 end loop;
 if coalesce(p_plan->>'url','')<>'' then
 if p_plan->>'url' !~ '^https://[^/[:space:]]+' or coalesce((p_plan->>'cents')::int,0) not between 1 and 999999 then raise exception 'Vérifie le montant et le lien HTTPS';end if;
 elsif n=0 then raise exception 'Choisis au moins un article ou un virement';end if;
 insert into private.ice70 values(tid,p_plan);
 update public.tournaments set third_half_active=true where id=tid;
 end if;
 return tid;
end $$;
create function public.league_ice70(tid70 uuid,token70 uuid default null,pid70 uuid default null,item70 text default null,take70 boolean default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg jsonb; t public.tournaments; cap int; admin boolean;
begin
 select * into t from public.tournaments where id=tid70 and format='league';
 if not found then return null;end if;
 admin:=auth.uid() is not null and private.is_workspace_admin(t.workspace_id) is true;
 if not admin and not exists(select from public.workspaces w where w.id=t.workspace_id and w.public_enabled and w.public_token=token70) then return null;end if;
 select plan into cfg from private.ice70 where tid=t.id for update;
 if not found or not t.third_half_active then return null;end if;
 if item70 is not null then
 cap:=(cfg->'items'->>item70)::int;
 if t.status='finished' or cap is null or take70 is null or not exists(select from public.tournament_players where tournament_id=t.id and player_id=pid70 and present and registration_status='confirmed') then raise exception 'Inscription confirmée requise pour un match ouvert';end if;
 if take70 then
 if (select count(*) from private.claim70 c join public.tournament_players p on p.tournament_id=c.tid and p.player_id=c.pid where c.tid=t.id and c.item=item70 and p.present and p.registration_status='confirmed')>=cap then raise exception 'Article déjà complet';end if;
 insert into private.claim70 values(t.id,pid70,item70) on conflict do nothing;
 else delete from private.claim70 where tid=t.id and pid=pid70 and item=item70;end if;
 end if;
 return cfg||jsonb_build_object('claims',coalesce((select jsonb_agg(jsonb_build_object('item',c.item,'name',p.name,'mine',c.pid=pid70)) from private.claim70 c join public.players p on p.id=c.pid join public.tournament_players r on r.player_id=c.pid and r.tournament_id=c.tid where c.tid=t.id and r.present and r.registration_status='confirmed'),'[]'::jsonb));
end $$;
revoke all on function public.league_day70(uuid, date, text, integer, uuid, uuid, uuid, text, text, numeric, numeric, boolean, boolean, time without time zone, integer, text, integer, timestamp with time zone,uuid,jsonb),public.league_ice70(uuid,uuid,uuid,text,boolean) from public,anon;
grant execute on function public.league_day70(uuid, date, text, integer, uuid, uuid, uuid, text, text, numeric, numeric, boolean, boolean, time without time zone, integer, text, integer, timestamp with time zone,uuid,jsonb) to authenticated;
grant execute on function public.league_ice70(uuid,uuid,uuid,text,boolean) to authenticated,anon;
