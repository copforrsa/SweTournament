const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../rating-v2.js');
const {matchRatings,calculate}=require('../tournament-mvp119.js');
function fixture(version=2){
 const tournament={id:'tour',rating_version:version,status:'live'};
 const teams=[{id:'a',tournament_id:'tour',name:'A'},{id:'b',tournament_id:'tour',name:'B'}];
 const players=[{id:'p1',name:'P1'},{id:'p2',name:'P2'},{id:'p3',name:'P3'}];
 const matches=[{id:'m1',tournament_id:'tour',rating_version:version,status:'finished',home_team_id:'a',away_team_id:'b',home_score:2,away_score:0,home_goalkeeper_id:'p2'},{id:'m2',tournament_id:'tour',rating_version:version,status:'live',home_team_id:'a',away_team_id:'b',home_score:0,away_score:0}];
 const assignments=[{match_id:'m1',team_id:'a',player_id:'p1'},{match_id:'m1',team_id:'a',player_id:'p2'},{match_id:'m1',team_id:'b',player_id:'p3'},{match_id:'m1',team_id:'a',player_id:'p1'},{match_id:'m2',team_id:'a',player_id:'p1'}];
 const goals=[{match_id:'m1',scorer_player_id:'p1',assister_player_id:'p2'},{match_id:'m1',scorer_player_id:'p1'}];
 return {tournament,teams,players,matches,assignments,goals};
}
test('V2: one rating per actual appearance, correct events and clean-sheet bonus',()=>{
 const input=fixture(),rows=matchRatings(input);
 assert.equal(rows.length,3);
 assert(rows.every(x=>x.matchId==='m1'));
 const scorer=rows.find(x=>x.playerId==='p1'),keeper=rows.find(x=>x.playerId==='p2');
 assert.equal(scorer.rating,8.5);assert.equal(scorer.g,2);
 assert.equal(keeper.rating,8.25);assert.equal(keeper.goalkeeperBonus,.75);assert.equal(keeper.a,1);
 assert.equal(rows.find(x=>x.playerId==='p3').rating,5.25);
 const rankings=calculate(input);assert.equal(rankings[0].avg,scorer.rating);assert.equal(rankings[1].avg,keeper.rating);
});
test('Legacy match ratings remain compatible; unfinished games never count',()=>{
 const rows=matchRatings(fixture(1));
 assert.equal(rows.length,3);
 assert.equal(rows.find(x=>x.playerId==='p1').rating,8);
 assert.equal(rows.find(x=>x.playerId==='p2').rating,6.5);
 assert.equal(rows.find(x=>x.playerId==='p3').rating,4);
 assert(rows.every(x=>x.goalkeeperBonus===0));
});
