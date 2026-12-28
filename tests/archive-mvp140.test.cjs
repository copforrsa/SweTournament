const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const s=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
test('archive MVP is calculated from recorded assignments, and both archive views use the same team grid',()=>{
 const a=s.slice(s.indexOf('async function showTournamentHistory'),s.indexOf("$('#newSeasonBtn')",s.indexOf('async function showTournamentHistory')));
 assert.match(a,/from\('match_player_assignments'\)/);
 assert.match(a,/SWETournamentMVP\.render\(\{tournament:t,matches:matches\|\|\[\]/);
 assert.match(a,/assignments:archiveAssignments/);
 assert.match(a,/archiveTeamGrid\(teams,archiveTeamPlayers,S\.players/);
 const p=s.slice(s.indexOf('const historyId=swePublicParams'),s.indexOf('const openTours=',s.indexOf('const historyId=swePublicParams')));
 assert.match(p,/SWEKingScoring\.create\(ht,allHistoryMatches\)/);
 assert.match(p,/archiveTeamGrid\(tteams,teamPlayers,players,standings/);
 assert.match(p,/allHistoryMatches\.filter\(m=>m\.status==='finished'\)/);
});
