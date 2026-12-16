create table private.portraits58(player_id uuid primary key references public.players(id) on delete cascade,portrait text not null,monthly text[] not null);
alter table private.portraits58 enable row level security;
revoke all on private.portraits58 from public,anon,authenticated;
insert into private.portraits58
select p.id,v.portrait,v.monthly from jsonb_to_recordset($seed$[{"id": "0895731e-09f1-49a1-b8fb-61bb6842e465", "portrait": "Il joue juste et fait gagner du temps à toute l’équipe. Le genre de coéquipier qui simplifie le match.", "monthly": []}, {"id": "0a6d9bcc-ef7e-4bb1-a4bb-86ef2fb55193", "portrait": "Son pied gauche est redoutable. Quand il te fait une passe du droit, c’est qu’il a décidé d’épargner le gardien.", "monthly": ["Pyé dwèt-la ka fè pas, pyé gòch-la ka voyé misil. Gadyen, chwazi bò’w !", "Papa’y té fan Tigan. Charly, sé adan pyé gòch-li i mété tout mizik-la !", "Lè Charly ka maré soulié gòch-li, gadyen-an ka vérifié si filé-a solid.", "Pyé gòch bionik-la chajé a 100 %. Ki moun ki lé fè miray ?"]}, {"id": "1921070c-b43b-4b55-b5b6-58a08e256050", "portrait": "Le porte-bonheur du groupe. Avec lui, le podium est en vue. Au duel, attention au pare-chocs ventral !", "monthly": ["Cédric kriyé « Monté ! » Menm gadyen-an rivé douvan !", "Riri fini fraz-li, Cédric pran larelèv. Motivasion-an ka maché an dé tan twa mouvman !", "Cédric ni an konsèy ba chak jwè. Menm balon-an sav koté pou’y alé !", "« Palé ba mwen ! » Cédric, lésé nou an ti segonn pou réponn ou non !"]}, {"id": "253d56e1-dd23-4e01-84f8-8fbd76cbc7a3", "portrait": "Passeur dans l’âme. Même seul devant le gardien, il vérifie si tu es encore mieux placé.", "monthly": []}, {"id": "276751e6-d978-4401-ae66-be1f7bb81ffb", "portrait": "Il sait tout faire balle au pied. Il aurait pu passer pro. Vu tous les maillots floqués à son nom, on cherche encore dans quel grand club il a joué !", "monthly": ["Nou poko chwazi non ékip-la. Baptiste ja ni mayo-a épi non’y dèyè !", "Baptiste chanjé ékip a 8 h 59. A 9 h, flokay-la té ja sèk !", "Si ou lé sav ki klib ki ka jwé jòdi-a, ouvè lanmwa Baptiste !", "Tout klib ka chèché an vedèt. Baptiste ka chèché plas pou pann mayo’y !"]}, {"id": "2c61dc6c-28c8-4e5a-93e0-00f21df6ca62", "portrait": "Adroit devant le but. Une demi-occasion lui suffit pour trouver le petit filet.", "monthly": []}, {"id": "31501e4a-d5a5-4ef1-9720-587e7ea4b08a", "portrait": "Il te parle tout le match pour te faire perdre le fil. Parfois, c’est son équipe qui décroche !", "monthly": ["Riri ka kriyé « Annou alé ! » Nou ja rivé, i ka ankourajé nou toujou !", "Radyo Riri ka émet dépi chofaj-la. Pa ni piblisité, sé motivasion selman !", "Riri pran souf-li. Tout ékip-la pwofité pou di « Wi, coach ! »", "Lè Riri ka di « An ti mo avan match-la », asiz kò’w. Ou ké lévé doubout kon an lyon !"]}, {"id": "48daaf97-7330-4ce9-b77e-bc268e999048", "portrait": "Complet, décisif et excellent à la récupération. Même quand tu crois l’avoir passé, il lui reste un bout de pied.", "monthly": ["Ou pasé Andy ? Ou pasé kò’y. I rété bout soulié-a pou pasé !", "Andy an mitan téren-an, bout pyé’y ja ka défann anlè liy-lan !", "Ou té kwè pas-la té bon ? Andy lonjé gwo zotèy-li. Mèsi pou balon-an !", "Lè Andy ka achté kranpon, sé longè téren-an yo ka mandé’y !"]}, {"id": "4fdec598-a8e3-4931-84a2-343260e490e1", "portrait": "Il charbonne et sait tout faire. Il ne lui manque qu’un peu de réalisme devant le but pour être injouable.", "monthly": ["Thomax fè an sant, i kouri, i pran’y épi tèt-li. Ki moun ki fè pas-la ? Li menm !", "Nou konté twa Thomax anlè téren-an. Sé yonn sel ki ka kouri vit konsa !", "Thomax ka défann, i ka maké, i ka fè pas. Menm manch mayo’y ka fè misk !", "Lè Thomax ka di « Mwen ka kouvè’w », sé tout téren-an i ka kouvè !"]}, {"id": "53e371c7-3e85-4ad1-afca-8d072c0411f9", "portrait": "Dès qu’il touche le ballon, il n’entend plus personne. Tu peux toujours appeler, c’est son précieux !", "monthly": []}, {"id": "5fa98c03-2645-49a6-a118-3b487e1cf2b0", "portrait": "La force tranquille. C’est quand tu crois avoir le temps qu’il vient te piquer le ballon.", "monthly": ["Tout moun ka kriyé. Rasta fè an ti pas, tout bagay rantré an lod !", "Rasta sé fòs trankil-la. Menm balon-an ka kalmé lè i rivé an pyé’y.", "Pa ni bri, pa ni présion. Rasta ja réglé sa dépi avan nou mandé’y !", "Lè match-la ka chofé, ba Rasta balon-an. Mi klimatizè-a !"]}, {"id": "617b942b-26ca-48a6-bda7-5879f7105be8", "portrait": "Djoukeur professionnel. Son arme fatale, c’est le djouk. Même prévenu, tu pars du mauvais côté !", "monthly": []}, {"id": "6528bf55-f026-40f5-b006-d62a95afe835", "portrait": "La fougue du groupe. Il adore les sensations fortes et attaque les espaces à pleine vitesse.", "monthly": ["Biker wè twa défansè douvan’y. Pou’y, sé an ti pakou santé !", "Jo ka monté biznis lasimenn, dimanch sé vitès i ka monté !", "Biker pa bizwen motè. Ba’y an balon épi dé mèt pou pran balan !", "An ti pon, an kroché, an aksélérasion. Jo, sé SWÉ isi, sé pa rallye !"]}, {"id": "680d684f-7def-41a9-a2d9-8827318b40f3", "portrait": "Un toucher de balle tout en finesse et une frappe du droit qui change le rythme du match.", "monthly": ["Miguel lévé balon-an anlè tèt-ou. I ja pran mezi’w, i rété pou’y koud kostim-lan !", "Balon-an kolé an pyé Miguel… jis lè pyé dwèt-la désidé dékolé’y !", "An ti kroché Miguel, dé tras fren. Ki moun ki té di téren-an sé goudwon ?", "Miguel pasé balon-an anba janm-ou, i fè won, i pran’y. Tout sa san pèdi souri’y !"]}, {"id": "6a060e8e-c573-408e-a00d-d377b6a15f23", "portrait": "Dribbleur et buteur. Il élimine son vis-à-vis et peut faire basculer le match dans la foulée.", "monthly": []}, {"id": "6e635d72-0c4a-4181-b3fb-7d507b7998c8", "portrait": "Le défenseur qui n’abandonne jamais. Tu gagnes le premier duel, il est déjà là pour le deuxième.", "monthly": ["Mendy pèdi an balon ? Konté jis dé. Mi i ja viré épi’y !", "Lè nou ka di « fò nou ay o charbon », Mendy ja fini premié sèvis-li !", "Balon-an ka sòti, Mendy ka kouri dèyè’y. Menm an touch, i ka mété présion !", "Mendy ka fè travay pou dé. Ki moun ki ka péyé dézièm salè-a ?"]}, {"id": "6fe0ac3f-9dd6-4151-b6d0-57303343e7ce", "portrait": "Des réflexes à la Casillas. Tu lèves les bras pour fêter ton but et sa main surgit sur la ligne !", "monthly": []}, {"id": "76adb9eb-a327-4a7c-8aad-af0737fcdd83", "portrait": "Un calme trompeur et beaucoup d’adresse devant la cage. Il lui faut peu d’espace pour finir.", "monthly": ["Emrick pa présé. Balon-an non pli. Mé lè i ka frapé, ayayay !", "Ou ni tan pran an ti dlo, viré, Emrick ni balon-an toujou !", "Emrick ka maché dousman. Sé filé-a ki ka pran tout vitès-la !", "Dé jwè alé pran balon an pyé Emrick. Yo viré épi an bel istwa selman !"]}, {"id": "92735408-c67b-4c0a-835b-5340e849c793", "portrait": "Un charbonneur avec le coffre d’un sportif de haut niveau. Et quelle aisance balle au pied !", "monthly": []}, {"id": "c184cefa-675c-4022-88eb-b3494c9ad7c4", "portrait": "Gardien aux parades à la Casillas. Même les frappes qui filent en lucarne ne sont pas à l’abri de ses gants !", "monthly": []}, {"id": "d0cf68e8-21b3-4b5f-b980-1cdf8f6ad68d", "portrait": "Solide dans les duels. À chaque arrêt de jeu, les autres soufflent, lui enchaîne ses 15 pompes !", "monthly": ["Manu maké ! Nou poko fini kriyé « Goooool », i ja a 15 ponp !", "Arbit-la siflé an touch. Manu atè. Pa pè, sé 15 ponp-li i ka fè !", "Jenn papa-a solid ! An lanmen pou pòté bébé, lòt-la pou fè 15 ponp !", "An doub pou Manu, sa ka fè konbien ? Dé gol épi 30 ponp !"]}, {"id": "efde0d11-d758-4133-b1bd-216f04173633", "portrait": "Il sent le jeu et va droit à l’essentiel. Une valeur sûre pour rendre son équipe plus efficace.", "monthly": []}, {"id": "fc36cc8b-fa48-4e24-bfd5-64a651ea4c4e", "portrait": "Le président buteur. Tu le crois occupé à gérer le tournoi, il surgit au deuxième poteau !", "monthly": ["Forssa di tiraj-la fèt o aza. Mé aza-a ka kriyé’y « Présidan » ! 😂", "Machin-lan ka travay bien… jis lè Présidan-an ka di « lésé mwen wè sa » !", "Moboutou mandé an vòt. I genyen 35 a 0. Nou té 22 ! 😂", "Bukiele di tout moun lib chwazi… koulè chosèt-yo !", "Forssa pa ka chanjé rézilta. Sé rézilta-a ki ka chanjé lidé’y !", "Présidan-an lévé lanmen’y. Tout moun dakò. Ki té kèsion-an ? 😂", "Machin-lan mandé « Ès ou sé an robo ? » Forssa réponn « Non, sé mwen ki chèf ou ! »", "Moboutou di ni dé kandida. Forssa épi Présidan-an !", "Bukiele ba nou dwa palé. Mikwo-a kay limen apré match-la !", "Forssa di « Mwen pa touché ayen ! » Poutji souri-a cho konsa ? 😂", "Tiraj-la fèt an dirèk. Présidan-an té ja ni foto-a dépi yè !", "Lè Forssa ka pèd, menm kronomèt-la ka mandé si i pé siflé !", "Moboutou di manda’y ka fini dimanch. I pa di ki dimanch !", "Bukiele ouvè bwat a lidé-a. Sé li sèl ki ni laklé-a !", "Forssa mété machin-lan an mòd avion. Tout bon jwè ateri adan ékip-li !", "Présidan-an di « Dènié aksion ! » Sa ka fè twa kòné épi dé penalti !", "Yo mandé an tiraj san Forssa. Machin-lan di « Mot de passe ? » 😂", "Moboutou fè an sondaj. Ou ni lechwa ant « Wi » épi « Wi, Présidan » !", "Bukiele ka jwé an défans. Menm opozision-an pa ka pasé !", "Lè Forssa ka di « sé an ti bug », gadé bien ki ékip ou yé !"]}]$seed$) as v(id uuid,portrait text,monthly text[]) join public.players p on p.id=v.id where p.workspace_id='3a7b90b2-46a1-4125-9e6b-f580455b5cdb';
create function public.admin_portrait58(pid uuid, normal text default null, jokes text[] default null, previous jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare olddata jsonb;
begin
 if auth.uid() is null or private.is_platform_super_admin() is not true then raise exception 'Accès refusé';end if;
 perform 1 from public.players where id=pid for update;
 if not found then raise exception 'Joueur introuvable';end if;
 select jsonb_build_object('portrait',portrait,'monthly',monthly) into olddata from private.portraits58 where player_id=pid;
 olddata:=coalesce(olddata,'{"portrait":"","monthly":[]}'::jsonb);
 if normal is null then return olddata;end if;
 if previous is distinct from olddata then raise exception 'Fiche modifiée entre-temps. Rouvre la fiche.';end if;
 if length(normal)>240 or jokes is null or cardinality(jokes)>30 or exists(select from unnest(jokes) j where j is null or length(trim(j)) not between 1 and 240) or cardinality(jokes)<>(select count(distinct lower(trim(j))) from unnest(jokes) j) then raise exception 'Maximum 30 phrases distinctes de 240 caractères.';end if;
 insert into private.portraits58 values(pid,trim(normal),jokes) on conflict(player_id) do update set portrait=excluded.portrait,monthly=excluded.monthly;
 return jsonb_build_object('portrait',trim(normal),'monthly',jokes);
end $$;
revoke all on function public.admin_portrait58(uuid,text,text[],jsonb) from public,anon;
grant execute on function public.admin_portrait58(uuid,text,text[],jsonb) to authenticated;
create function public.my_portraits58() returns table(player_name text,group_name text,portrait text) language sql stable security definer set search_path='' as $$
 select p.name::text,w.name::text,x.portrait from private.portraits58 x join public.players p on p.id=x.player_id join public.global_player_profiles g on g.id=p.global_player_id join public.workspaces w on w.id=p.workspace_id where g.user_id=auth.uid() and x.portrait<>''
$$;
revoke all on function public.my_portraits58() from public,anon;
grant execute on function public.my_portraits58() to authenticated;
CREATE OR REPLACE FUNCTION public.swe_roster42(p_tournament uuid, p_token uuid, p_show boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare wid uuid; d date; ids uuid[]; mine uuid; result jsonb;
begin
 if p_tournament is null then
  select workspace_id, array(select (x->>'id')::uuid from jsonb_array_elements(entrants) x)
  into wid,ids from private.swe_test_rosters where workspace_id=p_token and private.is_workspace_admin(p_token);
  d:=current_date+7-extract(dow from current_date)::int;
 else
  select t.workspace_id,t.tournament_date into wid,d from public.tournaments t join public.workspaces w on w.id=t.workspace_id
  where t.id=p_tournament and w.public_enabled and w.public_token=p_token;
  select array_agg(tp.player_id) into ids from public.tournament_players tp where tp.tournament_id=p_tournament
  and (tp.present or tp.registration_status='waitlist') and tp.registration_status is distinct from 'cancelled';
  select p.id into mine from public.players p join public.global_player_profiles g on g.id=p.global_player_id
  where p.workspace_id=wid and p.id=any(ids) and g.user_id=auth.uid() limit 1;
 end if;
 if wid is null then return null; end if;
 if p_show is not null then
  if mine is null then raise exception 'Profil non lié'; end if;
  if p_show then
   insert into private.swe_returns42 values(p_tournament,mine,auth.uid(),now())
   on conflict(tournament_id,player_id) do update set owner_id=auth.uid(),opted_at=now();
  else delete from private.swe_returns42 where tournament_id=p_tournament and player_id=mine; end if;
 end if;
 with events as (
 select id,tournament_date as dt,dense_rank() over(order by tournament_date) as pos from public.tournaments
 where workspace_id=wid and status='finished' and tournament_date<d
 ), visits as (
 select tp.player_id as pid,e.*,lag(pos) over(partition by tp.player_id order by pos) as prev
 from events e join public.tournament_players tp on tp.tournament_id=e.id
 where tp.player_id=any(ids) and tp.present and coalesce(tp.registration_status::text,'') not in ('waitlist','cancelled')
 ), stats as (
 select pid,count(distinct id) n,max(dt) last_day,min(pos)=1 pioneer,count(*) filter(where pos>prev+1)>=2 sporadic
 from visits group by pid
 ), games as (
 select a.player_id,count(distinct m.id) total from events e join public.matches m on m.tournament_id=e.id
 join public.match_player_assignments a on a.match_id=m.id
 where m.status='finished' and a.team_id is not null and a.player_id=any(ids) group by a.player_id
 )
 select jsonb_object_agg(p.id,jsonb_build_object('portrait',x.portrait,'monthly',x.monthly,'n',coalesce(s.n,0),'last',s.last_day,'pioneer',s.pioneer,
 'sporadic',s.sporadic,'games',coalesce(g.total,0),'back',r.player_id is not null))
 into result from public.players p left join private.portraits58 x on x.player_id=p.id left join stats s on s.pid=p.id left join games g on g.player_id=p.id
 left join public.global_player_profiles gp on gp.id=p.global_player_id
 left join private.swe_returns42 r on r.player_id=p.id and r.tournament_id=p_tournament and r.owner_id=gp.user_id
 where p.workspace_id=wid and p.id=any(ids);
 return jsonb_build_object('mine',mine,'rows',coalesce(result,'{}'::jsonb));
end $function$

;
CREATE OR REPLACE FUNCTION public.manage_group_player_phrases_v1(p_player_id uuid, p_action text DEFAULT 'list'::text, p_phrase_id uuid DEFAULT NULL::uuid, p_phrase text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare wid uuid; clean text:=trim(coalesce(p_phrase,'')); affected integer;
begin
 if auth.uid() is null then raise exception 'Connexion requise' using errcode='42501';end if;
 select p.workspace_id into wid from public.players p where p.id=p_player_id and p.is_group_member is distinct from false;
 if wid is null or not (
 coalesce(private.is_platform_super_admin(),false) or private.is_workspace_admin(wid) or exists(select from public.workspace_members wm join public.coorganizer_permissions cp on cp.workspace_id=wm.workspace_id and cp.user_id=wm.user_id where wm.workspace_id=wid and wm.user_id=auth.uid() and wm.role='coorganizer' and wm.active=true and cp.can_edit_player_personal_info=true)
 ) then raise exception 'Accès refusé' using errcode='42501';end if;
 if p_action not in ('list','add','edit','delete') or p_action is null then raise exception 'Action inconnue';end if;
 if p_action<>'list' then
 perform 1 from public.players where id=p_player_id for update;
 if p_action in ('add','edit') and char_length(clean) not between 1 and 240 then raise exception 'La phrase doit contenir entre 1 et 240 caractères.';end if;
 if p_action='add' then
 if (select count(*) from private.swe_group_player_phrases where player_id=p_player_id)>=30 then raise exception '30 phrases maximum par joueur';end if;
 insert into private.swe_group_player_phrases(player_id,phrase,created_by) values(p_player_id,clean,auth.uid());
 elsif p_action='edit' then
 update private.swe_group_player_phrases set phrase=clean,updated_at=now() where id=p_phrase_id and player_id=p_player_id;
 get diagnostics affected=row_count;if affected=0 then raise exception 'Phrase introuvable';end if;
 elsif p_action='delete' then
 delete from private.swe_group_player_phrases where id=p_phrase_id and player_id=p_player_id;
 get diagnostics affected=row_count;if affected=0 then raise exception 'Phrase introuvable';end if;
 end if;
 end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'phrase',phrase,'created_at',created_at,'updated_at',updated_at) order by created_at desc,id),'[]'::jsonb) from private.swe_group_player_phrases where player_id=p_player_id);
end $function$
;
