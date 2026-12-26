CREATE OR REPLACE FUNCTION public.get_public_third_half_contributions_v1(p_token uuid, p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_result jsonb;
begin
  if not exists(
    select 1 from public.tournaments t join public.workspaces w on w.id=t.workspace_id
    where t.id=p_tournament_id and w.public_token=p_token and w.public_enabled=true and t.third_half_active=true
  ) then raise exception 'Lien de 3e mi-temps indisponible'; end if;
  with contributions as (
    select p.id player_id,p.name player_name,coalesce(gp.avatar_url,p.avatar_url) avatar_url,
      tp.third_half_contribution_mode contribution_mode,
      case when tp.third_half_contribution_mode='money' then least(500,greatest(0,coalesce(tp.third_half_pledge_cents,0))) else 0 end contribution_amount_cents,
      tp.third_half_contribution_item contribution_item, 0::bigint confirmed_cents,true as player_supplied,0::bigint onsite_pending_cents
    from public.tournament_players tp
    join public.players p on p.id=tp.player_id
    left join public.global_player_profiles gp on gp.id=p.global_player_id
    where tp.tournament_id=p_tournament_id and tp.present=true and tp.registration_status<>'cancelled'
      and tp.third_half_participating=true and tp.third_half_contribution_mode in ('money','supplies')
      and not (tp.third_half_contribution_mode='money' and (tp.manual_paid_at is not null or coalesce(tp.payment_preference,'')='onsite') and coalesce(tp.cooler_choice_cents,0)>0)
    union all
    select p.id,p.name,coalesce(gp.avatar_url,p.avatar_url),'supplies',0,item,0,true,0
    from public.tournament_players tp
    cross join lateral unnest(tp.third_half_extra_items) as extra(item)
    join public.players p on p.id=tp.player_id
    left join public.global_player_profiles gp on gp.id=p.global_player_id
    where tp.tournament_id=p_tournament_id and tp.present and tp.registration_status<>'cancelled'
    union all
    select p.id,p.name,coalesce(gp.avatar_url,p.avatar_url),'money',tp.cooler_choice_cents,null,
      case when tp.manual_paid_at is not null then tp.cooler_choice_cents else 0 end,false,
      case when tp.manual_paid_at is null and coalesce(tp.payment_preference,'')='onsite' then tp.cooler_choice_cents else 0 end
    from public.tournament_players tp
    join public.players p on p.id=tp.player_id
    left join public.global_player_profiles gp on gp.id=p.global_player_id
    where tp.tournament_id=p_tournament_id and tp.present and tp.registration_status<>'cancelled'
      and (tp.manual_paid_at is not null or coalesce(tp.payment_preference,'')='onsite') and tp.cooler_choice_cents>0
    union all
    select p.id,p.name,coalesce(gp.avatar_url,p.avatar_url),f.admin_contribution_mode,
      case when f.admin_contribution_mode='money' then least(500,greatest(0,coalesce(f.admin_contribution_amount_cents,0))) else 0 end,
      f.admin_contribution_item,0,false,0
    from public.third_half_funds f
    join public.players p on p.id=f.admin_contribution_player_id
    left join public.global_player_profiles gp on gp.id=p.global_player_id
    where f.tournament_id=p_tournament_id and f.admin_contribution_mode in ('money','supplies')
    union all
    select p.id,p.name,coalesce(gp.avatar_url,p.avatar_url),f.responsible_contribution_mode,
      case when f.responsible_contribution_mode='money' then least(500,greatest(0,coalesce(f.responsible_contribution_amount_cents,0))) else 0 end,
      f.responsible_contribution_item,0,false,0
    from public.third_half_funds f
    join public.players p on p.id=f.responsible_player_id
    left join public.global_player_profiles gp on gp.id=p.global_player_id
    where f.tournament_id=p_tournament_id and f.responsible_contribution_mode in ('money','supplies')
      and not (
        f.admin_contribution_player_id is not distinct from f.responsible_player_id
        and f.admin_contribution_mode in ('money','supplies')
      )
    union all
    select p.id,p.name,coalesce(g.avatar_url,p.avatar_url),'money',sum(e.cents)::integer,null,sum(e.cents),false,0
    from private.cooler_extras e join public.players p on p.id=e.player_id
    left join public.global_player_profiles g on g.id=p.global_player_id
    where e.tournament_id=p_tournament_id and e.status='confirmed'
    group by p.id,g.avatar_url
  ), grouped as (
    select player_id,player_name,avatar_url,contribution_mode,sum(contribution_amount_cents) contribution_amount_cents,sum(confirmed_cents) confirmed_cents,sum(onsite_pending_cents) onsite_pending_cents,contribution_item,bool_or(player_supplied) player_supplied
    from contributions group by player_id,player_name,avatar_url,contribution_mode,contribution_item
  )
  select jsonb_build_object(
    'cooler_pending',coalesce((select jsonb_agg(jsonb_build_object('player_id',player_id,'cents',cents)) from private.cooler_extras where tournament_id=p_tournament_id and status='pending'),'[]'::jsonb),
    'onsite_collector_name',(select p.name from public.third_half_funds f join public.tournaments t on t.id=f.tournament_id
      join public.players p on p.workspace_id=t.workspace_id and p.id::text=coalesce(f.responsible_player_id::text, f.logistics_assignments->'cooler'->>'player_id')
      where f.tournament_id=p_tournament_id limit 1),
    'money_pool_cents',coalesce(sum(case when contribution_mode='money' then contribution_amount_cents else 0 end),0),
    'money_donor_count',count(*) filter(where contribution_mode='money'),
    'contributions',coalesce(jsonb_agg(jsonb_build_object('player_id',player_id,'player_name',player_name,'avatar_url',avatar_url,'contribution_mode',contribution_mode,'confirmed_cents',confirmed_cents,'onsite_pending_cents',onsite_pending_cents,'contribution_amount_cents',contribution_amount_cents,'contribution_item',contribution_item,'player_supplied',contribution_mode='supplies' and player_supplied) order by player_name,player_id,contribution_mode,contribution_item),'[]'::jsonb)
  ) into v_result from grouped;
  return coalesce(v_result,jsonb_build_object('money_pool_cents',0,'money_donor_count',0,'contributions','[]'::jsonb));
end;
$function$;

CREATE OR REPLACE FUNCTION private.swe_player_performance101(p_workspace uuid, p_before date, p_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS TABLE(player_id uuid, performance jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
WITH appearances AS (
 SELECT a.player_id,m.id AS match_id,t.id AS tournament_id,t.tournament_date,t.name AS tournament_name,t.created_at,
 a.team_id,m.home_team_id,m.away_team_id,m.home_score,m.away_score,m.tie_break_winner_team_id
 FROM public.match_player_assignments a
 JOIN public.matches m ON m.id=a.match_id AND m.status='finished' AND a.team_id IN(m.home_team_id,m.away_team_id)
 JOIN public.tournaments t ON t.id=m.tournament_id AND t.workspace_id=p_workspace AND t.status='finished'
  AND t.tournament_date<p_before AND t.format IS DISTINCT FROM 'league' AND t.name !~* '^\s*test\y'
 JOIN public.players p ON p.id=a.player_id AND p.workspace_id=p_workspace
 WHERE p_ids IS NULL OR a.player_id=ANY(p_ids)
), latest AS (
 SELECT DISTINCT ON (player_id) player_id,tournament_id,tournament_date,tournament_name
 FROM appearances ORDER BY player_id,tournament_date DESC,created_at DESC,tournament_id DESC
), per_match AS (
 SELECT a.player_id,a.tournament_id,a.match_id,
 (a.home_score IS NOT NULL AND a.away_score IS NOT NULL AND
  (CASE WHEN a.home_score=a.away_score THEN a.tie_break_winner_team_id=a.team_id
   WHEN a.team_id=a.home_team_id THEN a.home_score>a.away_score ELSE a.away_score>a.home_score END)) AS won,
 (a.home_score IS NOT NULL AND a.away_score IS NOT NULL AND (CASE WHEN a.team_id=a.home_team_id THEN a.away_score ELSE a.home_score END)=0) AS clean_sheet,
 count(g.id) FILTER(WHERE g.scorer_player_id=a.player_id)::int AS goals,
 count(g.id) FILTER(WHERE g.assister_player_id=a.player_id AND g.scorer_player_id IS DISTINCT FROM a.player_id)::int AS assists
 FROM appearances a JOIN latest l ON l.player_id=a.player_id AND l.tournament_id=a.tournament_id
 LEFT JOIN public.goals g ON g.match_id=a.match_id AND g.team_id=a.team_id AND g.is_own_goal IS DISTINCT FROM true
 AND (g.scorer_player_id=a.player_id OR g.assister_player_id=a.player_id)
 GROUP BY a.player_id,a.tournament_id,a.match_id,a.home_score,a.away_score,a.team_id,a.home_team_id,a.tie_break_winner_team_id
), stats AS (
 SELECT m.player_id,m.tournament_id,count(*)::int AS games,count(*) FILTER(WHERE won)::int AS wins,
 count(*) FILTER(WHERE clean_sheet)::int AS clean_sheets,sum(goals)::int AS goals,sum(assists)::int AS assists,max(goals)::int AS match_peak
 FROM per_match m GROUP BY m.player_id,m.tournament_id
), messages AS (
 SELECT l.*,s.games,s.wins,s.clean_sheets,s.goals,s.assists,s.match_peak,
 CASE
 WHEN s.match_peak>=3 THEN format('%s buts dans un même match ! Les filets s’en souviennent.',s.match_peak)
 WHEN s.goals>0 AND s.assists>0 THEN format('%s %s et %s %s à son dernier SWÉ : il sait marquer et faire marquer !',s.goals,CASE WHEN s.goals=1 THEN 'but' ELSE 'buts' END,s.assists,CASE WHEN s.assists=1 THEN 'passe décisive' ELSE 'passes décisives' END)
 WHEN s.match_peak=2 THEN format('Un doublé dans un match, %s buts au total : les gardiens sont prévenus !',s.goals)
 WHEN s.goals>=2 THEN format('%s buts à son dernier SWÉ : les filets ont du travail !',s.goals)
 WHEN s.goals=1 THEN 'Un but à son dernier SWÉ : la finition était au rendez-vous !'
 WHEN s.assists>=2 THEN format('%s passes décisives à son dernier SWÉ, les buteurs apprécient !',s.assists)
 WHEN s.assists=1 THEN 'Une passe décisive à son dernier SWÉ : le collectif apprécie !'
 WHEN s.games>=2 AND s.wins=s.games THEN format('%s matchs, %s victoires : une belle série à prolonger !',s.games,s.wins)
 WHEN s.clean_sheets>=2 THEN format('%s matchs sans encaisser de but à son dernier SWÉ avec son équipe : chapeau au collectif !',s.clean_sheets)
 WHEN s.wins>=2 THEN format('%s victoires à son dernier SWÉ : on remet ça dimanche ?',s.wins)
 WHEN s.clean_sheets=1 THEN 'Un match sans encaisser de but à son dernier SWÉ : belle solidarité défensive !'
 WHEN s.wins=1 THEN 'Une victoire à son dernier SWÉ : de quoi repartir du bon pied !'
 ELSE format('%s %s à son dernier SWÉ : un nouveau rendez-vous pour faire parler le ballon !',s.games,CASE WHEN s.games=1 THEN 'match' ELSE 'matchs' END)
END AS automatic
 FROM latest l JOIN stats s ON s.player_id=l.player_id AND s.tournament_id=l.tournament_id
)
SELECT m.player_id,jsonb_build_object(
 'tournament_id',m.tournament_id,'date',m.tournament_date,'tournament_name',m.tournament_name,
 'games',m.games,'wins',m.wins,'clean_sheets',m.clean_sheets,'goals',m.goals,'assists',m.assists,
 'automatic',m.automatic,'phrase',CASE WHEN o.hidden THEN NULL ELSE coalesce(o.phrase,m.automatic) END,
 'edited',o.player_id IS NOT NULL,'hidden',coalesce(o.hidden,false))
 FROM messages m LEFT JOIN private.swe_performance_phrase101 o ON o.player_id=m.player_id AND o.tournament_id=m.tournament_id;
$function$;