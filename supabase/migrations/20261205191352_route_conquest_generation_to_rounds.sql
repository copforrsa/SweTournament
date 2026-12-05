-- Older dashboards can still call v1. Route recognized Conquête tournaments
-- to the same generator used by the current Matches screen. Leave the legacy
-- tournament-specific preset and name-based legacy formats alone.
do $migration$
declare
  legacy text := pg_get_functiondef('public.conquest_generate_championship_v1(uuid)'::regprocedure);
  current_generator text := pg_get_functiondef('public.conquest_create_qualification_v2(uuid,boolean)'::regprocedure);
  pair_loop text := 'for i in 1..array_length(ids,1)-1 loop';
  guard text := 'perform public.conquest_assert_operator_v2(t.workspace_id,t.id);';
begin
  if position(pair_loop in legacy)=0 or position(guard in current_generator)=0 then
    raise exception 'Unexpected Conquête generator version';
  end if;
  execute replace(legacy,pair_loop,
    'if t.format=''conquest'' and cardinality(ids) between 4 and 7 then
      return public.conquest_create_qualification_v2(t.id,false);
    end if;
    '||pair_loop);
  -- The tournament lock is held here. A stale second button cannot append a
  -- new schedule to a legacy championship with no v2 workflow row.
  execute replace(current_generator,guard,guard||'
    if not p_recreate and exists (
      select 1 from public.matches where tournament_id=t.id and rotation_generated
        and rotation_role in (''championship'',''conquest'',''conquest_league'')
    ) then raise exception ''Le championnat existe déjà. Actualise la fiche pour voir les matchs.''; end if;');
end $migration$;
