(async()=>{
'use strict';
const el=id=>document.getElementById(id),params=new URLSearchParams(location.search);
const demo=params.get('demo')==='1',id=params.get('id'),status=el('status'),form=el('form');
// Local copy for the offline demo, grouped by score from 1 to 5.
const samples={
 "spirit": [
  [
   "Merci de le signaler. Au prochain SWÉ, un mot sympa après un duel peut changer l’ambiance.",
   "Ton avis compte. On peut tous commencer par applaudir une belle action, même en face.",
   "Un geste simple pour le prochain match ? Tendre la main à l’adversaire après un duel."
  ],
  [
   "Un peu plus d’encouragements et chacun pourra prendre plaisir à jouer.",
   "Au prochain SWÉ, un « bien joué » après une bonne passe peut donner le ton.",
   "Une idée pour souder le groupe ? Encourager celui qui vient de rater une occasion."
  ],
  [
   "L’esprit d’équipe se construit aussi entre les actions. Un petit mot à un coéquipier, et ça repart !",
   "Une bonne base pour le prochain SWÉ. Gardons le plaisir de jouer ensemble au centre du match.",
   "Le petit plus pour la prochaine fois ? Fêter la passe autant que le but !"
  ],
  [
   "Belle ambiance d’après ta note ! Voilà qui donne envie de remettre les crampons.",
   "De la compétition et du respect, c’est un beau mélange pour un SWÉ.",
   "Un beau 4 sur 5 pour l’esprit du match. Ça mérite une tournée de checks !"
  ],
  [
   "Le fair-play remporte la coupe aujourd’hui !",
   "Esprit au top ! C’est pour des matchs comme celui-là qu’on aime se retrouver.",
   "Note parfaite pour l’ambiance. Les deux équipes peuvent faire le tour d’honneur !"
  ]
 ],
 "level": [
  [
   "Le bon terrain pour prendre confiance, une passe après l’autre.",
   "À ce rythme, chacun peut prendre ses repères et tenter un premier dribble.",
   "Les automatismes commencent par des gestes simples. Vive les petites passes qui font avancer le jeu !"
  ],
  [
   "Un bon défi pour la prochaine fois ? Réussir un joli une-deux avec un coéquipier.",
   "De quoi prendre ses marques et oser un peu plus à chaque ballon.",
   "Quand le jeu se construit, chaque passe réussie donne confiance pour la suivante."
  ],
  [
   "Un niveau intermédiaire, idéal pour tester de nouvelles combinaisons.",
   "Assez de rythme pour se challenger et de la place pour tenter un beau geste !",
   "Le prochain défi collectif ? Enchaîner trois passes et une frappe !"
  ],
  [
   "Ça joue fort ! À ce niveau, un bon appel peut faire toute la différence.",
   "Un beau niveau de jeu. Le genre de match qui pousse à lever la tête avant de recevoir le ballon.",
   "Du beau football d’après ta note ! Il fallait sûrement avoir les yeux partout."
  ],
  [
   "Du très haut niveau ! Il ne manquait que les caméras pour le résumé du soir.",
   "Cinq sur cinq pour le jeu. On aurait dû vendre des places en tribune !",
   "À ce niveau, le prochain SWÉ mérite son propre commentateur !"
  ]
 ]
};
const support={
 "playable": [
  "Merci de nous avoir prévenus. Prends soin de toi, le prochain SWÉ peut attendre.",
  "On pense à toi, même quand tu dis que ça va aller. Prends ton temps !",
  "Le plus important, c’est toi. Le ballon, lui, saura patienter.",
  "On t’envoie de la force ! Ta place dans le groupe ne dépend pas du nombre de matchs que tu joues."
 ],
 "away": [
  "Bon rétablissement ! On te garde une place dans la bande et une boisson au frais pour la 3ᵉ mitan.",
  "Le prochain coup d’envoi peut attendre. On sera heureux de te retrouver quand tu te sentiras prêt !",
  "On t’envoie toute la force du groupe. Quel plaisir ce sera de te retrouver !",
  "Les crampons peuvent rester au placard un moment. Tu fais toujours partie de l’équipe !"
 ],
 "unknown": [
  "Pas besoin de fixer une date pour qu’on pense à toi. Bon rétablissement !",
  "Chaque chose en son temps. Le plaisir de se retrouver, lui, n’a pas de date limite.",
  "Prends le temps qu’il te faut. Avec ou sans crampons, tu fais partie de la bande !",
  "On t’envoie de la force pour la suite. Et pour la 3ᵉ mitan, tu es toujours le bienvenu !"
 ]
};
function remark(topic,score,phrases){
 if(topic==='injury'&&!phrases?.injury?.length)phrases={injury:support[score]};
 const pool=phrases?.[topic]?.length?phrases[topic]:samples[topic][Number(score)-1];
 const key=topic==='injury'?'swe:thanks:variant':'swe:remark:'+topic+':'+score;
 let last;
 try{last=sessionStorage.getItem(key)}catch{}
 const choices=pool.filter((x,i)=>topic==='injury'?String(i)!==last:x!==last);
 const text=choices[Math.floor(Math.random()*choices.length)]||pool[0];
 try{sessionStorage.setItem(key,topic==='injury'?String(pool.indexOf(text)):text)}catch{}
 return text;
}
let client;
async function review(answers=null){
 const {data,error}=await client.rpc('swe_review_v1',{p_notification:id,p_answers:answers});
 if(error)throw Error(error.message);
 return data;
}
try{
 let data;
 if(demo){
  el('notice').hidden=false;
  data={name:'SWÉ du dimanche · Exemple 5V5',players:['Noé','Léo','Mika','Sam','Enzo','Yanis','Tom','Jo','Mathis'].map((name,i)=>({name,id:i,team:i<4}))};
  el('next').href='bilan.html?demo=1';el('next').textContent='Refaire la démo';
 }else{
  if(!/^[0-9]+$/.test(id))throw Error('Ouvre le lien reçu après ton match.');
  await new Promise((ok,fail)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.112.4';s.onload=ok;s.onerror=()=>fail(Error('Connexion impossible. Recharge la page.'));document.head.append(s)});
  client=window.supabase?.createClient('https://fbppesfxkvledwjemwsn.supabase.co','sb_publishable_Kl3HDD4S08YC1EB-cWJKaQ_e9gCbygp',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}});
  if(!(await client.auth.getSession()).data.session)throw Error('Connecte-toi sur l’accueil SWÉ puis rouvre le bilan dans tes notifications.');
  data=await review();
 }
 if(data.done){status.textContent='Merci, ton bilan a déjà été enregistré.';return}
 el('name').textContent=data.name;
 for(const key of ['level','spirit'])for(let i=1;i<=5;i++){
  const label=document.createElement('label');
  label.innerHTML='<input type="radio" required name="'+key+'" value="'+i+'"><span>'+i+'</span>';
  el(key).append(label);
 }
 for(const p of data.players){
  el('mvp').add(new Option(p.name,p.id));
  if(p.team)el('keeper').add(new Option(p.name,p.id));
 }
 if(el('keeper').length===1){el('keeper').disabled=true;el('hint').textContent='Aucun coéquipier identifié pour le vote du gardien.'}
 status.textContent='';form.hidden=false;
 const duration=el('duration'),custom=el('customDays');
 function days(){return duration.value==='custom'?custom.value:duration.value}
 function preview(){
  const show=duration.value==='custom'&&!duration.disabled;
  custom.hidden=custom.disabled=!show;custom.required=show;
  const n=days();
  let msg='';
  if(n==='unknown')msg='Invitations suspendues jusqu’à ce que tu signales ton retour.';
  else if(n==='0')msg='Tu restes disponible pour les prochains SWÉ.';
  else if(Number.isInteger(+n)&&+n>0&&+n<=365){
   const date=new Date(Date.now()+Number(n)*86400000);
   msg='Reprise prévue le '+date.toLocaleDateString('fr-FR',{timeZone:'America/Martinique'})+'. Les invitations seront suspendues jusque-là.';
  }
  el('returnDate').textContent=msg;
 }
 form.querySelectorAll('[name=injury]').forEach(r=>r.onchange=()=>{
  const playing=r.value==='injured_playable',off=r.value==='injured_unavailable';
  el('absence').hidden=duration.disabled=!(playing||off);
  duration.required=off||playing;
  duration.options[1].disabled=!playing;duration.options[1].hidden=!playing;
  duration.value=playing?'0':'';custom.value='';preview();
 });
 duration.onchange=preview;custom.oninput=preview;
 form.onsubmit=async e=>{
  e.preventDefault();el('send').disabled=true;
  try{
   const answers=Object.fromEntries(new FormData(form));
   if(!duration.disabled){
    answers.days=days();
    answers.injury=answers.days==='0'?'injured_playable':'injured_unavailable';
   }
   const injury={no:'Non, tout va bien',skip:'Je préfère ne pas répondre',injured_playable:'Blessé, mais disponible',injured_unavailable:'Blessé et indisponible'};
   const vote=key=>answers[key]?el(key).selectedOptions[0].textContent:'Vote passé';
   const rows=[['Esprit sur le terrain',answers.spirit+' / 5','note','spirit'],
    ['Niveau de jeu',answers.level+' / 5','note','level'],
    ['Mon homme du match',vote('mvp'),'vote'],
    ['Meilleur gardien de mon équipe',vote('keeper'),'vote'],
    ['Blessure',injury[answers.injury]]];
   if(answers.injury==='injured_unavailable'){
    rows.push(['Durée estimée',answers.days==='unknown'?'Encore inconnue':answers.days+(+answers.days===1?' jour':' jours')]);
    if(answers.days!=='unknown')rows.push(['Reprise prévue',new Date(Date.now()+Number(answers.days)*86400000).toLocaleDateString('fr-FR',{timeZone:'America/Martinique'})]);
   }
   const situation=answers.injury==='injured_playable'?'playable':answers.injury==='injured_unavailable'?(answers.days==='unknown'?'unknown':'away'):null;
   status.textContent='Envoi en cours…';
   const result=demo?{done:true}:await review(answers);
   if(!result?.done)throw Error('Enregistrement non confirmé. Réessaie.');
   el('responses').replaceChildren(...rows.map(([label,value,kind,key])=>{
    const row=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
    row.className=kind||'';dt.textContent=label;dd.textContent=value;
    if(kind==='note'){
     const hint=document.createElement('small');hint.textContent=remark(key,answers[key],result.phrases);dt.append(hint);
    }
    row.append(dt,dd);return row;
   }));
   el('support').hidden=!situation;
   el('support').textContent=situation?remark('injury',situation,result.phrases):'';
   status.textContent='';form.hidden=true;
   el('receipt').hidden=false;el('receipt').focus({preventScroll:true});window.scrollTo(0,0);
  }catch(err){status.textContent=err.message}finally{el('send').disabled=false}
 };
}catch(err){status.textContent=err.message}
})();
