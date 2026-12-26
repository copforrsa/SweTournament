alter table public.swe_fund_settings add column if not exists tournament_payment_url text, add column if not exists pack_payment_url text;
alter table public.swe_fund_settings add constraint swe_fund_payment_urls_https check (
(tournament_payment_url is null or (length(tournament_payment_url)<=500 and tournament_payment_url ~ '^https://[^/@[:space:]]+([/?#][^[:space:]]*)?$')) and
(pack_payment_url is null or (length(pack_payment_url)<=500 and pack_payment_url ~ '^https://[^/@[:space:]]+([/?#][^[:space:]]*)?$')));
CREATE OR REPLACE FUNCTION public.swe_manager_overview(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tournaments; result jsonb;
begin
 select * into t from public.tournaments where id=p_id;
 if not found or private.is_workspace_admin(t.workspace_id) is not true then raise exception 'Accès administrateur requis'; end if;
 with regs as (
 select p.name,tp.is_substitute substitute,(tp.manual_paid_at is not null or exists(select 1 from public.stripe_payments sp where sp.workspace_id=t.workspace_id and sp.tournament_id=t.id and sp.player_id=tp.player_id and sp.kind='tournament_entry' and sp.status='paid')) paid,case when exists(select 1 from public.stripe_payments sp where sp.workspace_id=t.workspace_id and sp.tournament_id=t.id and sp.player_id=tp.player_id and sp.kind='tournament_entry' and sp.status='paid') then 'online' else tp.payment_preference end payment_preference,host.name sponsor,
  (not p.is_group_member and host.id is not null and r.rating_10 is null and t.status<>'finished') missing
 from public.tournament_players tp join public.players p on p.id=tp.player_id and p.workspace_id=t.workspace_id
 left join public.players host on host.id=p.guest_of_player_id and host.workspace_id=t.workspace_id
 left join public.guest_provisional_ratings r on r.tournament_id=tp.tournament_id and r.guest_player_id=p.id
 where tp.tournament_id=t.id and tp.present and tp.registration_status='confirmed'
 )
 select jsonb_build_object(
 'capacity',t.max_players,
 'players',coalesce((select jsonb_agg(to_jsonb(regs) order by name) from regs),'[]'),
 'teams',(select count(*) from public.teams where tournament_id=t.id),
 'pitches',coalesce((select jsonb_agg(coalesce(s.name,'Terrain') order by a.n) from unnest(t.reserved_pitch_ids) with ordinality a(id,n) left join public.sports_pitches s on s.id=a.id),
 (select jsonb_agg(distinct m.pitch) from public.matches m where m.tournament_id=t.id and nullif(trim(m.pitch),'') is not null),'[]'),
 'requests',(select count(*) from public.global_player_tournament_requests where tournament_id=t.id and workspace_id=t.workspace_id and status='pending'),
 'extras',(select count(*) from private.cooler_extras where tournament_id=t.id and status='pending')
 ) into result;
 return result;
end $function$
;
