-- Keep team balancing history and the evaluators' independent player grade distinct.
CREATE OR REPLACE FUNCTION private.player_rating_breakdown_v4462(p_player_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with target as (
 select coalesce(global_player_id,id) identity_id from public.players where id=p_player_id
), linked as (
 select p.id from public.players p join target t on coalesce(p.global_player_id,p.id)=t.identity_id
), base as (
 select avg(r.rating)::numeric academy_value,coalesce(avg(r.rating)::numeric,(select a.before_rating from private.fast_rating_adjustments a join linked l on l.id=a.player_id order by a.created_at,a.tournament_id limit 1)) value from public.player_skill_ratings r join linked l on l.id=r.player_id
), votes as (
 select distinct on(o.tournament_id,o.evaluator_user_id) o.tournament_id,o.evaluator_user_id,o.appreciation_code,o.rating_delta,o.created_at,
 coalesce(fs.notes_closed,s.status='closed' or s.closes_at<=now(),false) finalized
 from public.player_post_match_observations o join linked l on l.id=o.player_id
 left join public.tournament_rating_sessions s on s.tournament_id=o.tournament_id
 left join private.fast_conquest_sessions fs on fs.tournament_id=o.tournament_id
 where exists(select 1 from public.tournament_rating_evaluators e where e.tournament_id=o.tournament_id and e.evaluator_user_id=o.evaluator_user_id)
 or exists(select 1 from private.fast_conquest_evaluators e where e.tournament_id=o.tournament_id and e.user_id=o.evaluator_user_id)
 order by o.tournament_id,o.evaluator_user_id,o.created_at desc,o.player_id
), adjustments as (
 select tournament_id,avg(rating_delta) filter(where appreciation_code<>1) delta,
 bool_and(finalized) finalized,max(created_at) rated_at
 from votes group by tournament_id
 union all select a.tournament_id,a.after_rating-a.before_rating,true,a.created_at from private.fast_rating_adjustments a join linked l on l.id=a.player_id
), totals as (
 select coalesce(sum(delta) filter(where finalized),0) delta,
 coalesce(sum(delta) filter(where not finalized),0) pending_delta,
 count(*) filter(where not finalized and delta is not null) pending_count from adjustments
), latest as (
 select tournament_id,delta from adjustments where finalized and delta is not null order by rated_at desc,tournament_id limit 1
)
select jsonb_build_object('academy_rating',round(b.academy_value,2),'base_rating',round(b.value,2),'rating_delta',round(t.delta,2),
 'pending_delta',round(t.pending_delta,2),'has_pending',t.pending_count>0,
 'last_tournament_delta',(select round(delta,2) from latest),
 'last_tournament_id',(select tournament_id from latest),
 'avg_rating',case when b.value is null then null else round(least(5::numeric,greatest(case when exists(select 1 from private.fast_rating_adjustments a join linked l on l.id=a.player_id) then 0::numeric else 1::numeric end,b.value+t.delta)),2) end)
from base b cross join totals t;
$function$;

CREATE OR REPLACE FUNCTION private.read_public_registration_rating(p_token uuid, p_tournament_id uuid, p_player_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare v_workspace uuid; v_name text; v_rating numeric;
begin
 select w.id,w.rating_group_name into v_workspace,v_name from public.workspaces w
 join public.tournaments t on t.workspace_id=w.id and t.id=p_tournament_id
 where w.public_token=p_token and w.public_enabled=true;
 if v_workspace is null or not exists(select 1 from public.players p where p.id=p_player_id and p.workspace_id=v_workspace
   and (coalesce(p.is_group_member,true) or exists(select 1 from public.tournament_players tp where tp.tournament_id=p_tournament_id and tp.player_id=p.id))) then
   return null;
 end if;
 if exists(select 1 from public.players where id=p_player_id and is_group_member=false) then
   return jsonb_build_object('player_id',p_player_id,'rating_group_name',v_name,'avg_rating',null,'rating_is_estimate',true,'balancing_estimate',2.5);
 end if;
 -- A published player grade comes only from the evaluators' Academy votes.
 select round(avg(r.rating)::numeric,2) into v_rating
 from public.players selected
 join public.players linked on coalesce(linked.global_player_id,linked.id)=coalesce(selected.global_player_id,selected.id)
 join public.player_skill_ratings r on r.player_id=linked.id
 where selected.id=p_player_id;
 return jsonb_build_object('player_id',p_player_id,'rating_group_name',v_name,'academy_rating',v_rating,
   'base_rating',v_rating,'avg_rating',v_rating,'is_coorganizer',exists(select 1 from public.workspace_members wm
   where wm.workspace_id=v_workspace and wm.linked_player_id=p_player_id and wm.active and wm.role='coorganizer'));
end $function$;
