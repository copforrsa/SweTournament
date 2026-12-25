-- Public SWÉ commentary in French; preserve manual profile phrases and existing access controls.
CREATE OR REPLACE FUNCTION private.swe_noel_fallback103(p_name text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 SELECT coalesce(nullif(btrim(p_name),''),'Bienvenue')||', à toi de faire parler le ballon dimanche !'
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
 WHEN s.clean_sheets>=2 THEN format('%s matchs sans encaisser à son dernier SWÉ avec son équipe : chapeau au collectif !',s.clean_sheets)
 WHEN s.wins>=2 THEN format('%s victoires à son dernier SWÉ : on remet ça dimanche ?',s.wins)
 WHEN s.clean_sheets=1 THEN 'Un match sans encaisser à son dernier SWÉ : belle solidarité défensive !'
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
