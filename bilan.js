(async()=>{
'use strict';
const el=id=>document.getElementById(id),params=new URLSearchParams(location.search);
const demo=params.get('demo')==='1',id=params.get('id'),status=el('status'),form=el('form');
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
   const rows=[['Esprit sur le terrain',answers.spirit+' / 5','note'],
    ['Niveau de jeu',answers.level+' / 5','note'],
    ['Mon homme du match',vote('mvp'),'vote'],
    ['Meilleur gardien de mon équipe',vote('keeper'),'vote'],
    ['Blessure',injury[answers.injury]]];
   if(answers.injury==='injured_unavailable'){
    rows.push(['Durée estimée',answers.days==='unknown'?'Encore inconnue':answers.days+(+answers.days===1?' jour':' jours')]);
    if(answers.days!=='unknown')rows.push(['Reprise prévue',new Date(Date.now()+Number(answers.days)*86400000).toLocaleDateString('fr-FR',{timeZone:'America/Martinique'})]);
   }
   status.textContent='Envoi en cours…';
   if(!demo&&!(await review(answers))?.done)throw Error('Enregistrement non confirmé. Réessaie.');
   el('responses').replaceChildren(...rows.map(([label,value,kind])=>{
    const row=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
    row.className=kind||'';dt.textContent=label;dd.textContent=value;row.append(dt,dd);return row;
   }));
   status.textContent='';form.hidden=true;
   el('receipt').hidden=false;el('receipt').focus({preventScroll:true});window.scrollTo(0,0);
  }catch(err){status.textContent=err.message}finally{el('send').disabled=false}
 };
}catch(err){status.textContent=err.message}
})();
