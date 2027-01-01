'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const rules=require('../king-scoring131.js');
const teams=['Rouge','Bleu','Vert','Jaune','Orange','Violet'].map(name=>({id:name,name,tournament_id:'t'}));
const t={id:'t',format:'king_of_pitch',rotation_mode:'king_of_pitch',tournament_date:'2026-12-27',rotation_state:{matches_per_round:3}};
const m=(order,home,away,hs,as,pitch,extra={})=>({id:'m'+order,tournament_id:'t',match_order:order,home_team_id:home,away_team_id:away,home_score:hs,away_score:as,status:'finished',pitch,round_label:'Roi du terrain · Tour '+Math.ceil(order/3),...extra});
const matches=[
 m(1,'Rouge','Bleu',2,0,'Carrefour'),
 m(2,'Vert','Jaune',2,1,'Mercedes'),
 m(3,'Orange','Violet',0,0,'Boulogne',{tie_break_winner_team_id:'Orange',tie_break_method_used:'shifumi_1'}),
 m(4,'Rouge','Vert',0,0,'Carrefour',{tie_break_winner_team_id:'Rouge',tie_break_method_used:'king_retains'}),
 m(5,'Bleu','Orange',0,0,'Mercedes',{status:'in_progress'}),
 m(6,'Jaune','Violet',0,0,'Boulogne',{status:'scheduled'})
];
const scoreMap=rows=>Object.fromEntries(rows.map(x=>[x.name,x.pts]));
const app=read('app.js'),live=read('live.js'),panel=read('match-standings-panel.js');
function adminRows(tour,ms){
 const start=app.indexOf('function renderTeamRanking(){'),end=app.indexOf("document.querySelectorAll('.rankMode')",start);
 const view={innerHTML:''};new Function('S','currentTour','$','esc','window',app.slice(start,end)+';renderTeamRanking();')({teams,matches:ms},()=>tour,()=>view,v=>v,{SWEKingScoring:rules});
 return Object.fromEntries([...view.innerHTML.matchAll(/<span>([^<]+) <span class="muted">\(\d+ MJ\)<\/span><\/span><b class="right">(\d+) pts/g)].map(v=>[v[1],Number(v[2])]));
}
function liveRows(tour,ms){
 const start=live.indexOf(' const kingScoring=window.SWEKingScoring.create'),end=live.indexOf(" const titles=$",start);
 return new Function('window','tour','scheduled','played','teams',live.slice(start,end)+';return rows;')({SWEKingScoring:rules},tour,ms,ms.filter(x=>x.status==='finished'),teams);
}
function panelRows(tour,ms){
 const start=panel.indexOf(' function standings(t){'),end=panel.indexOf(' function update(){',start);
 return new Function('window','S','tournamentMatches','t',panel.slice(start,end)+';return standings(t);')({SWEKingScoring:rules},{teams,matches:ms},()=>ms,tour);
}
function archiveRows(tour,ms){
 const start=app.indexOf('  // Ne jamais attribuer un point pour un match programmé'),end=app.indexOf('  const ps=new Map(',start);
 return new Function('t','teams','matches',app.slice(start,end)+';return stats;')(tour,teams,ms);
}
function publicRows(tour,ms){
 const start=app.indexOf('    const publicKingScoring=globalThis.SWEKingScoring.create'),end=app.indexOf('    trs.sort(',start);
 return new Function('latest','lteams','lm',app.slice(start,end)+';return trs;')(tour,teams,ms);
}
function verify(ms,expected){
 assert.deepEqual(adminRows(t,ms),expected);
 for(const rows of [liveRows(t,ms),panelRows(t,ms),archiveRows(t,ms),publicRows(t,ms)])assert.deepEqual(scoreMap(rows),expected);
}
test('admin, live, match drawer and archived/public rankings agree on real tournament-shaped fixtures',()=>{
 verify(matches,{Rouge:4,Vert:4,Orange:3,Jaune:0,Violet:0,Bleu:0});
 assert.equal(liveRows(t,matches).find(x=>x.name==='Rouge').v,1);
 assert.equal(liveRows(t,matches).find(x=>x.name==='Rouge').n,1);
});
test('later Carrefour victory awards 4, first victory via shootout awards 3, custom match awards 3',()=>{
 const later=m(4,'Rouge','Vert',1,0,'Carrefour');
 const firstShootout=m(1,'Rouge','Bleu',0,0,'Carrefour',{tie_break_winner_team_id:'Bleu',tie_break_method_used:'penalties_3'});
 const custom=m(9999,'Jaune','Violet',2,0,'Carrefour',{king_custom_match:true});
 verify([firstShootout,matches[1],matches[2],later,custom],{Rouge:4,Bleu:3,Vert:3,Orange:3,Jaune:3,Violet:0});
 assert.equal(rules.create(t,[later]).victoryPoints(later),4,'a missing earlier fixture must not re-label round 2');
});
test('archived dates and non-King formats retain their previous point rules',()=>{
 assert.equal(rules.create({...t,tournament_date:'2026-12-20'},matches).victoryPoints(matches[0]),4);
 assert.equal(rules.create({...t,tournament_date:'2026-10-20'},matches).victoryPoints(matches[0]),3);
 assert.equal(rules.create({...t,format:'classic',rotation_mode:null},matches).victoryPoints(matches[3]),3);
});
test('all relevant scripts load shared scoring before the app and preserve the generated bundle',()=>{
 const html=read('index.html'),liveHtml=read('live.html');assert(html.indexOf('king-scoring131.js')>=0&&html.indexOf('./app.js?v=')>html.indexOf('king-scoring131.js'));
 assert(liveHtml.indexOf('king-scoring131.js')>=0&&liveHtml.indexOf('./live.js?v=')>liveHtml.indexOf('king-scoring131.js'));
 assert(read('assets/generated/swe-runtime-r550-part3.js').includes(panel));
});
