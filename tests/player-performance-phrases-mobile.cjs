const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
 for(const [role,width] of [['admin',390],['admin',1280],['member',390],['coorganizer',390]]){
 const page=await browser.newPage({viewport:{width,height:844}});
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await page.setContent('<html><body><main id="view-players" class="active"><div id="playersList"><div class="player" data-player-id="p"><b>Joueur de test</b></div></div></main></body></html>');
 await page.evaluate(role=>{
   window.S={session:{user:{id:'u'}},workspace:{id:'w',role},players:[{id:'p',name:'Joueur de test'}]};
   window.mockCalls=[];
   const auto='2 buts et 1 passe décisive : belle combinaison !';
   let perf={date:'2026-12-20',tournament_id:'t',tournament_name:'SWÉ test',games:4,goals:2,assists:1,wins:2,clean_sheets:1,automatic:auto,phrase:auto,edited:false,hidden:false};
   window.sb={rpc:async(_,params)=>{mockCalls.push(params.p_action);if(params.p_action==='save')perf={...perf,phrase:params.p_phrase,edited:true,hidden:false};if(params.p_action==='hide')perf={...perf,phrase:null,hidden:true,edited:true};if(params.p_action==='reset')perf={...perf,phrase:auto,hidden:false,edited:false};return {data:[{player_id:'p',performance:{...perf}}]}}};
 },role);
 await page.addStyleTag({path:path.join(__dirname,'../player-performance-phrases101.css')});
 await page.addScriptTag({path:path.join(__dirname,'../player-performance-phrases101.js')});
 if(role==='admin'){
  const edit=page.getByRole('button',{name:'Modifier la phrase'});await edit.waitFor();await edit.click();
  const dialog=page.locator('dialog');await dialog.waitFor();
  assert.ok(await dialog.isVisible());
  assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'dialog overflow');
  await page.getByLabel('Phrase publique').fill('Phrase personnalisée pour le test.');
  await page.getByRole('button',{name:'Enregistrer',exact:true}).click();
  await page.getByText('Phrase personnalisée enregistrée.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Masquer la phrase'}).click();
  await page.getByText('Phrase masquée sur les feuilles publiques.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Revenir à la phrase automatique'}).click();
  await page.getByText('Phrase automatique rétablie.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Fermer'}).click();
  assert.equal(await page.locator('.swe-perf-admin101').count(),1);
  assert.deepEqual(await page.evaluate(()=>mockCalls),['list','save','hide','reset']);
 }else{
  await page.waitForTimeout(100);
  assert.equal(await page.locator('.swe-perf-admin101').count(),0);
  assert.equal(await page.evaluate(()=>mockCalls.length),0);
 }
 assert.deepEqual(errors,[]);
 await page.close();
 }
 console.log('Admin mobile/desktop edit, hide, reset and ordinary-role exclusion: OK');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
