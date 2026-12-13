-- pg_net starts the request only after the tournament transaction commits.
create or replace function private.swe_notify_tournament_finished_v1() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='finished' and old.status is distinct from 'finished' then
 insert into public.swe_organizer_notifications_v54(recipient_user_id,workspace_id,tournament_id,event_type,title,body,has_review)
 select distinct uid,new.workspace_id,new.id,'tournament_finished','Comment s’est passé ton tournoi ?',left(new.name,65)||' · Une blessure ? Note le jeu et choisis ton homme du match.',true
 from private.swe_review_tournament_roster where event_id=new.id and uid is not null on conflict do nothing;
 perform private.swe_tournament_lifecycle_recipients_v1(new.id,'tournament_finished','🏁 Tournoi terminé',coalesce(new.name,'Tournoi SWÉ')||' est terminé. Merci pour votre participation !');
 begin
  if exists(select from public.swe_organizer_notifications_v54 n
    join public.swe_push_subscriptions s on s.user_id=n.recipient_user_id
    where n.tournament_id=new.id and n.event_type='tournament_finished' and n.created_at=now()) then
   perform public.swe_dispatch_pending_v1();
  end if;
 exception when others then
  raise warning 'SWÉ push deferred to scheduled delivery (%)',sqlstate;
 end;
 end if;
 return new;
end $$;
