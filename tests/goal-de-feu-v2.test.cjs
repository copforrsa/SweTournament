const test=require('node:test');
const assert=require('node:assert/strict');
const R=require('../rating-v2.js');
const MVP=require('../tournament-mvp119.js');
const match={id:'m',tournament_id:'t',rating_version:2,status:'finished',home_team_id:'a',away_team_id:'b',home_score:1,away_score:0,home_goalkeeper_id:'keeper',away_goalkeeper_id:'other',rating_actions:{keeper:{saves:90,defense:90},field:{defense:10}}};
const note=(m,p,team,goals=0,assists=0)=>R.grade({match:m,playerId:p,teamId:team,goals,assists}).rating;
test('clean sheet: one +0.75 keeper bonus only; old action counters ignored',()=>{
 assert.equal(note(match,'keeper','a'),7.75);
 assert.equal(note(match,'field','a'),7);
 assert.equal(note(match,'field','a',1),7.75);
 assert.equal(note(match,'field','a',0,1),7.5);
 assert.equal(note(match,'other','b'),5.5);
 assert.equal(note({...match,away_score:1},'keeper','a'),6);
 assert.equal(note({...match,home_score:0},'other','b'),7.25);
 assert.equal(note({...match,home_score:4},'keeper','a',4),10);
});
const fixture={tournament:{id:'t',rating_version:2,status:'finished'},matches:[match],players:[{id:'keeper',name:'Gardien A'},{id:'other',name:'Gardien B'},{id:'field',name:'Joueur A'}],teams:[{id:'a',name:'A',tournament_id:'t'},{id:'b',name:'B',tournament_id:'t'}],assignments:[{match_id:'m',team_id:'a',player_id:'keeper'},{match_id:'m',team_id:'b',player_id:'other'},{match_id:'m',team_id:'a',player_id:'field'}],goals:[]};
test('live/archive: distinguish only the recorded clean sheet',()=>{
 assert.deepEqual(R.keeperRows(fixture).map(x=>[x.name,x.cleanSheets]),[['Gardien A',1]]);
 const h=R.cleanSheetHtml(match,fixture.assignments,fixture.players,fixture.teams);
 assert.match(h,/Goal de feu/);assert.match(h,/\+0,75 pt/);assert.doesNotMatch(h,/Gardien B/);
 assert.equal(R.cleanSheetHtml({...match,status:'live'},fixture.assignments,fixture.players,fixture.teams),'');
 const live=MVP.render(fixture);assert.match(live,/Gardien du tournoi/);assert.match(live,/7,75/);assert.doesNotMatch(live,/arrêt décisif|intervention défensive/);
});
test('historical rating and 50% MVP eligibility remain unchanged',()=>{
 const legacy={...fixture,tournament:{...fixture.tournament,rating_version:1},matches:[{...match,rating_version:1}]};
 assert.equal(MVP.calculate(legacy).find(p=>p.id==='keeper').avg,6);
 const extended={...fixture,matches:[match,{...match,id:'m2'},{...match,id:'m3'}]};
 assert.equal(MVP.calculate(extended).find(p=>p.id==='keeper').eligible,false);
});
