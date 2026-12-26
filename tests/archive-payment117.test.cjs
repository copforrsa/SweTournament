const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'..','styles.css'),'utf8');
const nav=fs.readFileSync(path.join(__dirname,'..','app-return98.js'),'utf8');
const sandbox={testing:false,liveSheet:null,regTour:{status:'draft',entry_fee_cents:800}};
vm.runInNewContext(source.slice(source.indexOf('  function publicRegistrationPaidBadge('),source.indexOf('\n  let context42=')),sandbox);
const badge=sandbox.publicRegistrationPaidBadge;
test('confirmed on-site receipts are green, not pending',()=>{
 assert.match(badge({payment_preference:'onsite',manual_paid_at:'2026-12-26',present:true}),/data-payment-state="confirmed"[^>]*>✓ Payé SP/);
 assert.match(css,/swe-payment-confirmed117[^]*?background:#dcfce7/);
});
test('choosing on-site payment is not confirmation',()=>{
 assert.match(badge({payment_preference:'onsite',present:true}),/data-payment-state="pending"[^>]*>À régler sur place/);
 assert.match(badge({payment_preference:null,present:true}),/data-payment-state="pending"/);
});
test('manual online receipt, Stripe receipt, unconfirmed online and cancellation',()=>{
 assert.match(badge({payment_preference:'online',manual_paid_at:'2026-12-26'}),/data-payment-state="confirmed"[^>]*>✓ Payé/);
 assert.match(badge({payment_preference:'online',online_paid:true}),/data-payment-state="confirmed"[^>]*>✓ Payé en ligne/);
 assert.match(badge({payment_preference:'online'}),/data-payment-state="pending"[^>]*>En attente de validation/);
 assert.equal(badge({registration_status:'cancelled',manual_paid_at:'2026-12-26'}),'');
});
function browser(query,stored){
 const root='https://app.swetournament.fr';
 const location=new URL('/?'+query,root);
 const links=[];
 const element=tag=>({tag,href:'',textContent:'',setAttribute(){},append(node){links.push(node)}});
 const window={matchMedia:()=>({matches:false})};
 vm.runInNewContext(nav,{URL,URLSearchParams,location,sessionStorage:{getItem:()=>JSON.stringify(stored||{})},window,navigator:{},document:{body:{classList:{contains:()=>false},prepend(){}},createElement:element,addEventListener(){}}});
 return {window,links};
}
test('archive top return goes to the originating registration, without history',()=>{
 const {window,links}=browser('public=group&history=old&from_tournament=tomorrow');
 assert.equal(links[0].href,'https://app.swetournament.fr/?public=group&tournament=tomorrow');
 assert.match(links[0].textContent,/Retour à la page d’inscription/);
 assert.equal(window.SWEAppReturn.historyLink(new URLSearchParams('public=group&history=old&from_s=ABC123')),'https://app.swetournament.fr/?s=ABC123');
});
test('archive remembers same group, does not reuse context from another group, normal sheets keep app navigation',()=>{
 assert.equal(browser('public=group&history=old',{public:'group',tournament:'tomorrow'}).links[0].href,'https://app.swetournament.fr/?public=group&tournament=tomorrow');
 assert.equal(browser('public=group&history=old',{public:'other',tournament:'other-tournament'}).links[0].href,'https://app.swetournament.fr/?public=group');
 assert.equal(browser('public=group&tournament=tomorrow').links[0].href,'/');
});

test('festival theme does not overwrite payment badge state',()=>{
 const theme=fs.readFileSync(path.join(__dirname,'..','friday48.css'),'utf8');
 assert.match(theme,/\.rosterRow39 \.guest-badge:not\(\[data-payment-state\]\)/);
});
