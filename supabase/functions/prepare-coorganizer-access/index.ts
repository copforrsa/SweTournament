import { createClient } from 'npm:@supabase/supabase-js@2';

const allowedOrigins=new Set(['https://swetournament.fr','https://www.swetournament.fr','https://app.swetournament.fr']);
function headers(origin:string){return {'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Pragma':'no-cache','Vary':'Origin'}}
function json(origin:string,body:any,status=200){return new Response(JSON.stringify(body),{status,headers:headers(origin)})}
function securePassword(){
  const upper='ABCDEFGHJKLMNPQRSTUVWXYZ', lower='abcdefghijkmnopqrstuvwxyz', nums='23456789', sym='!@#$%*-_';
  const all=upper+lower+nums+sym;
  const pick=(s:string)=>s[crypto.getRandomValues(new Uint32Array(1))[0]%s.length];
  const chars=[pick(upper),pick(lower),pick(nums),pick(sym)];
  while(chars.length<18) chars.push(pick(all));
  for(let i=chars.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[chars[i],chars[j]]=[chars[j],chars[i]]}
  return chars.join('');
}

Deno.serve(async(req)=>{
  const origin=(req.headers.get('origin')||'').replace(/\/$/,'');
  if(req.method==='OPTIONS') return allowedOrigins.has(origin)?new Response(null,{status:204,headers:headers(origin)}):new Response(null,{status:403});
  if(req.method!=='POST') return json(origin,{error:'Méthode non autorisée'},405);
  if(!allowedOrigins.has(origin)) return json(origin,{error:'Origine non autorisée'},403);
  try{
    const url=Deno.env.get('SUPABASE_URL'), key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if(!url||!key) throw new Error('Configuration serveur incomplète');
    const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
    const body=await req.json();
    const invite=String(body.invite||'').trim();
    const email=String(body.email||'').trim().toLowerCase();
    if(!/^[0-9a-f-]{36}$/i.test(invite)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(origin,{error:'Invitation invalide'},400);

    const {data:state,error:checkError}=await admin.rpc('get_coorganizer_invite_auth_state',{p_invite:invite,p_email:email});
    if(checkError) throw checkError;
    if(!state?.valid) return json(origin,{error:'Invitation invalide ou déjà utilisée'},409);
    const signIn=()=>json(origin,{code:'account_exists',error:'Connecte-toi avec ton mot de passe SWÉ habituel.'},409);
    if(state.account_exists) return signIn();

    const password=securePassword();
    const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{source:'swe_coorganizer_invite'}});
    if(error){
      if(error.code==='email_exists'||error.code==='user_already_exists') return signIn();
      throw error;
    }
    const user=data.user;
    if(!user) throw new Error('Création du compte impossible');
    const {data:existing}=await admin.from('global_player_profiles').select('id').eq('user_id',user.id).maybeSingle();
    if(!existing){
      let publicId='';
      for(let i=0;i<10;i++){
        publicId='SWE-'+crypto.randomUUID().replaceAll('-','').slice(0,8).toUpperCase();
        const {data:taken}=await admin.from('global_player_profiles').select('id').eq('public_player_id',publicId).maybeSingle();
        if(!taken) break;
      }
      await admin.from('global_player_profiles').insert({user_id:user.id,public_player_id:publicId,display_name:email.split('@')[0]});
    }
    return json(origin,{ok:true,email,password,created:true,message:'Accès sécurisé préparé'});
  }catch{
    return json(origin,{error:'Préparation de l’accès indisponible. Réessaie dans un instant.'},500);
  }
});
