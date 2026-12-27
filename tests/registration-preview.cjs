const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright':'playwright');
const root=path.resolve(__dirname,'..'),shots=path.join(__dirname,'screenshots');fs.mkdirSync(shots,{recursive:true});
const headers=Object.fromEntries(fs.readFileSync(path.join(root,'_headers'),'utf8').split('\n\n')[0].split('\n').slice(1).filter(Boolean).map(l=>{const i=l.indexOf(':');return [l.slice(0,i).trim(),l.slice(i+1).trim()]}));
const offlineFile=path.join(__dirname,'preview-inscription-swe.html');fs.writeFileSync(offlineFile,require('./registration-preview-artifact.cjs').build(root));
const server=http.createServer((req,res)=>{const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+url.pathname);if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end()}try{for(const [k,v] of Object.entries(headers))res.setHeader(k,v);res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8');res.end(fs.readFileSync(file))}catch{res.writeHead(404);res.end()}});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;const browser=await chromium.launch({headless:true});
 try{
  for(const viewport of [{width:1280,height:1000},{width:768,height:1024},{width:390,height:844}]){
   const context=await browser.newContext({viewport}),page=await context.newPage(),requests=[],errors=[];
   page.on('request',r=>requests.push({url:r.url(),method:r.method()}));page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base+'/registration-preview.html');await page.locator('#pvRegistration').waitFor();
   assert.equal(await page.locator('.pv-person').count(),14);assert.equal(await page.locator('#pvMissions').count(),0);
   await page.locator('#pvPlayer').selectOption('demo-15');
   await page.locator('[data-action="guest-yes"]').click();
   await page.locator('#pvGuestName').fill('Invité de démonstration');await page.locator('#pvGuestLevel').selectOption('6');await page.locator('#pvGuestMember').check();await page.locator('#pvGuestPhone').fill('0600000000');
   await page.locator('[data-action="guest"]').click();await page.locator('#pvGuests').filter({hasText:'Invité de démonstration'}).waitFor();
   await page.locator('[data-action="guests-done"]').click();await page.locator('[data-action="join"]').click();
   await page.locator('#pvRegistration').filter({hasText:'Inscription confirmée'}).waitFor();
   assert.equal(await page.locator('.pv-person').count(),16);
   await page.locator('[data-action="edit-cooler"]').click();await page.locator('[data-action="cooler-money"]').click();await page.locator('#pvPledge').selectOption('5');await page.locator('[data-action="cooler-save"]').click();
   assert.equal(await page.locator('[data-action="roster"]').isDisabled(),true);
   await page.screenshot({path:path.join(shots,'preview-registration-open-'+viewport.width+'.png'),fullPage:true});
   await page.locator('#pvPlayer').selectOption('demo-1');await page.locator('#pvMissions').filter({hasText:'dans la soirée'}).waitFor();
   for(const phase of ['closed','review','ready']){await page.locator('#previewPhase').selectOption(phase);assert.equal(await page.locator('#pvLiveLink').count(),0);assert.equal(await page.locator('[data-action="join"]').count(),0);assert.equal(await page.locator('#pvTeams').count(),phase==='ready'?1:0);}
   assert.equal(await page.locator('[data-action="roster"]').isDisabled(),false);
   await page.locator('#previewPhase').selectOption('live');await page.locator('[data-action="live"]').click();await page.locator('#previewDialog').waitFor();await page.locator('[data-action="goal"]').click();await page.locator('#previewDialogBody').filter({hasText:'1 – 0'}).waitFor();await page.locator('#closePreviewDialog').click();
   await page.locator('#previewPhase').selectOption('finished');await page.locator('[data-action="rate"]').click();await page.locator('#previewDialogBody').filter({hasText:'48 h'}).waitFor();await page.locator('#closePreviewDialog').click();
   await page.locator('#previewPhase').selectOption('expired');assert.equal(await page.locator('[data-action="rate"]').count(),0);
   await page.locator('#previewSettings summary').first().click();await page.locator('#emptyInstructions').click();assert.equal(await page.locator('#pvGeneralInstructions').count(),0);
   await page.locator('[name="format"]').selectOption('swe_crown');await page.getByRole('button',{name:'Générer la prévisualisation',exact:true}).click();
   await page.locator('#pvRules summary').click();assert.match(await page.locator('#pvRules').innerText(),/les deux équipes quittent/);
   await page.locator('#previewSettings summary').first().click();await page.locator('#previewPhase').selectOption('open');
   await page.locator('[data-action="team-mode"]').click();await page.locator('#pvTeamCode').fill('123456');await page.locator('[data-action="code"]').click();await page.locator('#pvTeamCreator').selectOption('demo-1');await page.locator('#pvTeamName').fill('Équipe test');await page.locator('#pvColor1').check();await page.locator('[data-action="team"]').click();await page.locator('#pvRegistration').filter({hasText:'Aucune invitation envoyée'}).waitFor();
   await page.locator('#previewType').selectOption('simple');await page.locator('#pvSimpleJoin').waitFor();
   await page.locator('#pvPlayer').selectOption('demo-8');await page.locator('[data-action="simple-join"]').click();await page.locator('#pvSimpleJoin').filter({hasText:'Ta place est réservée'}).waitFor();
   await page.locator('[data-action="leave"]').click();await page.locator('[data-action="confirm-leave"]').click();await page.locator('#pvSimpleJoin').filter({hasText:'Indique le motif'}).waitFor();await page.locator('#pvWithdrawReason').fill('Test');await page.locator('[data-action="confirm-leave"]').click();
   await page.locator('#previewPhase').selectOption('full');await page.locator('[data-action="simple-join"]').click();await page.locator('#pvSimpleJoin').filter({hasText:'Position 1'}).waitFor();
   await page.locator('#previewPhase').selectOption('finished');await page.locator('[data-action="simple-rate"]').click();await page.locator('#previewDialog').waitFor();await page.locator('#closePreviewDialog').click();
   await page.locator('#previewPhase').selectOption('expired');await page.locator('#pvSimpleJoin').filter({hasText:'Effectif incomplet'}).waitFor();
   await page.locator('#previewSettings summary').first().click();await page.locator('[name="access"]').selectOption('manual');await page.getByRole('button',{name:'Générer la prévisualisation',exact:true}).click();await page.locator('#previewSettings summary').first().click();await page.locator('#previewPhase').selectOption('open');
   await page.locator('#pvPlayer').selectOption('demo-8');await page.locator('[data-action="simple-join"]').click();await page.locator('#pvSimpleJoin').filter({hasText:'Demande envoyée'}).waitFor();
   await page.screenshot({path:path.join(shots,'preview-simple-'+viewport.width+'.png'),fullPage:true});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No horizontal page overflow');
   assert.ok(await page.locator('#previewPage input,#previewPage select,#previewPage button').evaluateAll(nodes=>nodes.filter(n=>n.getBoundingClientRect().width).every(n=>{const b=n.getBoundingClientRect(),p=document.querySelector('#previewStage').getBoundingClientRect();return b.left>=p.left-1&&b.right<=p.right+1})),'Controls stay within the preview');
   assert.deepEqual(errors,[]);assert.ok(requests.every(r=>r.method==='GET'&&r.url.startsWith(base+'/')),'Preview must not send writes or external requests');
   console.log('Premium preview phases, empty instructions, coorganizer, fields and zero network writes:',viewport.width,'OK');await context.close();
  }
  const offline=await browser.newPage();const offlineErrors=[];offline.on('pageerror',e=>offlineErrors.push(e.message));await offline.goto('file://'+offlineFile);await offline.locator('#pvRegistration').waitFor();assert.equal(await offline.locator('.pv-person').count(),14);await offline.locator('#previewPhase').selectOption('live');await offline.locator('#pvLiveLink').waitFor();assert.deepEqual(offlineErrors,[]);await offline.close();console.log('Standalone offline preview with script hash CSP: OK');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

