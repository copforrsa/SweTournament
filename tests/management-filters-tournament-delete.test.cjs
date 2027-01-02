'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),test=require('node:test'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const app=fs.readFileSync(path.join(root,'app.js'),'utf8'),css=fs.readFileSync(path.join(root,'styles.css'),'utf8'),nav=fs.readFileSync(path.join(root,'players-directory-nav-v4477.js'),'utf8');
const admin=fs.readFileSync(path.join(root,'forssadmin/admin.js'),'utf8');
const filterSource=app.slice(app.indexOf('function playerActivityTabs64('),app.indexOf('// Keep team-code changes local'));
function filterFixture(){
 const host={dataset:{},children:[],replaceChildren(){this.children=[]},append(el){this.children.push(el)}};
 const box={dataset:{segment:'guest'}};
 const S={workspace:{id:'g'},players:[{active:true,guest_creation_blocked:true},{active:false},{active:false,is_group_member:false}]};
 const c=vm.createContext({S,box,document:{getElementById:()=>host,createElement:()=>({dataset:{},attrs:{},setAttribute(k,v){this.attrs[k]=v}})}});
 vm.runInContext(filterSource+'\nplayerActivityTabs64(box);',c);return {host,box,S,c};
}
test('status filter counts real inactive profiles and preserves selection across refresh',()=>{
 const f=filterFixture();
 assert.equal(f.host.children[2].textContent,'Inactifs · 2');
 f.host.children[2].onclick();assert.equal(f.box.dataset.activityFilter,'inactive');assert.equal(f.box.dataset.segment,'guest');assert.equal(f.host.children[2].attrs['aria-pressed'],'true');
 f.S.players[1].active=true;
 vm.runInContext('playerActivityTabs64(box)',f.c);
 assert.equal(f.host.children[2].textContent,'Inactifs · 1');assert.equal(f.box.dataset.activityFilter,'inactive');
 f.S.workspace.id='other';vm.runInContext('playerActivityTabs64(box)',f.c);assert.equal(f.box.dataset.activityFilter,'all');
 assert.ok(css.includes('[data-activity-filter="inactive"]>.player[data-player-active="true"]'));
 assert.ok(nav.includes('window.getComputedStyle(card).display!==\'none\''));
});
const centerSource=admin.slice(admin.indexOf('let matchCenterRows='),admin.indexOf('function editGlobalMatch(id)'));
function centerFixture(){
 const body={innerHTML:'',contains:()=>false,querySelectorAll:()=>[]},search={value:''},status={textContent:''},calls=[],modalButton={disabled:false},field={value:'',addEventListener(_,fn){this.oninput=fn}};
 const dialog={querySelector:s=>s==='#modalSave'?modalButton:field};
 let saved=null,modalText='';
 const rows=[
  {tournament_id:'official',workspace_id:'g',tournament_name:'Tournoi officiel',workspace_name:'Groupe',tournament_date:'2027-01-03',tournament_format:'classic',match_id:'m',match_status:'scheduled',match_order:1,total_matches:1,registration_count:10,home_team_name:'Rouges',away_team_name:'Bleus'},
  {tournament_id:'test',workspace_id:'test-g',tournament_name:'TEST vide',workspace_name:'Espace privé',tournament_is_test:true,match_id:null,total_matches:0,registration_count:0}
 ];
 const c=vm.createContext({active:'matches',ready:true,document:{visibilityState:'visible',activeElement:null},window:{scrollBy(){}},E:id=>({matchCenterBody:body,matchCenterSearch:search,matchCenterStatus:status}[id]),esc:x=>String(x??''),setTimeout:()=>0,clearTimeout(){},rpc:async(name,args)=>{calls.push({name,args});return name==='super_admin_delete_tournament_v1'?true:rows.filter(r=>r.tournament_id!=='official')},modal:(title,text,save)=>{saved=save;modalText=text;return dialog},rows,dialog});
 vm.runInContext(centerSource+'\nmatchCenterRows=rows;drawMatchCenter();',c);
 return {body,search,status,c,calls,field,modalButton,dialog,get saved(){return saved},get modalText(){return modalText}};
}
test('a test tournament without matches and an official tournament each have one tournament delete button',()=>{
 const f=centerFixture();assert.match(f.body.innerHTML,/data-tournament-delete="official"/);assert.match(f.body.innerHTML,/data-tournament-delete="test"/);assert.match(f.body.innerHTML,/Aucun match créé/);assert.doesNotMatch(f.body.innerHTML,/data-match-card=""/);
});
test('deletion asks for typed confirmation and calls the authorized RPC with both identifiers',async()=>{
 const f=centerFixture();
 vm.runInContext("openGlobalTournamentDeletion('official')",f.c);
 assert.match(f.modalText,/Action irréversible/);assert.match(f.modalText,/Tournoi officiel/);assert.equal(f.modalButton.disabled,true);
 f.field.value='annuler';f.field.oninput();assert.equal(f.modalButton.disabled,true);
 await assert.rejects(f.saved(f.dialog),/Saisis SUPPRIMER/);assert.equal(f.calls.length,0);
 f.field.value='SUPPRIMER';f.field.oninput();assert.equal(f.modalButton.disabled,false);
 await f.saved(f.dialog);
 assert.equal(f.calls[0].name,'super_admin_delete_tournament_v1');assert.equal(f.calls[0].args.p_tournament_id,'official');assert.equal(f.calls[0].args.p_workspace_id,'g');
 assert.doesNotMatch(f.body.innerHTML,/data-tournament-delete="official"/);
 assert.match(f.body.innerHTML,/data-tournament-delete="test"/);
});
