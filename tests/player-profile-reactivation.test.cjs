'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),test=require('node:test'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),app=fs.readFileSync(path.join(root,'app.js'),'utf8'),css=fs.readFileSync(path.join(root,'styles.css'),'utf8');
const code=app.slice(app.indexOf('function playerProfileStatusControl('),app.indexOf('function renderPlayers(){'));
function setup({active,guestBlocked=false,error=null,confirmed=true}){
 const button={dataset:{},disabled:false,setAttribute(){}},calls=[],notifications=[];let refreshes=0;
 const ctx={document:{createElement:()=>button},S:{workspace:{id:'workspace'},session:{user:{id:'admin'}}},sameWorkspace:()=>true,confirm:()=>confirmed,sb:{rpc:async(name,args)=>{calls.push(JSON.parse(JSON.stringify({name,args})));return {error}}},loadAll:async()=>{refreshes++},toast:msg=>notifications.push(msg),player:{id:'p',name:'Joueur',active,guest_creation_blocked:guestBlocked}};
 vm.createContext(ctx);vm.runInContext(code+'\nplayerProfileStatusControl(player);',ctx);
 return {button,calls,notifications,refreshes:()=>refreshes};
}
test('active profile with blocked guest creation remains active',()=>{
 const {button}=setup({active:true,guestBlocked:true});
 assert.equal(button.dataset.playerStatusAction,'deactivate');
 assert.equal(button.textContent,'Désactiver le profil');
 assert.match(app,/d\.dataset\.playerActive=String\(x\.active===true\)/);
 assert.ok(!css.includes(':has(.player-action-enable)'));
});
test('inactive profile has visible reactivation in its header and uses the existing authorized RPC',async()=>{
 const {button,calls,refreshes,notifications}=setup({active:false});
 assert.equal(button.dataset.playerStatusAction,'reactivate');
 assert.match(button.textContent,/Réactiver le profil/);
 assert.ok(app.includes(':scope > button:not([data-player-status-action="reactivate"])'));
 assert.ok(css.includes('[data-player-active="false"] > .head65 > .player-profile-reactivate'));
 await button.onclick();
 assert.deepEqual(calls,[{name:'admin_set_player_active',args:{p_player_id:'p',p_active:true}}]);
 assert.equal(refreshes(),1);assert.equal(notifications[0],'Joueur réactivé ✅');assert.equal(button.disabled,false);
});
test('cancel and server denial do not report reactivation',async()=>{
 let result=setup({active:false,confirmed:false});await result.button.onclick();assert.equal(result.calls.length,0);
 result=setup({active:false,error:{message:'Refusé'}});await result.button.onclick();assert.equal(result.refreshes(),0);assert.equal(result.notifications[0],'Refusé');assert.equal(result.button.disabled,false);
});
