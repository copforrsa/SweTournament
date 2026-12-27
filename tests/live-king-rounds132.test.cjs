const test=require('node:test');
const assert=require('node:assert/strict');
const scoring=require('../king-scoring131.js');
const rounds=require('../live-king-rounds132.js');
const teams=Array.from('abcdefg',id=>({id,name:id.toUpperCase()}));
const tour={format:'king_of_pitch',tournament_date:'2026-12-27',rotation_state:{round:2,team_count:6,matches_per_round:3,king_holder_team_id:'a'}};
const m=(n,p,home,away,hs,as,status='finished',extra={})=>({id:'m'+n,match_order:n,round_label:'Roi du terrain · Tour '+(Math.floor((n-1)/3)+1),pitch:p,rotation_role:p==='Carrefour'?'king':p==='Mercedes'?'middle':'stream',home_team_id:home,away_team_id:away,home_score:hs,away_score:as,status,...extra});
const matches=[m(1,'Carrefour','a','b',2,0),m(2,'Mercedes','c','d',2,1),m(3,'Boulogne','e','f',0,0,'finished',{tie_break_winner_team_id:'e'}),m(4,'Carrefour','a','c',0,0,'finished',{tie_break_winner_team_id:'a',tie_break_method_used:'king_retains'}),m(5,'Mercedes','b','e',0,0,'in_progress'),m(6,'Boulogne','d','f',0,0,'in_progress')];
const model=(t=tour,ts=teams.slice(0,6),ms=matches)=>rounds.create(t,ts,ms,scoring.create(t,ms));
test('A mixed-status round always contains all three fixtures, in terrain order',()=>{
 const result=model();assert.equal(result.rounds.length,2);
 assert.deepEqual(result.rounds.map(r=>[r.number,r.completed,r.status,r.expected]),[[2,1,'live',3],[1,3,'finished',3]]);
 assert.deepEqual(result.rounds[0].slots.map(s=>s.match.id),['m4','m5','m6']);
 assert.deepEqual(result.rounds[0].slots.map(s=>s.role),['king','middle','stream']);
});
test('Draw retains crown without treating challenger as defeated; later winner takes title immediately',()=>{
 const result=model();assert.equal(result.holder,'a');assert.equal(result.rounds[0].holderBefore,'a');assert.equal(result.rounds[0].holderAfter,'a');
 assert.equal(scoring.create(tour,matches).winner(matches[3]),null);
 const newMatch={...matches[3],away_score:2,tie_break_method_used:null,tie_break_winner_team_id:null};
 const changed=model(tour,teams.slice(0,6),[...matches.slice(0,3),newMatch,...matches.slice(4)]);
 assert.equal(changed.holder,'c');assert.equal(changed.rounds[0].holderAfter,'c');assert.equal(changed.rounds[1].holderAfter,'a');
});
test('Opening crown is unknown before the first result; a penalty win establishes it',()=>{
 const before={...tour,rotation_state:{round:1,team_count:6,matches_per_round:3}};
 const ms=matches.slice(0,3).map(x=>({...x,status:'scheduled',home_score:0,away_score:0,tie_break_winner_team_id:null}));
 assert.equal(model(before,teams.slice(0,6),ms).holder,null);
 ms[0]={...ms[0],status:'finished',tie_break_winner_team_id:'b',tie_break_method_used:'penalties_3'};
 assert.equal(model(before,teams.slice(0,6),ms).holder,'b');
});
test('Custom games do not displace a round, and missing fixtures are represented as empty slots',()=>{
 const custom={...m(7,'Carrefour','a','f',0,8),king_custom_match:true};
 const result=model(tour,teams.slice(0,6),[...matches.slice(0,5),custom]);
 assert.equal(result.custom.length,1);assert.equal(result.rounds[0].slots[2].match,null);assert.equal(result.rounds[0].expected,3);assert.equal(result.holder,'a');
});
test('Smaller tournaments retain their real match count and odd-team rest information',()=>{
 const small={...tour,rotation_state:{round:1,team_count:5,matches_per_round:2}};
 const ms=matches.slice(0,2);
 const result=model(small,teams.slice(0,5),ms);
 assert.equal(result.rounds[0].slots.length,2);assert.equal(result.rounds[0].rest,'e');assert.equal(result.rounds[0].status,'finished');
 const seven={...tour,rotation_state:{round:1,team_count:7,matches_per_round:3}};
 assert.equal(model(seven,teams,matches.slice(0,3)).rounds[0].rest,'g');
});

test('Live loads round model and updated stylesheet before rendering',()=>{
 const html=require('node:fs').readFileSync(require('node:path').resolve(__dirname,'../live.html'),'utf8');
 assert(html.indexOf('live-king-rounds132.js')>=0&&html.indexOf('./live.js?v=')>html.indexOf('live-king-rounds132.js'));
 const dashboardVersion=html.match(/live-dashboard130\.css\?v=(\d+)-[^"']+/);
 assert.ok(dashboardVersion&&Number(dashboardVersion[1])>=133,'Live loads mobile dashboard revision 133 or newer');
 assert.ok(html.indexOf('live-dashboard130.css?v=')<html.indexOf('./live.js?v='),'stylesheet precedes live rendering');
});

test('Filter counts are individual matches, and a mixed tour remains visible under either matching filter',()=>{
 const result=model();
 assert.deepEqual(result.counts,{all:6,live:2,finished:4,scheduled:0});
 assert.deepEqual(result.rounds[0].counts,{all:3,live:2,finished:1,scheduled:0});
 assert.deepEqual(result.rounds[1].counts,{all:3,live:0,finished:3,scheduled:0});
 assert.deepEqual(result.rounds.filter(r=>r.counts.live>0).map(r=>r.slots.length),[3]);
 assert.deepEqual(result.rounds.filter(r=>r.counts.finished>0).map(r=>r.slots.length),[3,3]);
 const custom={...m(7,'Carrefour','a','f',0,8,'in_progress'),king_custom_match:true};
 assert.equal(model(tour,teams.slice(0,6),[...matches,custom]).counts.live,3);
});
