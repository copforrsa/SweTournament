import Stripe from 'npm:stripe@17.7.0';
import {createClient} from 'npm:@supabase/supabase-js@2';
const app='https://app.swetournament.fr';
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||app;
 if(![app,'https://swetournament.fr','https://www.swetournament.fr'].includes(origin))return new Response(null,{status:403});
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store'};
 const reply=(body:object,status=200)=>Response.json(body,{status,headers});
 if(req.method==='OPTIONS')return new Response(null,{headers,status:204});
 if(req.method!=='POST')return reply({},405);
 try{
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
  const token=(req.headers.get('authorization')||'').replace(/^Bearer /i,'');
  if(!token)return reply({},401);
  const key=Deno.env.get('SWE_COOLER_STRIPE_SECRET')||Deno.env.get('STRIPE_SECRET_KEY')||'';
  const live=/^(sk|rk)_live_/.test(key);
  const test=/^(sk|rk)_test_/.test(key);
  if(!test&&!live)return reply({unavailable:true});
  const stripe=new Stripe(key,{apiVersion:'2024-12-18.acacia'});
  async function checkOrder(order){
   const old=await stripe.checkout.sessions.retrieve(order.session_id);
   if(old.livemode===live&&old.mode==='payment'&&old.payment_status==='paid'&&old.amount_total===150&&old.currency==='eur'&&old.metadata?.type==='swe_cooler'&&old.metadata.owner_id===order.owner_id&&old.metadata.swe_id===order.swe_id){
    const {error}=await db.rpc(test?'swe_cooler_test_confirm':'swe_cooler_paid',{p_id:order.swe_id,p_owner:order.owner_id,p_session:old.id});
    if(error)throw error;
    return {active:true,test};
   }
   if(old.status==='open')return {url:old.url,test};
   if(old.status!=='expired')return {pending:true};
   return null;
  }
  if(token.startsWith('check-')){
   const {data:ticket}=await db.from('swe_cooler_ticket').delete().eq('id',token.slice(6)).gt('expires',new Date().toISOString()).select('id').maybeSingle();
   if(!ticket)return reply({},401);
   const {ids}=await req.json();
   const {data:orders,error}=await db.from('swe_cooler_orders').select('*').in('swe_id',ids).is('paid_at',null).limit(15);
   if(error)throw error;
   await Promise.all(orders.map(checkOrder));
   return reply({checked:orders.length});
  }
  const {data:{user}}=await db.auth.getUser(token);
  if(!user||user.is_anonymous)return reply({},401);
  const {id,verify,expectedTest}=await req.json();
  const {data:m}=await db.from('community_swes').select('id,third_half_active,creator_user_id,status').eq('id',id).eq('creator_user_id',user.id).single();
  if(!m||m.status!=='open')return reply({},403);
  if(m.third_half_active)return reply({active:true});
  const player=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false}});
  const {data:included,error:accessErr}=await player.rpc('community_swe_third_half_entitlement_v1');
  if(accessErr)throw accessErr;
  if(included)return reply({included:true});
  if(!verify&&expectedTest!==test)return reply({error:'Mode modifié'},409);
  const {data:prior,error:readError}=await db.from('swe_cooler_orders').select('*').eq('swe_id',m.id).maybeSingle();
  if(readError)throw readError;
  if(prior?.paid_at)return reply({active:true});
  if(test&&prior?.test_confirmed_at)return reply({active:true,test});
  if(prior?.session_id?.startsWith(test?'cs_test_':'cs_live_')){
   const existing=await checkOrder(prior);
   if(existing)return reply(existing);
  }
  if(verify)return reply({active:false,test});
  const back=origin+'/?start=player&cooler='+m.id;
  const session=await stripe.checkout.sessions.create({
   mode:'payment',payment_method_types:['card'],metadata:{type:'swe_cooler',swe_id:m.id,owner_id:user.id},
   line_items:[{quantity:1,price_data:{currency:'eur',unit_amount:150,product_data:{name:test?'TEST · SWÉ · 3e mitan':'SWÉ · 3e mitan',description:'Pour ce match uniquement · sans abonnement'}}}],
   success_url:back+'&result=success',cancel_url:back+'&result=cancel'
  },{idempotencyKey:'cooler-'+m.id+'-'+(prior?.session_id||'first')});
  if(session.livemode!==live)return reply({unavailable:true});
  const {error}=await db.from('swe_cooler_orders').upsert({swe_id:m.id,owner_id:user.id,session_id:session.id,check_count:0,checked_at:null});
  if(error)throw error;
  return reply({url:session.url,test});
 }catch(e){console.error('cooler_checkout',e?.code||'unknown');return reply({error:'Paiement indisponible'},500)}
});
