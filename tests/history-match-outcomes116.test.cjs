const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'..','styles.css'),'utf8');
const begin=source.indexOf('function historyMatchOutcome116(');
const end=source.indexOf('\n}',source.indexOf('function historyTeamName116('))+2;
assert.ok(begin>=0&&end>begin);
const sandbox={esc:s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;')};
vm.runInNewContext(source.slice(begin,end),sandbox);
const outcome=sandbox.historyMatchOutcome116,render=sandbox.historyTeamName116;
const m={status:'finished',home_score:0,away_score:2,home_team_id:'a',away_team_id:'b'};
test('winning and losing teams distinct for either side',()=>{
 assert.equal(outcome(m,'home').kind,'loss');assert.equal(outcome(m,'away').kind,'win');
 assert.equal(outcome({...m,home_score:4},'home').kind,'win');
 assert.equal(outcome({...m,home_score:4},'away').kind,'loss');
 assert.match(render(m,'away','Real de Madre'),/data-match-outcome="win"[^>]*>Real de Madre<small[^>]*>Victoire/);
});
test('draws use neutral status, including 0–0',()=>{
 for(const score of [0,2])for(const side of ['home','away'])assert.equal(outcome({...m,home_score:score,away_score:score},side).kind,'draw');
});
test('decided ties retain the actual winner, invalid tie breaker does not invent a winner',()=>{
 const tied={...m,home_score:2,tie_break_winner_team_id:'b'};
 assert.equal(outcome(tied,'away').label,'Victoire au départage');
 assert.equal(outcome(tied,'home').label,'Défaite au départage');
 assert.equal(outcome({...tied,tie_break_winner_team_id:'x'},'away').kind,'draw');
});
test('scheduled and live matches never get a final result',()=>{
 for(const status of ['scheduled','live','in_progress'])assert.equal(outcome({...m,status},'away').kind,'pending');
 assert.equal(outcome({...m,home_score:null},'home').kind,'pending');
 assert.equal(outcome({...m,status:'live',finished_at:'2026-12-26'},'away').kind,'win');
});
test('both public result renderers use the same accessible styles',()=>{
 assert.equal((source.match(/historyTeamName116\(m,'home'/g)||[]).length,2);
 assert.equal((source.match(/historyTeamName116\(m,'away'/g)||[]).length,2);
 for(const kind of ['win','loss','draw'])assert.match(css,new RegExp('history-team-name--'+kind+'\\{'));
 assert.match(render(m,'away','<Team>'),/&lt;Team&gt;/);
});
