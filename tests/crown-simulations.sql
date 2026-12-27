-- No writes: exercise the exact production planner over 104 independent tournaments.
WITH RECURSIVE teams AS (
 SELECT array_agg(('00000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid ORDER BY i) ids FROM generate_series(1,6)i
), opening AS (
 SELECT jsonb_agg(jsonb_build_object('home_team_id',ids[2*i-1],'away_team_id',ids[2*i],
 'rotation_role',(ARRAY['king','middle','stream'])[i]) ORDER BY i) plan FROM teams CROSS JOIN generate_series(1,3)i
), sim(seed,r,history,plan) AS (
 SELECT seed,0,'[]'::jsonb,plan FROM generate_series(1,104) seed CROSS JOIN opening
 UNION ALL
 SELECT seed,r+1,history||scored.matches,
 CASE WHEN r+1<5 THEN private.swe_crown_plan_v1(ids,history||scored.matches) END
 FROM sim CROSS JOIN teams
 CROSS JOIN LATERAL (
 SELECT jsonb_agg(m||jsonb_build_object('match_order',3*r+ord,
  'home_score',CASE WHEN seed=1 THEN 0 WHEN seed=2 AND ord=1 THEN 3 WHEN seed=3 AND ord=1 THEN 0
    WHEN seed=4 AND ord IN(2,3) THEN 2 ELSE get_byte(decode(md5(seed||':'||r||':'||ord||':h'),'hex'),0)%5 END,
  'away_score',CASE WHEN seed=1 THEN 0 WHEN seed=2 AND ord=1 THEN 0 WHEN seed=3 AND ord=1 THEN 3
    WHEN seed=4 AND ord IN(2,3) THEN 2 ELSE get_byte(decode(md5(seed||':'||r||':'||ord||':a'),'hex'),0)%5 END)
    ORDER BY ord) matches
 FROM jsonb_array_elements(plan) WITH ORDINALITY t(m,ord)
 ) scored WHERE r<5
), fixtures AS (
 SELECT seed,((m->>'match_order')::int-1)/3+1 r,(m->>'match_order')::int ord,
 (m->>'home_team_id')::uuid h,(m->>'away_team_id')::uuid a,
 (m->>'home_score')::int hs,(m->>'away_score')::int ascore,m->>'rotation_role' role
 FROM sim CROSS JOIN LATERAL jsonb_array_elements(history) m WHERE r=5
), per_team AS (
 SELECT seed,id,count(*) matches,count(*) FILTER(WHERE role='king') royal FROM fixtures CROSS JOIN LATERAL unnest(ARRAY[h,a]) id GROUP BY seed,id
), per_round AS (
 SELECT seed,r,count(*) matches,count(DISTINCT id) teams FROM fixtures CROSS JOIN LATERAL unnest(ARRAY[h,a]) id GROUP BY seed,r
), per_seed AS (
 SELECT f.seed,count(*) played,count(DISTINCT (least(h,a),greatest(h,a))) unique_pairs,
 (SELECT count(*) FROM per_team t WHERE t.seed=f.seed AND royal>0) royal_teams,
 (SELECT min(matches) FROM per_team t WHERE t.seed=f.seed) min_played,
 (SELECT max(matches) FROM per_team t WHERE t.seed=f.seed) max_played,
 (SELECT count(*) FROM per_round t WHERE t.seed=f.seed AND (matches<>6 OR teams<>6)) invalid_rounds,
 (SELECT count(*) FROM fixtures k JOIN fixtures next ON next.seed=k.seed AND next.r=k.r+1 AND next.role='king'
  WHERE k.seed=f.seed AND k.role='king' AND (
   (k.hs=k.ascore AND (k.h IN(next.h,next.a) OR k.a IN(next.h,next.a))) OR
   (k.hs>k.ascore AND k.h<>next.h) OR (k.hs<k.ascore AND k.a<>next.h)
  )) bad_crown
 FROM fixtures f GROUP BY f.seed
)
SELECT count(*) simulations,sum(played) matches,
 count(*) FILTER(WHERE royal_teams=6 AND min_played=5 AND max_played=5 AND played=15 AND invalid_rounds=0 AND bad_crown=0) passed,
 min(royal_teams) min_royal_teams, min(unique_pairs) min_unique_pairs,max(unique_pairs) max_unique_pairs,
 round(avg(15-unique_pairs),2) avg_repeats, max(15-unique_pairs) max_repeats,
 count(*) FILTER(WHERE unique_pairs=15) perfect_rotations,
 jsonb_agg(to_jsonb(per_seed) ORDER BY seed) FILTER(WHERE seed<=4) examples
 FROM per_seed;
