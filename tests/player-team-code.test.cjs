// Team-code regression tests: simulate only the selected row and RPC responses.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
const start=app.indexOf('function playerTeamCodeControl(');
const end=app.indexOf('function renderPlayers(){',start);
assert.ok(start>=0&&end>start,'Team-code control exists');
const source=app.slice(start,end);
function setup({coorganizer=false,existing=null,allowConfirm=true,rpcResult=null}={}){
  const calls=[],toasts=[];
  const S={workspace:{id:'workspace'},session:{user:{id:'manager'}},teamCodes:[{player_id:'other',code:'888888',enabled:true}]};
  if(existing)S.teamCodes.push({player_id:'selected',...existing});
  const document={createElement(tag){
    return {tag,style:{},children:[],parentNode:null,disabled:false,
      setAttribute(k,v){this[k]=v},
      append(...nodes){for(const node of nodes){node.parentNode=this;this.children.push(node)}},
      remove(){if(this.parentNode){this.parentNode.children=this.parentNode.children.filter(x=>x!==this);this.parentNode=null}}
    };
  }};
  let next=rpcResult;
  const sb={rpc:async(name,args)=>{calls.push({name,args});return next?await next:{data:'012345',error:null}}};
  const forbidden=()=>{throw new Error('Roster reloaded')};
  const make=new Function('S','document','sb','sameWorkspace','confirm','toast','esc','loadAll','renderPlayers',source+'\nreturn playerTeamCodeControl;');
  const control=make(S,document,sb,(w,u)=>S.workspace.id===w&&S.session.user.id===u,()=>allowConfirm,x=>toasts.push(x),String,forbidden,forbidden);
  const card=document.createElement('details');card.open=true;card.append(control({id:'selected',name:'Joueur test'},coorganizer));
  const row=card.children[0],info=row.children[0],gen=row.children[1];
  return {S,calls,toasts,card,row,info,gen,setResponse:r=>next=r};
}
for(const coorganizer of [false,true]){
  test((coorganizer?'Co-organisateur':'Administrateur')+' : générer conserve la fiche et le zéro initial',async()=>{
    const c=setup({coorganizer});
    await c.gen.onclick();
    assert.equal(c.card.open,true);
    assert.equal(c.card.children[0],c.row);
    assert.equal(c.row.children[0],c.info);
    assert.equal(c.info.innerHTML.includes('012345'),true);
    assert.equal(c.gen.textContent,'Régénérer');
    assert.equal(c.row.children[2].textContent,'Désactiver');
    assert.equal(c.S.teamCodes[0].code,'888888');
    assert.equal(c.S.teamCodes[1].code,'012345');
    assert.equal(c.calls[0].args.p_player_id,'selected');
    assert.equal(c.toasts.length,0);
  });
}
test('Régénérer conserve la fiche et remplace seulement le code demandé',async()=>{
  const c=setup({existing:{code:'654321',enabled:false}});
  await c.gen.onclick();
  assert.equal(c.info.innerHTML.includes('654321'),false);
  assert.equal(c.info.innerHTML.includes('012345'),true);
  assert.equal(c.S.teamCodes[1].enabled,true);
  assert.equal(c.card.children[0],c.row);
});
test('Annuler une régénération ne fait aucun appel',async()=>{
  const c=setup({existing:{code:'654321',enabled:true},allowConfirm:false});
  await c.gen.onclick();
  assert.equal(c.calls.length,0);
  assert.equal(c.S.teamCodes[1].code,'654321');
});
test('Désactiver et réactiver sans fermer la fiche',async()=>{
  const c=setup({existing:{code:'654321',enabled:true}});
  const toggle=c.row.children[2];
  await toggle.onclick();assert.equal(c.S.teamCodes[1].enabled,false);assert.equal(toggle.textContent,'Réactiver');
  await toggle.onclick();assert.equal(c.S.teamCodes[1].enabled,true);assert.equal(toggle.textContent,'Désactiver');
  assert.equal(c.info.innerHTML.includes('654321'),true);assert.equal(c.card.open,true);
});
test('Erreur réseau ou serveur : conserver le code précédent, réactiver les boutons',async()=>{
  const c=setup({existing:{code:'654321',enabled:true},rpcResult:{error:{message:'Refus'}}});
  await c.gen.onclick();
  assert.equal(c.gen.disabled,false);assert.equal(c.gen.textContent,'Régénérer');
  assert.equal(c.info.innerHTML.includes('654321'),true);assert.equal(c.toasts[0],'Refus');
});
test('Double clic ne génère pas deux codes',async()=>{
  let resolve;const rpcResult=new Promise(r=>resolve=r);
  const c=setup({rpcResult});const first=c.gen.onclick();const second=c.gen.onclick();
  assert.equal(c.gen.disabled,true);assert.equal(c.calls.length,1);
  resolve({data:'012345',error:null});await Promise.all([first,second]);
  assert.equal(c.gen.disabled,false);assert.equal(c.info.innerHTML.includes('012345'),true);
});
test('Un changement d’espace pendant la requête ne modifie pas les codes du nouvel espace',async()=>{
  let resolve;const c=setup({rpcResult:new Promise(r=>resolve=r)});const pending=c.gen.onclick();
  c.S.workspace.id='different';c.S.teamCodes=[];resolve({data:'012345',error:null});await pending;
  assert.equal(c.S.teamCodes.length,0);
});
