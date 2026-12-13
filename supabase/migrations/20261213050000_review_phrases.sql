create table private.swe_review_phrases(
 topic text check(topic in ('spirit','level')),
 score smallint check(score between 1 and 5),
 phrase text,
 primary key(topic,score,phrase));
revoke all on private.swe_review_phrases from public,anon,authenticated;
insert into private.swe_review_phrases values
('spirit',1,'Merci de le signaler. Au prochain SWÉ, un mot sympa après un duel peut changer l’ambiance.'),
('spirit',1,'Ton avis compte. On peut tous commencer par applaudir une belle action, même en face.'),
('spirit',1,'Un geste simple pour le prochain match ? Tendre la main à l’adversaire après un duel.'),
('spirit',2,'Un peu plus d’encouragements et chacun pourra prendre plaisir à jouer.'),
('spirit',2,'Au prochain SWÉ, un « bien joué » après une bonne passe peut donner le ton.'),
('spirit',2,'Une idée pour souder le groupe ? Encourager celui qui vient de rater une occasion.'),
('spirit',3,'L’esprit d’équipe se construit aussi entre les actions. Un petit mot à un coéquipier, et ça repart !'),
('spirit',3,'Une bonne base pour le prochain SWÉ. Gardons le plaisir de jouer ensemble au centre du match.'),
('spirit',3,'Le petit plus pour la prochaine fois ? Fêter la passe autant que le but !'),
('spirit',4,'Belle ambiance d’après ta note ! Voilà qui donne envie de remettre les crampons.'),
('spirit',4,'De la compétition et du respect, c’est un beau mélange pour un SWÉ.'),
('spirit',4,'Un beau 4 sur 5 pour l’esprit du match. Ça mérite une tournée de checks !'),
('spirit',5,'Le fair-play remporte la coupe aujourd’hui !'),
('spirit',5,'Esprit au top ! C’est pour des matchs comme celui-là qu’on aime se retrouver.'),
('spirit',5,'Note parfaite pour l’ambiance. Les deux équipes peuvent faire le tour d’honneur !'),
('level',1,'Le bon terrain pour prendre confiance, une passe après l’autre.'),
('level',1,'À ce rythme, chacun peut prendre ses repères et tenter un premier dribble.'),
('level',1,'Les automatismes commencent par des gestes simples. Vive les petites passes qui font avancer le jeu !'),
('level',2,'Un bon défi pour la prochaine fois ? Réussir un joli une-deux avec un coéquipier.'),
('level',2,'De quoi prendre ses marques et oser un peu plus à chaque ballon.'),
('level',2,'Quand le jeu se construit, chaque passe réussie donne confiance pour la suivante.'),
('level',3,'Un niveau intermédiaire, idéal pour tester de nouvelles combinaisons.'),
('level',3,'Assez de rythme pour se challenger et de la place pour tenter un beau geste !'),
('level',3,'Le prochain défi collectif ? Enchaîner trois passes et une frappe !'),
('level',4,'Ça joue fort ! À ce niveau, un bon appel peut faire toute la différence.'),
('level',4,'Un beau niveau de jeu. Le genre de match qui pousse à lever la tête avant de recevoir le ballon.'),
('level',4,'Du beau football d’après ta note ! Il fallait sûrement avoir les yeux partout.'),
('level',5,'Du très haut niveau ! Il ne manquait que les caméras pour le résumé du soir.'),
('level',5,'Cinq sur cinq pour le jeu. On aurait dû vendre des places en tribune !'),
('level',5,'À ce niveau, le prochain SWÉ mérite son propre commentateur !');
create or replace function public.swe_review_v1(p_notification bigint,p_answers jsonb default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare n swe_organizer_notifications_v54; roster jsonb; label text; m text; k text; injury text; days_off int; v_profile uuid; prior boolean;
 today date:=(now() at time zone 'America/Martinique')::date;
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
 select id,notify_upcoming_swes into v_profile,prior from public.global_player_profiles where user_id=auth.uid() limit 1 for update;
 if found then
  if injury='injured_unavailable' then
   days_off:=nullif(p_answers->>'days','unknown')::int;
   if days_off not between 1 and 365 then raise exception 'Indique une durée de 1 à 365 jours.';end if;
  end if;
  if exists(select from public.player_unavailability where global_player_id=v_profile and active and restore_notify_upcoming_swes) then prior:=true;end if;
  update public.player_unavailability set active=false,updated_at=now() where global_player_id=v_profile and active;
  update public.global_player_profiles set notify_upcoming_swes=case when injury='injured_unavailable' then false else prior end,updated_at=now() where id=v_profile;
  insert into public.player_unavailability(global_player_id,unavailable_from,unavailable_until,reason,active,availability_mode,restore_notify_upcoming_swes)
  values(v_profile,today,today+days_off-1,'injury',true,injury,case when injury='injured_unavailable' then prior end);
 end if;
 end if;
 return jsonb_build_object('done',true,'phrases',(
 select jsonb_object_agg(topic,options) from (
 select topic,jsonb_agg(phrase order by phrase) as options
 from private.swe_review_phrases
 where (topic='spirit' and score=(p_answers->>'spirit')::smallint)
 or (topic='level' and score=(p_answers->>'level')::smallint)
 group by topic) suggestions));
end $$;
