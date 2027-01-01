const {test}=require('node:test');
const assert=require('node:assert/strict');
const scoring=require('../king-scoring131.js');
const rounds=require('../live-king-rounds132.js');
const teams=['A','B','C','D','E','F'].map(id=>({id,name:id}));
const mk=(order,role,h,a,hs,as,status='finished')=>({id:String(order),home_team_id:h,away_team_id:a,home_score:hs,away_score:as,status,match_order:order,rotation_role:role,round_label:'Tour '+Math.ceil(order/3)});
test('New Roi du terrain awards 3 on opening at Carrefour, 4 thereafter, 3 elsewhere and never resolves draws via tie-break',()=>{
 const t={format:'swe_crown',tournament_date:'2027-01-03'};
 const m=mk(1,'king','A','B',2,1),draw={...mk(4,'king','A','C',2,2),tie_break_winner_team_id:'A',tie_break_method_used:'king_retains'};
 const s=scoring.create(t,[m,draw]);assert.equal(s.victoryPoints(m),3);assert.equal(s.victoryPoints(mk(4,'king','A','C',3,2)),4);assert.equal(scoring.create(t,[mk(4,'king','A','C',3,2)]).victoryPoints(mk(4,'king','A','C',3,2)),4);assert.equal(scoring.create(t,[]).victoryPoints({match_order:4,rotation_role:'king'}),4);assert.equal(scoring.create({...t,tournament_date:'2026-12-28'},[m]).victoryPoints(m),4,'older editions preserved');assert.equal(s.victoryPoints(mk(2,'middle','C','D',3,2)),3);assert.equal(s.winner(draw),null);assert.equal(s.winner({...mk(1,'king','A','B',1,1),tie_break_winner_team_id:'B'}),null);
 assert.equal(scoring.create({...t,format:'king_of_pitch'},[m]).victoryPoints(m),3,'historical opening rule preserved');
});
test('First-round draw at Carrefour gives no winner and leaves the throne vacant',()=>{
 const t={format:'swe_crown',tournament_date:'2027-01-03',rotation_state:{round:2,team_count:6,matches_per_round:3,king_holder_team_id:null}};
 const m=[mk(1,'king','A','B',1,1),mk(2,'middle','C','D',2,1),mk(3,'stream','E','F',3,1),mk(4,'king','C','E',0,0,'scheduled')];
 const s=scoring.create(t,m),model=rounds.create(t,teams,m,s);assert.equal(s.winner(m[0]),null);assert.equal(model.holder,null);assert.equal(model.rounds.find(r=>r.number===1).holderAfter,null);assert.equal(model.rounds.find(r=>r.number===2).holderBefore,null);
});
test('Crown clears incumbent on a draw; next round has a vacant throne',()=>{
 const t={format:'swe_crown',rotation_state:{round:3,team_count:6,matches_per_round:3,king_holder_team_id:null}};
 const m=[mk(1,'king','A','B',3,1),mk(2,'middle','C','D',3,2),mk(3,'stream','E','F',2,1),mk(4,'king','A','C',1,1),mk(5,'middle','B','D',1,0),mk(6,'stream','E','F',2,1),mk(7,'king','D','E',0,0,'scheduled')];
 const model=rounds.create(t,teams,m,scoring.create(t,m));assert.equal(model.holder,null);assert.equal(model.rounds[1].holderAfter,null);assert.equal(model.rounds[0].holderBefore,null);
});


test('unlimited Roi du terrain round editor swaps teams, protects played fixtures and sends only the current round',async()=>{
 const fs=require('node:fs');const source=fs.readFileSync(require('node:path').resolve(__dirname,'../king-rotation-auto-ui.js'),'utf8');
 const start=source.indexOf('function crownRoundActions('),end=source.indexOf('function mount(){',start);assert.ok(start>0&&end>start);
 class El{constructor(tag,text){this.tag=tag;this.textContent=text||'';this.children=[];this.style={};this.dataset={};this.events={};this.disabled=false;this.value='';}append(...els){this.children.push(...els)}setAttribute(k,v){this[k]=v}addEventListener(k,v){this.events[k]=v}remove(){}}
 const find=(root,pred)=>pred(root)?root:root.children.map(x=>find(x,pred)).find(Boolean);
 const all=(root,pred)=>[...(pred(root)?[root]:[]),...root.children.flatMap(x=>all(x,pred))];
 const calls=[],state={goals:[]};
 const mount=new Function('S','sb','make','confirm','toast','refresh','loadAll','let pending=false;const admin=()=>true;'+source.slice(start,end)+';return crownRoundActions;')(state,{rpc:async(name,args)=>{calls.push({name,args});return {data:{modified:2}}}},(tag,txt)=>new El(tag,txt),()=>true,()=>{},async()=>{},async()=>{});
 const current={id:'T',status:'draft'},panel=new El('div');
 const rows=[mk(16,'king','A','B',0,0,'in_progress'),mk(17,'middle','C','D',0,0,'in_progress'),mk(18,'stream','E','F',0,0,'in_progress')].map((m,i)=>({...m,pitch:['Carrefour','Mercedes','Boulogne'][i]}));
 mount(current,panel,teams,rows,6,[]);
 const edit=find(panel,x=>x.textContent.includes('Modifier les matchs du tour'));assert.ok(edit&&!edit.disabled);
 edit.onclick();const picks=all(panel,x=>x.tag==='select');assert.equal(picks.length,6);
 picks[0].value='C';picks[0].events.change();assert.equal(picks[2].value,'A');
 const save=find(panel,x=>x.textContent==='Enregistrer les rencontres');assert.equal(save.disabled,false);
 await save.onclick();assert.equal(calls[0].name,'swe_crown_edit_round_v2');assert.equal(calls[0].args.p_round,6);assert.deepEqual(calls[0].args.p_matches.map(x=>[x.home_team_id,x.away_team_id]),[['C','B'],['A','D'],['E','F']]);
 const protectedPanel=new El('div');mount(current,protectedPanel,teams,[{...rows[0],status:'finished'},rows[1],rows[2]],6,[]);
 assert.equal(find(protectedPanel,x=>x.textContent==='🏁 Terminer le tournoi').disabled,true);
 find(protectedPanel,x=>x.textContent.includes('Modifier les matchs du tour')).onclick();const locked=all(protectedPanel,x=>x.tag==='select');assert.equal(locked[0].disabled,true);assert.equal(locked[1].disabled,true);assert.equal(locked[2].disabled,false);
 locked[2].value='A';locked[2].events.change();assert.equal(locked[2].value,'C','cannot swap a team from a protected match');
});
