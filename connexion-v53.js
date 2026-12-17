(()=>{'use strict';const base=location.origin+'/';const app=()=>{try{sessionStorage.setItem('swe_auth_app_return_v53','1')}catch(_){}const u=new URL(base);for(const [k,v] of new URLSearchParams(location.search)){if(!['logout','signup','provider'].includes(k))u.searchParams.set(k,v)}return u.toString()};const client=window.supabase.createClient('https://fbppesfxkvledwjemwsn.supabase.co','sb_publishable_Kl3HDD4S08YC1EB-cWJKaQ_e9gCbygp',{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});const E=id=>document.getElementById(id),status=message=>{E('status').textContent=message||''},busy=v=>{E('login').disabled=v;E('login').textContent=v?'Connexion…':'Se connecter'};const error=e=>{status(e?.message||'Connexion momentanément impossible. Réessaie.')};(async()=>{try{const {data}=await client.auth.getSession();if(data?.session)location.replace(app())}catch(_){}})();E('loginForm').onsubmit=async event=>{event.preventDefault();busy(true);status('');try{const {error:e}=await client.auth.signInWithPassword({email:E('email').value.trim(),password:E('password').value});if(e)error(e);else location.replace(app())}catch(e){error(e)}finally{busy(false)}};for(const provider of ['google','apple'])E(provider).onclick=async()=>{status('');try{const {error:e}=await client.auth.signInWithOAuth({provider,options:{redirectTo:app()}});if(e)error(e)}catch(e){error(e)}};E('forgot').onclick=async()=>{const email=E('email').value.trim();if(!email){status('Renseigne ton adresse e-mail ci-dessus.');E('email').focus();return}const {error:e}=await client.auth.resetPasswordForEmail(email,{redirectTo:app()});if(e)error(e);else status('Un lien de récupération a été envoyé si cette adresse est reconnue.')};const form=E('registerForm'),pwd=E('regPassword'),confirmPwd=E('confirmPassword'),submit=E('createAccount');
let pending=false,settings;
function showRegistration(active){
 if(pending)return;
 E('signin').hidden=active;E('register').hidden=!active;
 document.querySelector('h1').textContent=active?'Créer mon compte':'Bienvenue 👋';
 document.querySelector('header p').textContent=active?'Rejoins les joueurs SWÉ.':'Retrouve tes SWÉs, tes équipes et tes stats.';
 document.title=(active?'Inscription':'Connexion')+' • SWÉ Tournament';
 status('');E('status').classList.remove('success79');
 E('password').value='';
 form.reset();form.hidden=false;pwd.type=confirmPwd.type='password';
 confirmPwd.setCustomValidity('');E('displayName').setCustomValidity('');
 if(active){
  E('regEmail').value=E('email').value.trim();
  settings=client.rpc('get_platform_public_settings').then(({data,error})=>{
   const required=!!error||data?.consent_gate_enabled!==false;
   E('termsRow').hidden=!required;E('terms').required=required;
  }).catch(()=>{E('termsRow').hidden=false;E('terms').required=true});
 }
 window.scrollTo(0,0);
}
function change(active){
 if(pending)return;
 const u=new URL(location.href);
 if(active)u.searchParams.set('signup','1');else u.searchParams.delete('signup');
 history.pushState(null,'',u);showRegistration(active);
}
const fromUrl=()=>showRegistration(new URLSearchParams(location.search).get('signup')==='1');
E('signup').onclick=()=>change(true);
E('backLogin').onclick=()=>change(false);
window.addEventListener('popstate',fromUrl);
E('reveal').onchange=()=>{pwd.type=confirmPwd.type=E('reveal').checked?'text':'password'};
for(const field of [pwd,confirmPwd])field.oninput=()=>confirmPwd.setCustomValidity('');
E('displayName').oninput=()=>E('displayName').setCustomValidity('');
form.onsubmit=async ev=>{
 ev.preventDefault();if(pending)return;
 pending=true;submit.disabled=true;E('backLogin').disabled=true;status('');
 try{
  await settings;
  const name=E('displayName').value.trim(),email=E('regEmail').value.trim().toLowerCase();
  E('displayName').setCustomValidity(name?'':'Indique ton prénom ou ton pseudo.');
  confirmPwd.setCustomValidity(pwd.value===confirmPwd.value?'':'Les deux mots de passe doivent être identiques.');
  if(!form.reportValidity())return;
  submit.textContent='Création en cours…';
  const data={display_name:name,swe_level10:Number(E("level80").value)};
  if(E('terms').checked)Object.assign(data,{swe_consent_accepted:true,swe_terms_version:'2026-09-05-beta',swe_privacy_version:'2026-09-05-beta'});
  const redirect=new URL(app());redirect.searchParams.delete('code');
  const result=await client.auth.signUp({email,password:pwd.value,options:{emailRedirectTo:redirect.href,data}});
  if(result.error)throw result.error;
  pwd.value=confirmPwd.value='';E('email').value=email;
  if(result.data.session){location.replace(redirect.href);return}
  form.hidden=true;E('status').classList.add('success79');
  status('Vérifie ta boîte mail et tes indésirables. Si ton adresse est nouvelle, ouvre le lien de confirmation. Si tu as déjà un compte, connecte-toi.');
 }catch(e){
  const messages={weak_password:'Choisis un mot de passe plus robuste.',email_address_invalid:'Vérifie ton adresse e-mail.',over_email_send_rate_limit:'Patiente quelques minutes avant de réessayer.',user_already_exists:'Cette adresse est déjà utilisée. Connecte-toi ou utilise « Mot de passe oublié ».'};
  status(messages[e.code]||'Inscription impossible pour le moment. Réessaie dans quelques instants.');
 }finally{pending=false;submit.disabled=false;E('backLogin').disabled=false;submit.textContent='Créer mon compte →'}
};
if(new URLSearchParams(location.search).get('signup')==='1')fromUrl();
})();
