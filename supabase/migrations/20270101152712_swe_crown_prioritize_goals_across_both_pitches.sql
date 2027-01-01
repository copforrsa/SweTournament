CREATE OR REPLACE FUNCTION private.swe_crown_plan_v1(p_teams uuid[], p_history jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
WITH RECURSIVE
 hist AS (
  SELECT * FROM jsonb_to_recordset(p_history) AS x(home_team_id uuid,away_team_id uuid,
   home_score integer,away_score integer,rotation_role text,match_order integer)
 ),
 last_round AS (SELECT * FROM hist WHERE match_order>(SELECT max(match_order)-3 FROM hist)),
 last_king AS (
  SELECT CASE WHEN home_score>away_score THEN home_team_id WHEN away_score>home_score THEN away_team_id END holder,
   home_team_id,away_team_id FROM last_round WHERE rotation_role='king'
 ),
 last_scores AS (
  SELECT home_team_id id,home_score goals,rotation_role role FROM last_round
  UNION ALL SELECT away_team_id,away_score,rotation_role FROM last_round
 ),
 visits AS (
  SELECT id,(SELECT count(*) FROM hist WHERE rotation_role='king' AND id IN(home_team_id,away_team_id))::int n
  FROM unnest(p_teams) id
 ),
 candidates AS (
  SELECT s.id,s.goals,s.role,v.n FROM last_scores s JOIN visits v USING(id) WHERE s.role<>'king'
 ),
 pair_counts AS (
  SELECT least(home_team_id,away_team_id) a,greatest(home_team_id,away_team_id) b,count(*)::int n,
   bool_or(match_order>(SELECT max(match_order)-3 FROM hist)) recent FROM hist GROUP BY 1,2
 ),
 perms(ids) AS (
  SELECT ARRAY[]::uuid[] UNION ALL
  SELECT ids||t.id FROM perms CROSS JOIN unnest(p_teams) t(id) WHERE cardinality(ids)<6 AND NOT t.id=ANY(ids)
 ),
 valid AS (
  SELECT p.ids,k.holder,
   c1.n n1,c2.n n2,c1.goals g1,c2.goals g2,c1.role r1,c2.role r2
  FROM perms p CROSS JOIN last_king k
  LEFT JOIN candidates c1 ON c1.id=p.ids[1]
  JOIN candidates c2 ON c2.id=p.ids[2]
  WHERE cardinality(p.ids)=6 AND p.ids[3]<p.ids[4] AND p.ids[5]<p.ids[6]
   AND ((k.holder IS NOT NULL AND p.ids[1]=k.holder)
        OR (k.holder IS NULL AND c1.id IS NOT NULL AND p.ids[1]<p.ids[2]))
 ),
 ranked AS (
  SELECT v.*,
   (CASE WHEN n1=0 THEN 1 ELSE 0 END+CASE WHEN n2=0 THEN 1 ELSE 0 END) fresh,
   COALESCE(k.n,0) king_repeats,COALESCE(m.n,0) middle_repeats,COALESCE(s.n,0) stream_repeats,
   (CASE WHEN COALESCE(k.recent,false) THEN 1 ELSE 0 END+
    CASE WHEN COALESCE(m.recent,false) THEN 1 ELSE 0 END+
    CASE WHEN COALESCE(s.recent,false) THEN 1 ELSE 0 END) consecutive,
   (CASE WHEN k.n>0 THEN 1 ELSE 0 END+CASE WHEN m.n>0 THEN 1 ELSE 0 END+CASE WHEN s.n>0 THEN 1 ELSE 0 END) repeats
  FROM valid v
  LEFT JOIN pair_counts k ON k.a=least(ids[1],ids[2]) AND k.b=greatest(ids[1],ids[2])
  LEFT JOIN pair_counts m ON m.a=least(ids[3],ids[4]) AND m.b=greatest(ids[3],ids[4])
  LEFT JOIN pair_counts s ON s.a=least(ids[5],ids[6]) AND s.b=greatest(ids[5],ids[6])
 ),
 best AS (
  SELECT * FROM ranked
  ORDER BY fresh DESC, -- guarantee first access, even if a lower scoring team needs it
   (COALESCE(g1,0)+g2) DESC, -- rank goals across BOTH lower pitches, even if both challengers played on the same pitch
   king_repeats,
   CASE WHEN holder IS NULL AND r1=r2 THEN 1 ELSE 0 END, -- preference only after goals and novel royal pairings
   (COALESCE(n1,0)+n2),repeats,consecutive,(king_repeats+middle_repeats+stream_repeats),ids
  LIMIT 1
 )
 SELECT jsonb_build_array(
  jsonb_build_object('home_team_id',ids[1],'away_team_id',ids[2],'rotation_role','king'),
  jsonb_build_object('home_team_id',ids[3],'away_team_id',ids[4],'rotation_role','middle'),
  jsonb_build_object('home_team_id',ids[5],'away_team_id',ids[6],'rotation_role','stream'))
 FROM best
$function$
;
