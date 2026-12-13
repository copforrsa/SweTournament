import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import webpush from "npm:web-push@3.6.7";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"authorization, apikey, content-type"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async request=>{
 if(request.method==="OPTIONS")return new Response(null,{headers:cors});
 const publicKey=Deno.env.get("SWE_VAPID_PUBLIC_KEY")||"";
 if(request.method==="GET")return reply({enabled:!!(publicKey&&Deno.env.get('SWE_VAPID_PRIVATE_KEY')&&Deno.env.get('SWE_VAPID_CONTACT')),publicKey:publicKey||null});
 if(request.method!=="POST")return reply({error:"Method not allowed"},405);
 const header=request.headers.get("authorization")||"";
 const provided=header.startsWith("Bearer ")?header.slice(7).trim():"";
 if(!provided)return reply({error:"missing_bearer_authorization"},401);
 const privateKey=Deno.env.get("SWE_VAPID_PRIVATE_KEY")||"";
 const contact=Deno.env.get("SWE_VAPID_CONTACT")||"";
 if(!publicKey||!privateKey||!contact)return reply({error:"VAPID not configured"},503);
 const url=Deno.env.get("SUPABASE_URL")||"";
 // Authenticate against the database itself rather than comparing two environment copies of the key.
 // This table is explicitly inaccessible to anon/authenticated roles.
 const scheduled=provided.startsWith("dispatch-");
 const db=createClient(url,scheduled?(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||""):provided,{auth:{persistSession:false}});
 if(scheduled){
   const {data}=await db.from("swe_dispatch_ticket").delete().eq("id",provided.slice(9)).gt("expires",new Date().toISOString()).select("id").maybeSingle();
   if(!data)return reply({error:"invalid_ticket"},401);
 }
 const {error:authError}=await db.from("swe_push_subscriptions").select("id").limit(1);
 if(authError)return reply({error:"service_role_not_authorized_by_database"},401);
 webpush.setVapidDetails(contact,publicKey,privateKey);
 if(!scheduled){
 const {error:scheduleError}=await db.rpc("swe_schedule_tournament_start_notifications_v1");
 if(scheduleError)return reply({error:"tournament_schedule_failed",detail:scheduleError.message},500);
 }
 // The database claims each notification/device once per attempt across all dispatchers.
 let sent=0,expired=0,failed=0,maxId=0,processed=0;
 const started=Date.now();
 for(let batch=0;batch<25 && Date.now()-started<18000;batch++){
  const {data:jobs,error}=await db.rpc("swe_claim_push_batch_v2");
  if(error)return reply({error:"push_claim_failed"},500);
  if(!jobs?.length)break;
  processed+=jobs.length;
  await Promise.all(jobs.map(async event=>{
   maxId=Math.max(maxId,event.id);
   let status=200;
   try{
    await webpush.sendNotification({endpoint:event.endpoint,keys:{p256dh:event.p256dh,auth:event.auth_key}},
     JSON.stringify({title:event.title,body:event.body,url:event.has_review?"/bilan.html?id="+event.id:event.community_id?"/swe-public.html?swe="+event.community_id:"/?start=home",id:event.id}),{TTL:300,timeout:8500});
   }catch(err){
    status=Number(err?.statusCode)||0;
    if(status===200)status=0;
   }
   const result=await db.rpc("swe_finish_push_v2",{p_id:event.id,p_endpoint:event.endpoint,p_attempt:event.attempt,p_status:status});
   if(result.error){failed++;console.error("push_result_not_recorded",event.id,result.error.code);}
   else if(status===200)sent++;
   else if(status===404||status===410)expired++;
   else failed++;
  }));
  if(jobs.length<20)break;
 }
 return reply({max_id:maxId,sent,expired,failed,processed});
});
