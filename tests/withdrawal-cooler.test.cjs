const test=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const app=require('node:fs').readFileSync(require.resolve('../app.js'),'utf8');
const code=app.slice(app.indexOf('function askWithdrawalCooler('),app.indexOf('function withdrawalCoolerControl('));
const args={p_player_id:'one',p_tournament_id:'swé',p_preference:'onsite',p_cooler_cents:0};
const challenge={error:{code:'SW412',details:JSON.stringify({player_id:'one',commitment_id:'current'})}};
function setup(first){
  const dom=new JSDOM('<body></body>',{runScripts:'outside-only'});
  const w=dom.window,calls=[];
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(value){this.returnValue=value;this.onclose();};
  w.sb={rpc:async(name,payload)=>{
    calls.push({name,payload});
    return calls.length===1?first:{data:{status:'confirmed'}};
  }};
  w.eval(code);
  return {w,calls};
}
test('only an explicit choice retries registration with unchanged preferences',async()=>{
  const {w,calls}=setup(challenge);
  const pending=w.registerWithCooler('public_finalize_swe_registration',args);
  await new Promise(setImmediate);
  const dialog=w.document.querySelector('dialog');
  assert.match(dialog.textContent,/glacière avec des glaçons et au moins 12 bières/);
  const checkbox=dialog.querySelector('input'),yes=dialog.querySelector('button');
  assert.ok(yes.disabled&&!checkbox.checked);
  assert.equal(calls.length,1);
  checkbox.click();yes.click();
  assert.equal((await pending).data.status,'confirmed');
  assert.equal(calls.length,2);
  assert.equal(calls[1].name,'confirm_cooler_and_register_v1');
  assert.equal(calls[1].payload.p_args,args);
  assert.equal(calls[1].payload.p_commitment_id,'current');
  assert.equal(calls[1].payload.p_confirmed,true);
  w.close();
});
test('cancelling does not submit confirmation, even after checking the box',async()=>{
  const {w,calls}=setup(challenge);
  const pending=w.registerWithCooler('public_tournament_registration',args);
  await new Promise(setImmediate);
  w.document.querySelector('input').click();
  w.document.querySelector('dialog button:last-child').click();
  assert.match((await pending).error.message,/annulée/);
  assert.equal(calls.length,1);
  w.close();
});
test('ordinary signup, unrelated errors and a teammate challenge do not open a dialog or add calls',async()=>{
  for(const first of [{data:{status:'confirmed'}},{error:{code:'42501'}},challenge]){
    const {w,calls}=setup(first);
    assert.equal(await w.registerWithCooler('register_team_with_guest_levels',{p_player_id:'captain'}),first);
    assert.equal(calls.length,1);
    assert.equal(w.document.querySelector('dialog'),null);
    w.close();
  }
});
