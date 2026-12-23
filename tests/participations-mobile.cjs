const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const origin = 'https://swe-test.local';
function mockApi(role) {
 const admin=role==='admin', allowed=role!=='ordinary';
 const data={
  swe_fund_entries:[],swe_fund_budgets:[],
  swe_fund_settings:[{workspace_id:'w',season_id:'s',starts_on:'2027-01-01',tournament_cents:100,pack_cents:800}],
  swe_fund_delegates:[{user_id:'delegate',granted_at:'2026-12-23'}]
 };
 const catalog={admin,seasons:[{id:'s',name:'Saison 2',starts_on:'2026-12-06',ends_on:'2027-03-05',is_active:true}],players:[{id:'p',name:'Membre test',active:true},{id:'q',name:'Autre membre',active:true}],tournaments:[{id:'t',name:'SWÉ de janvier',date:'2027-01-03',season_id:'s',participants:['p','q']}],candidates:[{user_id:'delegate',name:'Responsable caisse'}]};
 return {
 auth:{getUser:async()=>({data:{user:{id:role}}}),onAuthStateChange:()=>{}},
 rpc:async(name)=>({data:name==='swe_fund_groups'?(allowed?[{id:'w',name:'Tournoi test',admin}]:[]):catalog}),
 from(name){
  let filters=[],action='select',payload;
  const rows=()=>data[name].filter(x=>filters.every(([k,v])=>x[k]===v));
  const q={select:()=>q,eq:(k,v)=>(filters.push([k,v]),q),order:()=>q,
   insert:p=>(action='insert',payload=p,q),upsert:p=>(action='upsert',payload=p,q),
   update:p=>(action='update',payload=p,q),delete:()=>(action='delete',q),
   then(resolve){let answer=[];if(action==='select')answer=structuredClone(rows());
    else if(action==='insert'){const row={id:'r'+(data[name].length+1),created_at:new Date().toISOString(),...payload};data[name].push(row);answer=[row]}
    else if(action==='update'){answer=rows();answer.forEach(x=>Object.assign(x,payload))}
    else if(action==='upsert'){const old=data[name].find(x=>x.workspace_id===payload.workspace_id&&x.season_id===payload.season_id);if(old)Object.assign(old,payload);else data[name].push(payload)}
    else if(action==='delete'){data[name]=data[name].filter(x=>!rows().includes(x))}
    resolve({data:answer,error:null});
   }};return q;
 }
 }
}
async function run(){
 const browser=await chromium.launch();
 try {
  for(const [role,width] of [['delegate',375],['delegate',390],['admin',360],['ordinary',390]]){
   const page=await browser.newPage({...devices['iPhone 13'],viewport:{width,height:844},deviceScaleFactor:1});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async r=>{
    const url=new URL(r.request().url());
    if(url.hostname==='cdn.jsdelivr.net')return r.fulfill({contentType:'application/javascript',body:'window.supabase={createClient:()=>('+mockApi.toString()+')('+JSON.stringify(role)+')}'});
    const p=path.join(root,url.pathname.replace(/^\//,''));
    if(p.startsWith(root+path.sep)&&fs.existsSync(p)&&fs.statSync(p).isFile())return r.fulfill({path:p});
    return r.fulfill({status:404,body:''});
   });
   await page.goto(origin+'/participations.html');
   if(role==='ordinary') {
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('réservé'));
    assert.equal(await page.locator('#app').isVisible(),false);
    assert.equal(await page.locator('#receiptList').count(),0);
   } else {
    await page.locator('#receiveForm').waitFor();
    assert.equal(await page.locator('#delegates').isVisible(),role==='admin');
    const noOverflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'horizontal overflow at '+width);
    await noOverflow();
    // Record a season pack once.
    await page.locator('#payer').selectOption('p');
    await page.locator('#receiveForm button').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='Enregistrement confirmé.');
    assert.match(await page.locator('#receiptList').innerText(),/Contribution enregistrée/);
    await page.locator('#scope').selectOption('t');
    assert.match(await page.locator('#scopeSummary').innerText(),/2 participants/);
    assert.match(await page.locator('#receiptList').innerText(),/Pack saison enregistré/);
    await page.locator('#payer').selectOption('q');
    await page.locator('#payAmount').fill('30');
    await page.locator('#receiveForm button').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='Enregistrement confirmé.');
    assert.match(await page.locator('#receiptList').innerText(),/30,00/);
    await page.locator('#cooler').fill('20');
    await page.locator('#prize').fill('10');
    await page.locator('#budgetForm button').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='Enregistrement confirmé.');
    assert.match(await page.locator('#allocate').innerText(),/20,00/);
    await page.locator('#expenseAmount').fill('20');
    await page.locator('#expenseNote').fill('Boissons');
    await page.locator('#expenseForm button').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='Enregistrement confirmé.');
    assert.match(await page.locator('#spendings').innerText(),/Boissons/);
    await noOverflow();
    await page.locator('#scope').selectOption('');
    assert.match(await page.locator('#receiptList').innerText(),/8,00/);
    await noOverflow();
   }
   assert.deepEqual(errors,[]);
   console.log(role+' '+width+'px PASS');
   await page.close();
  }
 } finally {await browser.close()}
}
run().catch(e=>{console.error(e);process.exit(1)});
