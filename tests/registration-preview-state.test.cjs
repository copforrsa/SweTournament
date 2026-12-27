const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const {stages,joinStatus,kingRules}=require('../registration-preview.js');
test('Tournament and simple match each have their real lifecycle',()=>{
 assert.deepEqual(stages('tournament').map(([key])=>key),['open','closed','review','ready','live','finished','expired']);
 assert.deepEqual(stages('simple').map(([key])=>key),['open','full','closed','finished','expired']);
});
test('Simple event modes preserve invitations, requests and full capacity',()=>{
 for(const access of ['auto','link','private','manual']) {
  for(const full of [true,false]) {
   assert.equal(joinStatus({access,invited:true,full}),full?'waiting':'confirmed');
   assert.equal(joinStatus({access,invited:false,full}),access==='private'?'blocked':access==='manual'?'requested':full?'waiting':'confirmed');
  }
 }
});
test('Roi du terrain opening points and draw rule',()=>{
 assert.match(kingRules('king_of_pitch'),/3 points au premier match, puis 4 points/);
 assert.match(kingRules('king_of_pitch'),/Aucun nul au premier match/);
 assert.match(kingRules('swe_crown'),/les deux équipes quittent/);
});
test('Studio remains isolated and supports both workflows',()=>{
 const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8'),html=read('registration-preview.html'),js=read('registration-preview.js');
 assert.match(html,/connect-src 'none'; form-action 'none'/);
 assert.match(html,/id="previewType"/);
 assert.match(html,/value="simple"/);
 assert.match(html,/data-size="390"/);
 assert.doesNotMatch(js,/\b(fetch|XMLHttpRequest|sendBeacon|localStorage|sessionStorage)\s*\(/);
 assert.match(js,/Viens-tu seul ou avec des invités/);
 assert.match(js,/Participes-tu au tournoi/);
 assert.match(js,/Que veux-tu modifier/);
 assert.match(js,/Motif de désinscription/);
 assert.match(js,/Gérer ma 3e mitan/);
});
