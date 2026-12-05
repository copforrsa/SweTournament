const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {JSDOM}=require('jsdom');
const code=readFileSync(join(__dirname,'../tournament-payment-review.js'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('both admin views share the queue, keep entry money separate and load only on demand',async t=>{
  const dom=new JSDOM('<div class="view"><div id="cooler"></div></div><div class="view active"><div id="tournament"></div></div>',{runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w=dom.window;
  const extras=[{id:'pending',player_id:'a',status:'pending',cents:500}];
  const entries=[{player_id:'a',payment_preference:'onsite',cooler_choice_cents:0,manual_paid_at:null},{player_id:'b',payment_preference:'online',cooler_choice_cents:300,manual_paid_at:null}];
  const calls=[],updates=[];
  w.confirm=()=>true;w.toast=err=>assert.fail(err);
  w.isAdmin=()=>true;w.S={session:{user:{id:'admin'}},workspace:{id:'ws'},players:[{id:'a',name:'Joueur A'},{id:'b',name:'Joueur B'}]};
  w.sb={rpc(name,p){calls.push(name);if(name==='review_cooler_extra'){
    assert.equal(p.p_id,'pending');extras[0].status=p.p_confirm?'confirmed':'dismissed';return Promise.resolve({error:null});
  }return Promise.resolve({data:extras.map(x=>({...x}))});},from(){
    const result={select(){return this},eq(){return this},is(){return this},update(v){updates.push(v);return this},single(){entries[1].manual_paid_at='verified';return Promise.resolve({data:{player_id:'b'}})},then(fn){return Promise.resolve({data:entries.map(x=>({...x}))}).then(fn)}};return result;
  }};
  w.eval(code);
  const cooler=w.document.querySelector('#cooler'),tournament=w.document.querySelector('#tournament'),tour={id:'noel',third_half_active:true,entry_fee_cents:800};
  w.sweMountTournamentPaymentReview(cooler,tour,false);w.sweMountTournamentPaymentReview(tournament,tour,true);await tick();
  assert.equal(calls.filter(x=>x==='admin_cooler_extras').length,1);
  assert.equal(cooler.childElementCount,0);
  assert.match(tournament.querySelector('h3').textContent,/glacière/);
  assert.match(tournament.textContent,/Glacière seule · En attente/);
  assert.match(tournament.textContent,/3,00\s*€ de glacière inclus dans le règlement de 11,00\s*€/);
  cooler.parentElement.classList.add('active');tournament.parentElement.classList.remove('active');w.document.dispatchEvent(new w.Event('swe:page-view'));await tick();
  assert.equal(calls.filter(x=>x==='admin_cooler_extras').length,1);
  assert.doesNotMatch(cooler.textContent,/Validation des paiements en ligne/);
  const click=(el,rx)=>[...el.querySelectorAll('button')].find(b=>rx.test(b.textContent)).click();
  click(cooler,/^Valider 5,00/);await tick();
  assert.match(cooler.querySelector('details').textContent,/Joueur A.*Validé/);assert.equal(entries[0].manual_paid_at,null);assert.equal(updates.length,0);
  click(cooler,/Valider le règlement de 11/);await tick();
  assert.equal(updates.length,1);assert.match(cooler.textContent,/Aucun paiement de glacière en attente/);assert.match(cooler.querySelector('summary').textContent,/\(2\)/);
});

test('an unreceived transfer can be moved to the desk without validating the entry',async t=>{
  const dom=new JSDOM('<div class="view active"><div id="review"></div></div>',{runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w=dom.window,host=w.document.querySelector('#review');
  const entry={player_id:'p',payment_preference:'online',cooler_choice_cents:300,manual_paid_at:null};
  let writes=0,accept=false;
  w.S={session:{user:{id:'admin'}},workspace:{id:'ws'},players:[{id:'p',name:'Joueur'}]};
  w.isAdmin=()=>true;w.confirm=()=>accept;w.toast=err=>assert.fail(err);
  w.sb={rpc:async(name,args)=>{
    if(name==='admin_cooler_extras')return {data:[]};
    assert.equal(name,'admin_entry_transfer_to_onsite');assert.equal(args.p_expected_cooler_cents,300);
    assert.equal(args.p_player_id,'p');assert.equal(args.p_tournament_id,'tour');
    writes++;entry.payment_preference='onsite';return {error:null};
  },from(){return {select(){return this},eq(){return this},then(fn){return Promise.resolve({data:[{...entry}]}).then(fn)}}}};
  w.eval(code);w.sweMountTournamentPaymentReview(host,{id:'tour',entry_fee_cents:800,onsite_entry_fee_cents:900,third_half_active:true},true);
  await tick();
  const action=()=>[...host.querySelectorAll('button')].filter(b=>b.textContent.includes('Passer en Payé SP'));
  assert.equal(action().length,2);action()[1].click();await tick();assert.equal(writes,0);
  accept=true;action()[1].click();await tick();
  assert.equal(writes,1);assert.equal(action().length,0);
  assert.match(host.textContent,/Payé SP · À encaisser sur place · 12,00/);assert.equal(entry.manual_paid_at,null);
});
