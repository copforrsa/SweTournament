begin;
alter table public.tournaments add column if not exists revolut_extras integer[], add column if not exists revolut_saved_at timestamptz;
alter table public.tournament_players drop constraint tournament_players_cooler_choice_cents_check, add constraint tournament_players_cooler_choice_cents_check check(cooler_choice_cents between 0 and 100000);
do $do$ declare f text; begin
select pg_get_functiondef(oid) into f from pg_proc where pronamespace='public'::regnamespace and proname='public_set_tournament_payment_preference' and prosrc like '%p_cooler_cents not in (0,300,500,1000)%';
if f is null then return; end if;
execute replace(f,'p_cooler_cents not in (0,300,500,1000)', 'p_cooler_cents <> 0 and not exists (select 1 from public.tournaments t where t.id=p_tournament_id and p_cooler_cents=any(coalesce(t.revolut_extras,array[300,500,1000])))');
end $do$;

commit;
