create table private.swe_injury_messages(
 situation text check(situation in ('playable','away','unknown')),
 message text,primary key(situation,message));
revoke all on private.swe_injury_messages from public,anon,authenticated;
insert into private.swe_injury_messages values
('playable','Merci de nous avoir prévenus. Prends soin de toi, le prochain SWÉ peut attendre.'),
('playable','On pense à toi, même quand tu dis que ça va aller. Prends ton temps !'),
('playable','Le plus important, c’est toi. Le ballon, lui, saura patienter.'),
('playable','On t’envoie de la force ! Ta place dans le groupe ne dépend pas du nombre de matchs que tu joues.'),
('away','Bon rétablissement ! On te garde une place dans la bande et une boisson au frais pour la 3ᵉ mitan.'),
('away','Le prochain coup d’envoi peut attendre. On sera heureux de te retrouver quand tu te sentiras prêt !'),
('away','On t’envoie toute la force du groupe. Quel plaisir ce sera de te retrouver !'),
('away','Les crampons peuvent rester au placard un moment. Tu fais toujours partie de l’équipe !'),
('unknown','Pas besoin de fixer une date pour qu’on pense à toi. Bon rétablissement !'),
('unknown','Chaque chose en son temps. Le plaisir de se retrouver, lui, n’a pas de date limite.'),
('unknown','Prends le temps qu’il te faut. Avec ou sans crampons, tu fais partie de la bande !'),
('unknown','On t’envoie de la force pour la suite. Et pour la 3ᵉ mitan, tu es toujours le bienvenu !');
do $migration$
declare src text:=pg_get_functiondef('public.swe_review_v1(bigint,jsonb)'::regprocedure);
begin
 if position('group by topic) suggestions' in src)=0 then raise exception 'Unexpected review version'; end if;
 execute replace(src,'group by topic) suggestions',$body$group by topic
 union all
 select 'injury',jsonb_agg(message order by message)
 from private.swe_injury_messages where situation=case
 when injury='injured_playable' then 'playable'
 when injury='injured_unavailable' and days_off is null and coalesce(p_answers->>'days','unknown')='unknown' then 'unknown'
 when injury='injured_unavailable' then 'away' end
 having count(*)>0) suggestions$body$);
end $migration$;
