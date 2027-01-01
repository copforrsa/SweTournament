-- Test the production rotation planner without touching tournament records.
WITH teams AS (
 SELECT array_agg(('00000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid ORDER BY i) ids FROM generate_series(1,6)i
), scores(case_name,ord,role,h,a,hs,aws) AS (VALUES
 ('same_pitch_top_goals',1,'king',1,2,1,1),
 ('same_pitch_top_goals',2,'middle',3,4,7,6),
 ('same_pitch_top_goals',3,'stream',5,6,2,1),
 ('unvisited_before_goals',1,'king',1,2,1,1),
 ('unvisited_before_goals',2,'middle',3,4,7,6),
 ('unvisited_before_goals',3,'stream',5,6,2,1),
 ('unvisited_before_goals',4,'king',3,4,0,0),
 ('unvisited_before_goals',5,'middle',1,2,9,8),
 ('unvisited_before_goals',6,'stream',5,6,2,1),
 ('one_unvisited',1,'king',1,2,1,1),
 ('one_unvisited',2,'middle',3,4,7,6),
 ('one_unvisited',3,'stream',5,6,2,1),
 ('one_unvisited',4,'king',3,4,0,0),
 ('one_unvisited',5,'middle',1,2,9,8),
 ('one_unvisited',6,'stream',5,6,2,1),
 ('one_unvisited',7,'king',5,1,3,3),
 ('one_unvisited',8,'middle',2,3,8,7),
 ('one_unvisited',9,'stream',4,6,2,1),
 ('holder_retained',1,'king',1,2,2,1),
 ('holder_retained',2,'middle',3,4,7,6),
 ('holder_retained',3,'stream',5,6,2,1)
), histories AS (
 SELECT case_name,ids,jsonb_agg(jsonb_build_object('home_team_id',ids[h],'away_team_id',ids[a],'home_score',hs,'away_score',aws,'match_order',ord,'rotation_role',role) ORDER BY ord) history
 FROM scores CROSS JOIN teams GROUP BY case_name,ids
), actual AS (
 SELECT case_name,ids,private.swe_crown_plan_v1(ids,history) plan FROM histories
), expected(case_name,x,y) AS (VALUES ('same_pitch_top_goals',3,4),('unvisited_before_goals',5,6),('one_unvisited',2,6),('holder_retained',1,3))
SELECT e.case_name, (plan->0->>'home_team_id')::uuid h,(plan->0->>'away_team_id')::uuid a,
 (plan->0->>'home_team_id')::uuid IN(ids[x],ids[y]) AND (plan->0->>'away_team_id')::uuid IN(ids[x],ids[y]) AND (plan->0->>'home_team_id')<>(plan->0->>'away_team_id')
 AND (select count(distinct side) from jsonb_array_elements(plan) m cross join lateral unnest(array[m->>'home_team_id',m->>'away_team_id']) side)=6 passed
 FROM actual JOIN expected e USING(case_name) ORDER BY e.case_name;
