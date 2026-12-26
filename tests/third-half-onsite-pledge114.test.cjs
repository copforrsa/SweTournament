const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','third-half-donor-summary-v4451.js'),'utf8');
function fixture(){
 const host={innerHTML:'',querySelector:()=>null};const card={querySelector:()=>null};const window={};
 vm.runInNewContext(source,{window,document:{getElementById:id=>id==='publicThirdHalfDonorCard'?card:host}});
 return {window,host};
}
test('on-site pledge is visible but never marked paid',()=>{
 const {window,host}=fixture();
 const cedric={player_name:'Cédric',contribution_mode:'money',contribution_amount_cents:1000,confirmed_cents:0,onsite_pending_cents:1000};
 const forssa={player_name:'Forssa',contribution_mode:'money',contribution_amount_cents:1000,confirmed_cents:1000,onsite_pending_cents:0};
 assert.equal(window.swePublicDonorStatus114(cedric,'Forssa'),' · À remettre à Forssa');
 assert.equal(window.swePublicDonorStatus114(forssa,'Forssa'),' · ✓ Validé');
 assert.equal(window.swePublicDonorStatus114(cedric,null),' · À remettre sur place');
 window.sweRenderPublicDonors({money_pool_cents:2000,money_donor_count:2,onsite_collector_name:'Forssa',contributions:[cedric,forssa]});
 assert.match(host.innerHTML,/Cédric[\s\S]*data-donor-amount[^>]*>10,00\s*€<\/span>[\s\S]*?data-donor-status="onsite"[^>]*>À remettre à Forssa/);
 assert.match(host.innerHTML,/Forssa[\s\S]*data-donor-amount[^>]*>10,00\s*€<\/span>[\s\S]*?data-donor-status="paid"[^>]*>✓ Validé/);
 assert.match(host.innerHTML,/20,00\s*€/);
});
test('partial receipt does not mark the remaining cash as validated',()=>{
 const {window}=fixture();
 const label=window.swePublicDonorStatus114({contribution_amount_cents:1500,confirmed_cents:500,onsite_pending_cents:1000},'Forssa');
 assert.match(label,/5,00\s*€ validés/);
 assert.match(label,/10,00\s*€ à remettre à Forssa/);
 assert.doesNotMatch(label,/✓ Validé/);
});
test('collector names are escaped, and changes refresh the output',()=>{
 const {window,host}=fixture();
 const data={money_pool_cents:1000,money_donor_count:1,onsite_collector_name:'<Forssa>',contributions:[{player_name:'Cédric',contribution_mode:'money',contribution_amount_cents:1000,confirmed_cents:0,onsite_pending_cents:1000}]};
 window.sweRenderPublicDonors(data);
 assert.match(host.innerHTML,/À remettre à &lt;Forssa&gt;/);
 window.sweRenderPublicDonors({...data,onsite_collector_name:'Charly'});
 assert.match(host.innerHTML,/À remettre à Charly/);
});

test('money and status have independent elements, readable wrapping and distinct tones',()=>{
 const {window}=fixture();
 const row=window.swePublicDonorPaymentMarkup115({contribution_amount_cents:1000,confirmed_cents:0,onsite_pending_cents:1000},'Forssa');
 assert.match(row,/data-donor-amount[^>]*>10,00\s*€/);
 assert.match(row,/data-donor-status="onsite"[^>]*white-space:normal[^>]*>À remettre à Forssa/);
 assert.doesNotMatch(row,/data-donor-status="paid"/);
 const paid=window.swePublicDonorPaymentMarkup115({contribution_amount_cents:1000,confirmed_cents:1000},'Forssa');
 assert.match(paid,/data-donor-status="paid"[^>]*>✓ Validé/);
});
