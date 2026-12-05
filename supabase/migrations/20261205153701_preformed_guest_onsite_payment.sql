-- A team assigns an on-site preference only to an unpaid non-member.
-- The collection timestamp and any cooler contribution belong to the individual.
create function private.preformed_guest_needs_onsite(tournament uuid, player uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.team_players m
    join public.teams team on team.id=m.team_id
    join public.tournaments t on t.id=team.tournament_id
    join public.players p on p.id=m.player_id and p.workspace_id=t.workspace_id
    where t.id=tournament and m.player_id=player and team.is_preformed
      and team.created_by_player_id is distinct from player and not p.is_group_member
      and t.status<>'finished' and t.entry_fee_cents>0
  ) and not exists (
    select 1 from public.stripe_payments s where s.tournament_id=tournament
      and s.player_id=player and s.kind='tournament_entry' and s.status in ('created','pending','paid')
  );
$$;
revoke all on function private.preformed_guest_needs_onsite(uuid,uuid) from public,anon,authenticated;

create function private.default_team_guest_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare tournament uuid;
begin
  if tg_table_name='team_players' then
    select t.tournament_id into tournament from public.teams t where t.id=new.team_id and t.is_preformed;
    if tournament is not null then
      update public.tournament_players r set payment_preference='onsite'
      where r.tournament_id=tournament and r.player_id=new.player_id and r.present
        and r.payment_preference is null and r.manual_paid_at is null
        and private.preformed_guest_needs_onsite(tournament,new.player_id);
    end if;
  elsif new.present and new.payment_preference is null and new.manual_paid_at is null
    and private.preformed_guest_needs_onsite(new.tournament_id,new.player_id) then
    new.payment_preference:='onsite';
  end if;
  return new;
end;
$$;
revoke all on function private.default_team_guest_payment() from public,anon,authenticated;

create trigger preformed_guest_added after insert on public.team_players
for each row execute function private.default_team_guest_payment();
create trigger preformed_guest_registered before insert or update of present on public.tournament_players
for each row execute function private.default_team_guest_payment();

update public.tournament_players r set payment_preference='onsite'
from public.tournaments t where t.id=r.tournament_id and t.status<>'finished'
  and t.entry_fee_cents>0 and r.present and r.payment_preference is null and r.manual_paid_at is null
  and private.preformed_guest_needs_onsite(r.tournament_id,r.player_id);
