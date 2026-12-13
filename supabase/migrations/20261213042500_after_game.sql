alter table public.swe_organizer_notifications_v54 add column has_review boolean not null default false;
create unique index swe_review_once on public.swe_organizer_notifications_v54(community_id,recipient_user_id) where event_type='swe_finished';
create table public.swe_after_game(
 notification_id bigint primary key references public.swe_organizer_notifications_v54 on delete cascade,
 spirit smallint not null check(spirit between 1 and 5),level smallint not null check(level between 1 and 5),
 mvp text,keeper text,created_at timestamptz not null default now());
alter table public.swe_after_game enable row level security;
revoke all on public.swe_after_game from public,anon,authenticated;

-- Stable match-specific keys distinguish namesakes without exposing account IDs.
do $$
declare src text:=pg_get_functiondef('public.generate_community_swe_teams_v1(uuid)'::regprocedure);
begin
 if position('''type'',r.type)' in src)=0 then raise exception 'Unexpected team generator'; end if;
 execute replace(src,'''type'',r.type)','''type'',r.type,''vote_key'',md5(p_swe_id::text||r.player_key))');
end $$;

create view private.swe_review_tournament_roster as
select distinct t.id event_id,p.id,p.name,tm.team_id,coalesce(g.user_id,w.user_id) uid
from public.tournaments t join public.tournament_players r on r.tournament_id=t.id and r.present and r.registration_status='confirmed'
join public.players p on p.id=r.player_id
left join public.global_player_profiles g on g.id=p.global_player_id
left join public.workspace_members w on w.workspace_id=t.workspace_id and w.linked_player_id=p.id and w.active
left join (select a.tournament_id,b.team_id,b.player_id from public.teams a join public.team_players b on b.team_id=a.id) tm on tm.tournament_id=t.id and tm.player_id=p.id;
revoke all on private.swe_review_tournament_roster from public,anon,authenticated;

create or replace function private.swe_notify_tournament_finished_v1() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='finished' and old.status is distinct from 'finished' then
 insert into public.swe_organizer_notifications_v54(recipient_user_id,workspace_id,tournament_id,event_type,title,body,has_review)
 select distinct uid,new.workspace_id,new.id,'tournament_finished','Comment s’est passé ton tournoi ?',left(new.name,65)||' · Une blessure ? Note le jeu et choisis ton homme du match.',true
 from private.swe_review_tournament_roster where event_id=new.id and uid is not null on conflict do nothing;
 perform private.swe_tournament_lifecycle_recipients_v1(new.id,'tournament_finished','🏁 Tournoi terminé',coalesce(new.name,'Tournoi SWÉ')||' est terminé. Merci pour votre participation !');
 end if;
 return new;
end $$;

create function private.swe_after_simple() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.swe_organizer_notifications_v54(recipient_user_id,community_id,event_type,title,body,has_review)
 select distinct g.user_id,new.id,'swe_finished','Comment s’est passé ton SWÉ ?',left(new.title,65)||' · Une blessure ? Note le jeu et choisis ton homme du match.',true
 from public.community_swe_participants p join public.global_player_profiles g on g.id=p.global_player_id
 where p.swe_id=new.id and p.status='confirmed' and g.user_id is not null on conflict do nothing;
 return new;
end $$;
create trigger swe_after_simple after update of status on public.community_swes for each row when(new.status='finished' and old.status is distinct from 'finished') execute function private.swe_after_simple();

create function public.swe_review_v1(p_notification bigint,p_answers jsonb default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare n swe_organizer_notifications_v54; roster jsonb; label text; m text; k text; injury text;
begin
 select * into n from swe_organizer_notifications_v54 where id=p_notification and recipient_user_id=auth.uid() and has_review for update;
 if not found then raise exception 'Ce bilan est réservé aux participants connectés.'; end if;
 if exists(select from swe_after_game where notification_id=n.id) then return '{"done":true}'; end if;
 if n.community_id is not null then
 select title into label from community_swes where id=n.community_id and status='finished';
 with members as (
 select md5(p.swe_id::text||'member:'||g.id::text) key,coalesce(nullif(trim(g.display_name),''),'Joueur SWÉ') name,g.user_id uid from community_swe_participants p join global_player_profiles g on g.id=p.global_player_id where p.swe_id=n.community_id and p.status='confirmed'
 union all select md5(swe_id::text||'guest:'||id::text),display_name,null::uuid from community_swe_guest_registrations where swe_id=n.community_id),
 sides as (select side,player from community_swes c cross join unnest(array['a','b']) side cross join lateral jsonb_array_elements(c.generated_teams->side) player where c.id=n.community_id),
 r as (select members.*,s.side from members left join sides s on s.player->>'vote_key'=members.key or (s.player->>'vote_key' is null and s.player->>'name'=members.name and (select count(*) from members z where z.name=members.name)=1))
 select jsonb_agg(jsonb_build_object('id',key,'name',name,'team',side in(select side from r where uid=auth.uid() and side is not null)) order by name) into roster from r where uid is distinct from auth.uid();
 else
 select name into label from tournaments where id=n.tournament_id and status='finished';
 with r as (select * from private.swe_review_tournament_roster where event_id=n.tournament_id)
 select jsonb_agg(jsonb_build_object('id',id,'name',name,'team',team_id in(select team_id from r where uid=auth.uid() and team_id is not null)) order by name) into roster from r where uid is distinct from auth.uid();
 end if;
 if label is null then raise exception 'Événement non terminé';end if;
 if p_answers is null then return jsonb_build_object('name',label,'players',coalesce(roster,'[]'));end if;
 m:=nullif(p_answers->>'mvp','');k:=nullif(p_answers->>'keeper','');injury:=p_answers->>'injury';
 if m is not null and not exists(select from jsonb_array_elements(roster) a where a->>'id'=m) then raise exception 'Joueur non valide';end if;
 if k is not null and not exists(select from jsonb_array_elements(roster) a where a->>'id'=k and a->>'team'='true') then raise exception 'Gardien hors équipe';end if;
 insert into swe_after_game(notification_id,spirit,level,mvp,keeper) values(n.id,(p_answers->>'spirit')::smallint,(p_answers->>'level')::smallint,m,k);
 if injury in ('injured_playable','injured_unavailable') then
 perform public.set_my_player_unavailability_v2(injury,(now() at time zone 'America/Martinique')::date,null,null);
 end if;
 return '{"done":true}';
end $$;
revoke execute on function public.swe_review_v1(bigint,jsonb) from public,anon;
grant execute on function public.swe_review_v1(bigint,jsonb) to authenticated;
create or replace function public.my_swe_organizer_notifications_v54(p_after_id bigint default 0) returns jsonb language sql security definer set search_path='' as $$
select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'event_type',n.event_type,'created_at',n.created_at,'community_id',n.community_id,'has_review',n.has_review) order by n.id),'[]'::jsonb)
from (select * from public.swe_organizer_notifications_v54 where recipient_user_id=auth.uid() and id>coalesce(p_after_id,0) order by id desc limit 25)n
$$;
