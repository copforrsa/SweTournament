'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('simple SWÉ creator uses super-admin pitch list and a public link',()=>{
 const page=read('simple-swe-page-v4350.js');
 assert.match(page,/swe4351Terrain"[^>]*><option/);
 assert.match(page,/v\.item\.pitches/);
 assert.match(page,/data-simple-copy/);
 assert.match(page,/swe-public\.html\?swe=/);
 assert.match(page,/showCreatedLink\(data\?\.id,visibility\)/);
});
test('public registration offers name-only guest and account sign-in',()=>{
 const html=read('swe-public.html'),js=read('swe-public.js');
 assert.match(html,/id="guestForm"/);
 assert.match(html,/id="loginForm"/);
 assert.match(js,/public_join_community_swe_guest_v2/);
 assert.match(js,/public_join_community_swe_member_v1/);
});
test('migration enforces rates, capacity, and anonymous role isolation',()=>{
 const sql=read('supabase/migrations/20261103160000_community_swe_public_links_weekend_rates.sql');
 assert.match(sql,/extract\(isodow from v_local\) in \(6,7\) then 500/);
 assert.match(sql,/time '21:30' then 700/);
 assert.match(sql,/for update/);
 assert.match(sql,/revoke all on function public.public_join_community_swe_member_v1\(uuid\) from public,anon,authenticated/);
 assert.match(sql,/guest_names/);
});
test('weekday rates before 21:30 are 10 euros',()=>{assert.match(read('simple-swe-page-v4350.js'),/time>='21:30'\?700:1000/);assert.match(read('supabase/migrations/20261103170000_community_swe_weekday_10eur.sql'),/then 700 else 1000 end;/);});

test('create action is visible after invitation stage and supports WhatsApp',()=>{
 const page=read('simple-swe-page-v4350.js');
 const stage=page.indexOf('id="swe4351OrganizerSection"');
 const action=page.indexOf('id="swe4351ActionStep"');
 const mine=page.indexOf('id="swe4351Mine"');
 assert.ok(stage>=0&&action>stage&&mine>action);
 assert.match(page,/id="swe4351CreatePrimary"/);
 assert.match(page,/data-simple-whatsapp/);
 assert.match(page,/https:\/\/wa\.me\/\?text=/);
 const bundle=read('assets/generated/swe-runtime-r550-part3.js');
 assert.match(bundle,/id="swe4351CreatePrimary"/);
});
test('team generation requires complete roster and limits play to 5 against 5',()=>{
 const page=read('simple-swe-page-v4350.js');
 const sql=read('supabase/migrations/20261103180000_simple_swe_team_generation.sql');
 assert.match(page,/generate_community_swe_teams_v1/);
 assert.match(sql,/v_count<>v_swe.max_players/);
 assert.match(sql,/where num<=10 and num%2=1/);
 assert.match(sql,/where num<=10 and num%2=0/);
 assert.match(sql,/where num>10/);
 assert.match(sql,/swe_guest_roster_invalidate_teams/);
});
test('sign-in alone never registers, a confirmed player can leave a full game only with a reason',async()=>{
 const {JSDOM}=require('jsdom');
 const dom=new JSDOM(read('swe-public.html'),{url:'https://app.swetournament.fr/swe-public.html?swe='+'a'.repeat(36),runScripts:'outside-only'});
 const w=dom.window,d=w.document,el=id=>d.getElementById(id);
 let signed=false,joined=false;const actions=[];
 const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
 w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:signed}}),signInWithPassword:async()=>{signed=true;return {}}},rpc:async(method,args)=>{
   if(method==='public_community_swe_details_v2')return {data:{available:true,title:'Match',start_at:'2027-01-01',players:['Test'],max_players:2,remaining:joined?0:1,confirmed:joined?2:1,my_status:joined?'confirmed':null,late_if_leave:joined}};
   actions.push([method,args.p_reason]);joined=method==='public_join_community_swe_member_v1';return {data:joined?'registered':{late:true}};
 }})};
 try{
  w.eval(read('swe-public.js'));await tick();
  el('email').value='test@example.org';el('password').value='mock';d.querySelector('#loginForm button').click();await tick();
  assert.equal(signed,true);assert.equal(actions.length,0);
  el('memberJoin').click();await tick();assert.equal(actions.length,1);
  assert.equal(el('withdraw').hidden,false);assert.equal(el('join').classList.contains('hidden'),false);
  el('leave').click();el('leaveConfirm').click();await tick();assert.equal(actions.length,1);
  el('reason').value='Empêchement';el('leaveConfirm').click();await tick();
  assert.deepEqual(actions[1],['withdraw_from_community_swe','Empêchement']);
  assert.equal(el('withdraw').hidden,true);assert.match(el('feedback').textContent,/dernière minute/);
 }finally{w.close()}
});
