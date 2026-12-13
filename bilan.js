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
  el('send').textContent='Tester mon bilan →';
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
 form.onsubmit=async e=>{
  e.preventDefault();el('send').disabled=true;
  try{
   if(!demo)await review(Object.fromEntries(new FormData(form)));
   status.textContent=demo?'Test réussi. Aucune donnée enregistrée.':'Merci pour ton bilan !';
   if(!demo)form.hidden=true;
  }catch(err){status.textContent=err.message}finally{el('send').disabled=false}
 };
}catch(err){status.textContent=err.message}
})();
