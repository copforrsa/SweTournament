const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
test('match completion button is present directly below score, only on open editable matches',()=>{
 let allowed=true,tournament={id:'tour',format:'king_of_pitch',status:'active'};
 const makeNode=()=>({children:[],style:{},append(el){this.children.push(el)},querySelectorAll(){return[]},addEventListener(){}});
 const doc={readyState:'loading',addEventListener(){},createElement:makeNode,createTreeWalker(){return {nextNode(){return null}}}};
 const ctx={document:doc,window:{},NodeFilter:{SHOW_TEXT:4},canEditCurrentMatches:()=>allowed,currentTour:()=>tournament};
 vm.runInNewContext(fs.readFileSync(require.resolve('../match-finish-audit-ui.js'),'utf8'),ctx);
 const mount=ctx.window.SWE_MOUNT_MATCH_FINISH_BUTTON;
 function card(){const c=makeNode();c.score={after(row){c.children.push(row)}};c.querySelector=s=>s==='.swe4300-score'?c.score:s==='.swe-quick-finish'?c.children.find(x=>x.className==='swe-quick-finish'):null;return c}
 const match={id:'m',status:'scheduled',tournament_id:'tour'};
 let c=card();mount(c,match);assert.equal(c.children.length,1);assert.match(c.children[0].children[0].textContent,/Terminer le match/);
 mount(c,match);assert.equal(c.children.length,1);
 c=card();mount(c,{...match,status:'finished'});assert.equal(c.children.length,0);
 allowed=false;c=card();mount(c,match);assert.equal(c.children.length,0);
 allowed=true;tournament={...tournament,status:'finished'};c=card();mount(c,match);assert.equal(c.children.length,0);
 const engine=fs.readFileSync(require.resolve('../match-engine-v4300.js'),'utf8');
 assert.match(engine,/SWE_MOUNT_MATCH_FINISH_BUTTON\?\.\(d,m\)/);
});
