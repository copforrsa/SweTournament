'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

// Exercise the same coordinator used by the page, with the RPC held open
// to simulate a save that completes while the background read is in flight.
test('public refresh skips edits, throttles tab returns and queues a read after a save',async()=>{
 const app=read('app.js');
 const start=app.indexOf('function refreshPublicRegistration(background=false)');
 const end=app.indexOf('async function readRegistration(background)',start);
 assert.ok(start>=0&&end>start);
 const vm=require('node:vm');
 let clock=1000,editing=false;
 const reads=[],resolves=[];
 const refresh=vm.runInNewContext(`let publicLastRefreshAt=Date.now(),currentRefresh=null,refreshAfterWrite=false;
   ${app.slice(start,end)}
   refreshPublicRegistration`,{
   Date:{now:()=>clock},navigator:{onLine:true},publicFormInUse:()=>editing,
   readRegistration:background=>{reads.push(background);return new Promise(resolve=>resolves.push(resolve))}
 });
 refresh(true);
 assert.deepEqual(reads,[]);
 clock+=120000;editing=true;refresh(true);
 assert.deepEqual(reads,[]);
 editing=false;
 const first=refresh(true);
 refresh(true);
 const saved=refresh();
 assert.equal(saved,first);
 assert.deepEqual(reads,[true]);
 resolves.shift()();await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(reads,[true,false]);
 resolves.shift()();await saved;
});

test('public team and roster views use the page snapshot',()=>{
 for(const file of ['team-invitation-visibility-v4435.js','team-proposal-action-v4441.js','hotfix-v4280-registration-status.js','hotfix-v4266-public-payment-maps.js']){
   const code=read(file);
   assert.doesNotMatch(code,/rpc\(['"]get_public_workspace_snapshot/);
   assert.match(code,/__swePublicCompositionContext/);
 }
 const app=read('app.js');
 assert.match(app,/if\(publicBootState.loaded\)return;/);
 assert.match(app,/publicRegistrationInterval|__swePublicRegistrationInterval/);
 assert.match(app,/visibilitychange',window\.__swePublicRegistrationVisibilityHandler/);
});

test('live polling updates active matches without repeatedly fetching finished tournaments',()=>{
 const s=read('live.js');
 assert.match(s,/timer=setInterval\([\s\S]*?testMatchId\?5000:30000\);/);
 assert.match(s,/tournamentFinished&&!testMatchId&&Date\.now\(\)-lastSyncAt<300000/);
 assert.match(s,/busy\|\|testActionBusy/);
 assert.match(s,/lastSyncAt=Date\.now\(\)/);
 assert.match(s,/get_public_workspace_snapshot_v2/);
});

test('HTML and service worker invalidate old script caches',()=>{
 assert.match(read('index.html'),/app\.js\?v=stable-public-sheet/);
 assert.match(read('live.html'),/live\.js\?v=[\w-]+/);
 assert.match(read('sw.js'),/SW_BUILD='56\.3-king-custom-3pts'/);
});
