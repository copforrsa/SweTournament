const test=require('node:test');
const assert=require('node:assert/strict');
const {create}=require('../king-scoring131.js');
test('manual compensations apply only to the decided winning team and tournament',()=>{
 const t={id:'tour',format:'king_of_pitch',tournament_date:'2026-12-27',rotation_state:{matches_per_round:3,king_points_overrides:{r:{points:4,winner_team_id:'red',reason:'Compensation'},o:{points:4,winner_team_id:'orange',reason:'Compensation'}}}};
 const first={id:'first',status:'finished',pitch:'Carrefour',round_label:'Tour 1',home_team_id:'black',away_team_id:'green',home_score:2,away_score:0};
 const red={id:'r',status:'finished',pitch:'Mercedes',round_label:'Tour 6',home_team_id:'blue',away_team_id:'red',home_score:1,away_score:2};
 const orange={id:'o',status:'finished',pitch:'Boulogne',round_label:'Tour 6',home_team_id:'orange',away_team_id:'green',home_score:2,away_score:1};
 const matches=[first,red,orange],score=create(t,matches);
 assert.equal(score.victoryPoints(first),3);
 assert.equal(score.victoryPoints(red),4);assert.equal(score.victoryPoints(orange),4);
 assert.equal(score.victoryPoints({...red,home_score:3}),3);
 assert.equal(score.victoryPoints({...red,status:'in_progress'}),3);
 assert.equal(score.onKing(red),false);
 assert.equal(create({...t,rotation_state:{}},matches).victoryPoints(red),3);
 assert.equal(create({...t,tournament_date:'2026-12-20'},matches).victoryPoints(red),3);
});