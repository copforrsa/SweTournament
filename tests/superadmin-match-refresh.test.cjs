const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../forssadmin/admin.js'),'utf8');
const script=source.slice(source.indexOf('let matchCenterRows='),source.indexOf('function bindMatchCenterActions()'));
const row={match_id:'m1',tournament_id:'t1',tournament_name:'Tournoi test',workspace_name:'Groupe test',tournament_date:'2026-12-27',home_team_name:'Rouge',away_team_name:'Bleu',match_status:'live',home_score:1,away_score:0,match_order:1};
function harness(){
 const nodes={},pending=new Map();let seq=0,bodyWrites=0,contentWrites=0,rpcCalls=0,rows=[row],reject=false,gate=null;
 function node(){return {value:'',className:'',textContent:'',disabled:false,attrs:{},setAttribute(n,v){this.attrs[n]=v},querySelectorAll(){return []},contains(){return false}}}
 const modes=['all','live'].map(matchMode=>({...node(),dataset:{matchMode}}));
 nodes.content={...node(),querySelectorAll(){return modes},set innerHTML(value){contentWrites++;for(const id of ['matchCenterBody','matchCenterSearch','matchCenterRefresh','matchCenterAuto','matchCenterStatus'])nodes[id]=node();let markup='';Object.defineProperty(nodes.matchCenterBody,'innerHTML',{get:()=>markup,set(v){markup=v;bodyWrites++}})}};
 const c=vm.createContext({active:'matches',ready:true,E:id=>nodes[id],document:{visibilityState:'visible',activeElement:null},window:{scrollBy(){}},head:()=>'',esc:x=>String(x??''),bindMatchCenterActions(){},rpc:async()=>{rpcCalls++;if(gate){const waiting=gate;gate=null;return waiting}if(reject)throw Error('Network failed');return rows},setTimeout(fn,delay){assert.equal(delay,20000);pending.set(++seq,fn);return seq},clearTimeout(id){pending.delete(id)},console});
 vm.runInContext(script,c);
 return {c,nodes,modes,pending,get bodyWrites(){return bodyWrites},get contentWrites(){return contentWrites},get rpcCalls(){return rpcCalls},setRows(v){rows=v},setError(v){reject=v},setGate(p){gate=p},async tick(){const [id,fn]=pending.entries().next().value||[];assert.ok(fn);pending.delete(id);await fn();await new Promise(r=>setImmediate(r))}};
}
test('automatic polling leaves the toolbar and unchanged list intact; updates only the list when data changes',async()=>{
 const h=harness();await h.c.renderMatchCenter();assert.equal(h.contentWrites,1);assert.equal(h.bodyWrites,1);
 h.nodes.matchCenterSearch.value='rouge';h.nodes.matchCenterSearch.oninput();h.modes[1].onclick();
 const search=h.nodes.matchCenterSearch,before=h.bodyWrites;await h.tick();
 assert.equal(h.contentWrites,1);assert.equal(h.bodyWrites,before);assert.equal(h.nodes.matchCenterSearch,search);assert.equal(search.value,'rouge');assert.equal(h.modes[1].attrs['aria-pressed'],'true');
 h.setRows([{...row,home_score:2}]);await h.tick();
 assert.match(h.nodes.matchCenterBody.innerHTML,/Rouge 2 – 0 Bleu/);assert.equal(h.contentWrites,1);assert.equal(h.bodyWrites,before+1);
});
test('auto is paused in a modal or hidden tab and can be disabled while manual refresh stays available',async()=>{
 const h=harness();await h.c.renderMatchCenter();const n=h.rpcCalls;
 h.nodes.saModal={};await h.tick();assert.equal(h.rpcCalls,n);delete h.nodes.saModal;
 h.c.document.visibilityState='hidden';await h.tick();assert.equal(h.rpcCalls,n);h.c.document.visibilityState='visible';
 await h.tick();assert.equal(h.rpcCalls,n+1);
 h.nodes.matchCenterAuto.onclick();assert.equal(h.pending.size,0);assert.equal(h.nodes.matchCenterAuto.attrs['aria-pressed'],'false');
 await h.nodes.matchCenterRefresh.onclick();assert.equal(h.rpcCalls,n+2);assert.equal(h.pending.size,0);
 h.nodes.matchCenterAuto.onclick();assert.equal(h.pending.size,1);
 h.c.stopMatchCenter();assert.equal(h.pending.size,0);
});
test('background failure keeps the last successful list; manual refresh and retry recover',async()=>{
 const h=harness();await h.c.renderMatchCenter();const before=h.nodes.matchCenterBody.innerHTML;h.setError(true);await h.tick();
 assert.equal(h.nodes.matchCenterBody.innerHTML,before);assert.match(h.nodes.matchCenterStatus.textContent,/Synchronisation impossible/);assert.equal(h.pending.size,1);
 h.setError(false);h.setRows([{...row,home_score:3}]);await h.nodes.matchCenterRefresh.onclick();
 assert.match(h.nodes.matchCenterBody.innerHTML,/Rouge 3 – 0 Bleu/);
});
test('a late response does not redraw during a newly opened modal or after leaving the view',async()=>{
 const h=harness();await h.c.renderMatchCenter();const before=h.nodes.matchCenterBody.innerHTML;let resolve;
 h.setGate(new Promise(r=>{resolve=r}));const bg=h.c.refreshMatchCenter(true);h.nodes.saModal={};resolve([{...row,home_score:7}]);await bg;assert.equal(h.nodes.matchCenterBody.innerHTML,before);delete h.nodes.saModal;
 h.setGate(new Promise(r=>{resolve=r}));const late=h.c.refreshMatchCenter(true);h.c.active='overview';h.c.stopMatchCenter();resolve([{...row,home_score:8}]);await late;assert.equal(h.nodes.matchCenterBody.innerHTML,before);assert.equal(h.pending.size,0);
});
test('fresh manual correction wins over an older automatic request',async()=>{
 const h=harness();await h.c.renderMatchCenter();let resolve;h.setGate(new Promise(r=>{resolve=r}));const bg=h.c.refreshMatchCenter(true);
 h.setRows([{...row,home_score:4}]);await h.c.renderMatchCenter();resolve([{...row,home_score:1}]);await bg;
 assert.match(h.nodes.matchCenterBody.innerHTML,/Rouge 4 – 0 Bleu/);
 assert.equal(h.contentWrites,1);
});
