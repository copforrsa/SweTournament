const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const app=fs.readFileSync(path.resolve(__dirname,'../app.js'),'utf8');
const source=app.slice(app.indexOf('    async function recordRegistrationContact('),app.indexOf('    const contactUpdate='));
function harness(hint){
 let calls=[],status={textContent:''},contactButton={hidden:false},dialog=null,resolveOpen;
 const open=new Promise(r=>resolveOpen=r);
 function fakeDialog(){
  let closeHandler,phone={value:'',required:true,disabled:false,focus(){}},email={value:'new@example.invalid'},owner={checked:false},radio={value:''};
  const form={elements:{email,phone,owner,phoneChoice:radio},reportValidity:()=>true,querySelector(q){if(q.includes('value=stored'))return {set checked(v){if(v)radio.value='stored'}};if(q.includes('value=new'))return {set checked(v){if(v)radio.value='new'}};if(q==='[role=status]')return {textContent:''};return {disabled:false}},querySelectorAll:()=>[{},{}]};
  const choice={hidden:true},phoneField={hidden:false,style:{}},mask={textContent:''},name={textContent:''};
  const d={style:{},form,choice,phoneField,mask,remove(){},showModal(){resolveOpen(d)},close(){closeHandler?.()},addEventListener(event,fn){if(event==='close')closeHandler=fn},querySelector(q){if(q==='form')return form;if(q==='#sweStoredPhoneChoice149')return choice;if(q==='#sweRegPhoneInput149')return phoneField;if(q==='#sweStoredPhoneLabel149')return mask;if(q==='#sweRegContactName149')return name;return {disabled:false}}};dialog=d;return d;
 }
 const document={createElement:fakeDialog,body:{append(){}}};
 const sb={rpc:async(name,args)=>{calls.push({name,args});return name==='get_public_registration_contact_hint_v2'?{data:hint,error:null}:{data:{saved:true},error:null}}};
 const $=sel=>sel==='#publicRegStatus'?status:contactButton;
 const ask=new Function('testing','sb','token','regTour','$','document',source+'\nreturn askRegistrationContact;')(false,sb,'public-token',{id:'tournament'},$,document);
 return {ask,calls,status,contactButton,open,get dialog(){return dialog}};
}
test('linked player registers without a contact dialog or submission',async()=>{const h=harness({account_linked:true,phone_last2:null});assert.deepEqual(await h.ask('Yannick','linked'),{linked:true});assert.equal(h.dialog,null);assert.equal(h.calls.length,1);assert.equal(h.contactButton.hidden,true)});
test('unlinked player confirms stored number without receiving it',async()=>{const h=harness({account_linked:false,phone_last2:'42'});const done=h.ask('Player','unlinked');const d=await h.open;assert.equal(d.mask.textContent,'Numéro enregistré : •••••••• 42');assert.equal(d.form.elements.phone.disabled,true);d.form.elements.owner.checked=true;await d.form.onsubmit({preventDefault(){}});assert.deepEqual(await done,{email:'new@example.invalid',phone:'stored:42'});assert.equal(h.calls[1].args.p_phone,'stored:42')});
test('unlinked player without a stored phone enters their own number',async()=>{const h=harness({account_linked:false,phone_last2:null});const done=h.ask('Player','unlinked');const d=await h.open;assert.equal(d.form.elements.phone.required,true);d.form.elements.phone.value='0696000000';d.form.elements.owner.checked=true;await d.form.onsubmit({preventDefault(){}});assert.equal((await done).phone,'0696000000')});
test('invalid or revoked public link cannot open contact form',async()=>{const h=harness(null);assert.equal(await h.ask('Player','unknown'),null);assert.equal(h.dialog,null);assert.match(h.status.textContent,/indisponible/)});
