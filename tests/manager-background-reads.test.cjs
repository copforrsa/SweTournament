'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const read=file=>readFileSync(join(__dirname,'..',file),'utf8');

test('Idle background refresh waits five minutes, falls back after loss of realtime and respects edits',async()=>{
 const app=read('app.js');
 let calls=0,now=1_000_000,editing=false;
 const context={
  document:{visibilityState:'visible',querySelector:()=>null},navigator:{onLine:true},
  S:{spacesReady:true,workspace:{id:'w'},session:{},channel:{state:'joined'}},
  safeSyncBusy:false,managerReads:0,managerRefreshAt:now,Date:{now:()=>now},
  userIsEditing:()=>editing,loadAll:async()=>{calls++;context.managerRefreshAt=now}
 };
 vm.runInNewContext(app.slice(app.indexOf('async function safeAppSync('),app.indexOf('function startSafeAppSync(')),context);
 for(let i=0;i<5;i++){now+=60000;await context.safeAppSync()}
 assert.equal(calls,1);
 context.S.channel.state='errored';now+=60000;await context.safeAppSync();assert.equal(calls,2);
 editing=true;await context.safeAppSync(true);editing=false;
 context.document.visibilityState='hidden';await context.safeAppSync(true);
 context.document.visibilityState='visible';context.managerReads=1;await context.safeAppSync(true);
 assert.equal(calls,2);
});

test('Reports load once per opening and never on automatic rerenders',async()=>{
 const {JSDOM}=require('jsdom');
 const dom=new JSDOM('<div id="view-tournaments" class="active"></div>');
 const document=dom.window.document,source=read('hotfix-v4276-evaluation-reports.js');
 Object.defineProperty(document,'hidden',{value:false});
 const calls=[];
 const ctx={document,E:id=>document.getElementById(id),isAdminUser:()=>true,
  appState:()=>({workspace:{id:'w'},session:{user:{id:'u'}},tournaments:[{id:'t',status:'finished'}]}),
  client:()=>({rpc:async(name,args)=>{calls.push([name,args.p_workspace_id]);return {data:[]}}})};
 const start=source.indexOf('let reportGeneration=');
 vm.runInNewContext(source.slice(start,source.indexOf('async function renderMyRatingLinks',start)),ctx);
 for(let i=0;i<6;i++)await ctx.renderAdminRatingReports();
 assert.equal(calls.length,0);
 const section=ctx.E('sweRatingReports4276');
 section.open=true;await new Promise(r=>setImmediate(r));
 for(let i=0;i<6;i++)await ctx.renderAdminRatingReports();
 assert.deepEqual(calls,[['get_admin_rating_reports_v1','w']]);
 dom.window.close();
});
