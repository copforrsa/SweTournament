const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const functions = src.slice(src.indexOf('function coolerPaymentActive('),src.indexOf('function initRevolutDefaults('));
const mode={value:'optional'};
function element(tag){
 const children=[];
 const el={style:{},children,append(child){children.push(child)},replaceChildren(){children.length=0}};
 if(tag==='div'){
   const fields={input:element('input'),div:element('section'),label:element('label'),p:element('p')};
   el.querySelector=selector=>fields[selector];
 }
 return el;
}
const {revolutChoices,revolutEditor}=new Function('document','$',functions+'\nreturn {revolutChoices,revolutEditor};')({createElement:element},()=>mode);
const settings={third_half_active:false,cooler_required:true,revolut_extras:[300,500,1000]};
assert.deepEqual(revolutChoices(settings),[0]);
assert.deepEqual(revolutChoices({...settings,third_half_active:true,cooler_required:false}),[0,300,500,1000]);
assert.deepEqual(revolutChoices({...settings,third_half_active:true}),[300,500,1000]);
assert.deepEqual(revolutChoices({third_half_active:false}),[0]);
let active=false,fee=800;
const parent={append(el){this.panel=el;}};
const provider={id:'tourAdminPaymentProvider',value:'Revolut',addEventListener(){}};
const editor=revolutEditor(parent,provider,{value:'https://revolut.me/test'},()=>fee,settings,()=>active);
const input=parent.panel.querySelector('input'),label=parent.panel.querySelector('label');
const amounts=()=>parent.panel.querySelector('div').children.map(x=>x.textContent);
assert.deepEqual(amounts(),['8 €']);
assert.equal(label.hidden,true);
assert.equal(input.disabled,true);
input.value='invalid';editor.preview();
assert.deepEqual(amounts(),['8 €']);
assert.deepEqual(editor.save().revolut_extras,[300,500,1000]);
active=true;input.value='3 5 10';editor.preview();
assert.deepEqual(amounts(),['8 €','11 €','13 €','18 €']);
assert.equal(label.hidden,false);
mode.value='required';editor.preview();
assert.deepEqual(amounts(),['11 €','13 €','18 €']);
fee=1200;editor.preview();
assert.deepEqual(amounts(),['15 €','17 €','22 €']);
active=false;editor.preview();
assert.deepEqual(amounts(),['12 €']);
console.log('Revolut cooler option tests passed');
