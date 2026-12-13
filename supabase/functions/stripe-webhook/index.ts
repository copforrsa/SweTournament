import { createClient } from 'npm:@supabase/supabase-js@2';

function hex(buf:ArrayBuffer){return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('')}
function safeEq(a:string,b:string){if(a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0}
async function verify(raw:string,sig:string,secret:string){
  const parts=sig.split(',').map(x=>x.trim());
  const t=parts.find(x=>x.startsWith('t='))?.slice(2);
  const vals=parts.filter(x=>x.startsWith('v1=')).map(x=>x.slice(3));
  if(!t||!vals.length) return false;
  if(Math.abs(Date.now()/1000-Number(t))>300) return false;
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const digest=hex(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(`${t}.${raw}`)));
  return vals.some(v=>safeEq(v,digest));
}
Deno.serve(async(req)=>{
  if(req.method!=='POST') return new Response('Method not allowed',{status:405});
  const secret=Deno.env.get('STRIPE_WEBHOOK_SECRET');
  if(!secret) return new Response('Webhook secret missing',{status:500});
  const raw=await req.text();
  const sig=req.headers.get('stripe-signature')||'';
  if(!(await verify(raw,sig,secret))) return new Response('Invalid signature',{status:400});
  try{
    const evt=JSON.parse(raw);
    const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const obj=evt?.data?.object||{};
    if(evt.type==='checkout.session.completed' || evt.type==='checkout.session.async_payment_succeeded'){
      if(obj?.metadata?.type==='swe_cooler' && obj.payment_status==='paid'){
        if(!obj.livemode)return Response.json({received:true});
        if(obj.mode!=='payment'||obj.amount_total!==150||obj.currency!=='eur')throw Error('Invalid cooler payment');
        const {error}=await admin.rpc('swe_cooler_paid',{p_id:obj.metadata.swe_id,p_owner:obj.metadata.owner_id,p_session:obj.id});
        if(error)throw error;
        return Response.json({received:true});
      }
      if(obj?.metadata?.type==='swe_complex_reservation' && obj?.metadata?.subscription_row_id){
        await admin.from('sports_complex_reservation_subscriptions').update({status:'active',stripe_customer_id:typeof obj.customer==='string'?obj.customer:null,stripe_subscription_id:typeof obj.subscription==='string'?obj.subscription:null,updated_at:new Date().toISOString()}).eq('id',obj.metadata.subscription_row_id);
      }
      if(obj?.metadata?.type==='swe_organizer_subscription' && obj?.metadata?.intent_id){
        const {error}=await admin.rpc('finalize_organizer_checkout_intent',{
          p_intent_id:obj.metadata.intent_id,
          p_stripe_customer_id:typeof obj.customer==='string'?obj.customer:null,
          p_stripe_subscription_id:typeof obj.subscription==='string'?obj.subscription:null,
          p_contact_email:obj.customer_details?.email||obj.customer_email||null
        });
        if(error) throw error;
      }
      const pid=obj?.metadata?.payment_id;
      if(pid){
        await admin.from('stripe_payments').update({status:'paid',stripe_payment_intent_id:typeof obj.payment_intent==='string'?obj.payment_intent:null,payer_email:obj.customer_details?.email||obj.customer_email||null,paid_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',pid);
      }
    } else if(evt.type==='checkout.session.async_payment_failed'){
      if(obj?.metadata?.type==='swe_complex_reservation' && obj?.metadata?.subscription_row_id){await admin.from('sports_complex_reservation_subscriptions').update({status:'incomplete',updated_at:new Date().toISOString()}).eq('id',obj.metadata.subscription_row_id)}
      if(obj?.metadata?.type==='swe_organizer_subscription' && obj?.metadata?.intent_id){await admin.from('organizer_checkout_intents').update({status:'incomplete',updated_at:new Date().toISOString()}).eq('id',obj.metadata.intent_id)}
      const pid=obj?.metadata?.payment_id;
      if(pid) await admin.from('stripe_payments').update({status:'failed',updated_at:new Date().toISOString()}).eq('id',pid);
    } else if(evt.type==='customer.subscription.updated' || evt.type==='customer.subscription.deleted'){
      if(obj?.metadata?.type==='swe_complex_reservation' && obj?.metadata?.subscription_row_id){const mapped=evt.type==='customer.subscription.deleted'?'canceled':(obj.status==='active'||obj.status==='trialing'?'active':obj.status==='past_due'?'past_due':'incomplete');await admin.from('sports_complex_reservation_subscriptions').update({status:mapped,stripe_customer_id:typeof obj.customer==='string'?obj.customer:null,stripe_subscription_id:obj.id||null,current_period_end:obj.current_period_end?new Date(obj.current_period_end*1000).toISOString():null,auto_renew:evt.type!=='customer.subscription.deleted'&&!obj.cancel_at_period_end,updated_at:new Date().toISOString()}).eq('id',obj.metadata.subscription_row_id)}
      if(obj?.metadata?.type==='swe_organizer_subscription' && obj?.metadata?.intent_id){
        const mapped=evt.type==='customer.subscription.deleted'?'canceled':(obj.status==='active'||obj.status==='trialing'?'active':obj.status==='past_due'?'past_due':'incomplete');
        await admin.from('organizer_checkout_intents').update({status:mapped,stripe_customer_id:typeof obj.customer==='string'?obj.customer:null,stripe_subscription_id:obj.id||null,updated_at:new Date().toISOString()}).eq('id',obj.metadata.intent_id);
        const {data:intent}=await admin.from('organizer_checkout_intents').select('workspace_id,plan_code').eq('id',obj.metadata.intent_id).maybeSingle();
        if(intent?.workspace_id&&evt.type==='customer.subscription.deleted'){
          await admin.from('workspace_commercial_access').update({last_paid_plan:intent.plan_code||null,subscription_plan:'free',downgraded_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('workspace_id',intent.workspace_id);
        }
      }
    } else if(evt.type==='payment_intent.payment_failed'){
      await admin.from('stripe_payments').update({status:'failed',updated_at:new Date().toISOString()}).eq('stripe_payment_intent_id',obj.id);
    } else if(evt.type==='charge.refunded'){
      const status=(obj.amount_refunded&&obj.amount_refunded<obj.amount)?'partially_refunded':'refunded';
      await admin.from('stripe_payments').update({status,updated_at:new Date().toISOString()}).eq('stripe_payment_intent_id',obj.payment_intent);
    } else if(evt.type==='account.updated'){
      await admin.from('workspace_billing').update({connect_details_submitted:!!obj.details_submitted,connect_charges_enabled:!!obj.charges_enabled,connect_payouts_enabled:!!obj.payouts_enabled,updated_at:new Date().toISOString()}).eq('stripe_connect_account_id',obj.id);
    }
    return new Response(JSON.stringify({received:true}),{headers:{'Content-Type':'application/json'}});
  }catch(e){console.error('[stripe-webhook]',e);return new Response(e instanceof Error?e.message:String(e),{status:500})}
});
