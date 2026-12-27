const {test}=require('node:test');
const assert=require('node:assert/strict');
const scoring=require('../king-scoring131.js');
const rounds=require('../live-king-rounds132.js');
const teams=['A','B','C','D','E','F'].map(id=>({id,name:id}));
const mk=(order,role,h,a,hs,as,status='finished')=>({id:String(order),home_team_id:h,away_team_id:a,home_score:hs,away_score:as,status,match_order:order,rotation_role:role,round_label:'Tour '+Math.ceil(order/3)});
test('Crown awards 4 from opening, 3 elsewhere and never resolves draws via tie-break',()=>{
 const t={format:'swe_crown',tournament_date:'2027-01-03'};
 const m=mk(1,'king','A','B',2,1),draw={...mk(4,'king','A','C',2,2),tie_break_winner_team_id:'A',tie_break_method_used:'king_retains'};
 const s=scoring.create(t,[m,draw]);assert.equal(s.victoryPoints(m),4);assert.equal(s.victoryPoints(mk(2,'middle','C','D',3,2)),3);assert.equal(s.winner(draw),null);
 assert.equal(scoring.create({...t,format:'king_of_pitch'},[m]).victoryPoints(m),3,'historical opening rule preserved');
});
test('Crown clears incumbent on a draw; next round has a vacant throne',()=>{
 const t={format:'swe_crown',rotation_state:{round:3,team_count:6,matches_per_round:3,king_holder_team_id:null}};
 const m=[mk(1,'king','A','B',3,1),mk(2,'middle','C','D',3,2),mk(3,'stream','E','F',2,1),mk(4,'king','A','C',1,1),mk(5,'middle','B','D',1,0),mk(6,'stream','E','F',2,1),mk(7,'king','D','E',0,0,'scheduled')];
 const model=rounds.create(t,teams,m,scoring.create(t,m));assert.equal(model.holder,null);assert.equal(model.rounds[1].holderAfter,null);assert.equal(model.rounds[0].holderBefore,null);
});
