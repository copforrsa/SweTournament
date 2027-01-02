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
   await page.goto(base+'/registration-preview.html');const frame=()=>page.frameLocator('iframe');
   await frame().locator('#registrationState').waitFor();
   assert.match(await frame().locator('#registrationState').innerText(),/Inscriptions ouvertes/);
   assert.equal(await frame().locator('#publicRegisteredList .player').count(),14);
   const checkAwards=async(width)=>{
    await frame().locator('#registrationSeasonRankings .sp-honour-player').first().waitFor();
    const result=await frame().locator('#registrationSeasonRankings').evaluate(section=>{
     const pitch=section.querySelector('.sp-honour-pitch'),field=pitch.getBoundingClientRect();
     const players=[...pitch.querySelectorAll('.sp-honour-player')], rects=players.map(p=>p.getBoundingClientRect());
     return {viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,players:players.length,allInside:rects.every(r=>r.left>=field.left-1&&r.right<=field.right+1&&r.bottom<=field.bottom+1&&r.width>0),noOverlap:rects.every((a,i)=>rects.slice(i+1).every(b=>a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1)),pitchFits:field.left>=0&&field.right<=innerWidth+1,backgrounds:new Set([...section.querySelectorAll('.sp-award-winner')].map(e=>getComputedStyle(e).backgroundImage)).size};
    });
    assert.equal(result.players,5);assert.ok(result.documentWidth<=result.viewport+1,JSON.stringify(result));assert.ok(result.allInside&&result.noOverlap&&result.pitchFits,JSON.stringify(result));assert.equal(result.backgrounds,3);
    if(width)assert.ok(Math.abs(result.viewport-width)<=2,JSON.stringify(result));
    console.log('Previous awards: five complete cards and three distinct backgrounds',result.viewport,'OK');
   };
   await checkAwards();
   if(viewport.width===1280){
    for(const width of [320,390]){
     await page.locator('[data-size="'+width+'"]').click();await page.waitForFunction(w=>Math.abs(document.querySelector('iframe').contentWindow.innerWidth-w)<=2,width);
     await checkAwards(width);
     await frame().locator('#registrationSeasonRankings').screenshot({path:path.join(shots,'previous-awards-'+width+'.png')});
    }
    await page.locator('[data-size="full"]').click();
   }

   await page.selectOption('#previewPhase','review');await frame().locator('#registrationState').filter({hasText:'Équipes en validation'}).waitFor();
   assert.equal(await frame().locator('#registrationTeamGrid').count(),0);
   await page.selectOption('#previewPhase','ready');await frame().locator('#registrationTeamGrid').waitFor();
   assert.equal(await frame().locator('.sp-team').count(),6);
   assert.equal(await frame().locator('.sp-team li').count(),30);
   await page.screenshot({path:path.join(shots,'preview-current-tournament-'+viewport.width+'.png'),fullPage:true});
   await page.selectOption('#previewPhase','finished');await frame().locator('.swe-mvp119').waitFor();
   await page.selectOption('#previewType','simple');await frame().locator('#availabilityCount').filter({hasText:'3 / 10'}).waitFor();
   await page.selectOption('#previewPhase','review');await frame().locator('#teamCompositionBadge').filter({hasText:'En attente de validation'}).waitFor();
   assert.equal(await frame().locator('.simple-composition-team li').count(),0);
   await page.selectOption('#previewPhase','ready');await frame().locator('.simple-composition-team').first().waitFor();
   assert.equal(await frame().locator('.simple-composition-team').count(),2);assert.equal(await frame().locator('.simple-composition-team li').count(),10);
   assert.equal(await frame().locator('[data-simple-publish]').count(),0);
   assert.equal(await frame().locator('.simple-composition-team.is-my-team').count(),1);assert.equal(await frame().locator('.simple-composition-team li.is-me').count(),1);
   await page.selectOption('#previewPhase','finished');await frame().locator('.simple-composition-team.is-my-team').waitFor();assert.equal(await frame().locator('.simple-composition-team li').count(),10);assert.match(await frame().locator('#feedback').innerText(),/Match terminé/);
   await page.selectOption('#previewPhase','ready');await frame().locator('.simple-composition-team.is-my-team').waitFor();
   await page.selectOption('#previewRole','visitor');await frame().locator('#availabilityCount').filter({hasText:'0 / 10'}).waitFor();assert.equal(await frame().locator('#teamComposition').isVisible(),false);
   await page.selectOption('#previewRole','guest');await frame().locator('.simple-composition-team').first().waitFor();assert.equal(await frame().locator('.simple-composition-team li').count(),10);
   await page.selectOption('#previewRole','organizer');await page.selectOption('#previewPhase','review');await frame().locator('[data-simple-publish]').click();await frame().locator('.simple-composition-team').first().waitFor();
   await frame().locator('[data-simple-generate]').click();await frame().locator('#teamCompositionBadge').filter({hasText:'En attente de validation'}).waitFor();
   assert.equal(await frame().locator('.simple-composition-team li').count(),0);
   await page.selectOption('#previewRole','member');await page.selectOption('#previewPhase','ready');await frame().locator('.simple-composition-team').first().waitFor();
   await page.screenshot({path:path.join(shots,'preview-current-simple-'+viewport.width+'.png'),fullPage:true});
   await page.selectOption('#previewSurface','player');await frame().locator('#simpleNext .simple-my-team').waitFor();assert.match(await frame().locator('#simpleNext .simple-my-team').innerText(),/Ton équipe : Équipe A/);
   await page.selectOption('#previewPhase','finished');await frame().locator('#swePlayerCommunityRegistrations .simple-my-team').waitFor();assert.match(await frame().locator('#swePlayerCommunityRegistrations').innerText(),/Terminé · 3 – 2/);
   await frame().locator('#swePlayerCommunityRegistrations .simple-rosters summary').click();
   assert.equal(await frame().locator('#swePlayerCommunityRegistrations .simple-roster-col').count(),2);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No horizontal overflow');
   assert.deepEqual(errors,[]);
   assert.ok(requests.every(r=>r.method==='GET'&&r.url.startsWith(base+'/')),'No writes or external requests');
   console.log('Current production renderers and compositions:',viewport.width,'OK');await context.close();
  }
  const offline=await browser.newPage();await offline.goto('file://'+offlineFile);await offline.frameLocator('iframe').locator('#registrationState').waitFor();await offline.selectOption('#previewPhase','ready');await offline.frameLocator('iframe').locator('#registrationTeamGrid').waitFor();assert.equal(await offline.frameLocator('iframe').locator('.sp-team').count(),6);await offline.close();
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
