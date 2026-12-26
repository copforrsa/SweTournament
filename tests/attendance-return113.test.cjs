const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const app=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
const source=app.slice(app.indexOf('function rosterTag39('),app.indexOf('function attendanceTag87('));
const {attendanceLevel87:level,attendanceReturnDays113:gap,rosterTag39:legacy}=vm.runInNewContext(source+'\n({attendanceLevel87,attendanceReturnDays113,rosterTag39})');
const title=s=>level(s)[1];
test('two participations are not a return and recent appearances stay recent',()=>{
 assert.equal(title({n:2,recent_played:2,recent_total:8}),'2 participations');
 assert.equal(title({n:1}),'1 participation');
 assert.equal(title({n:0}),'Nouveau');
 assert.doesNotMatch(legacy(2),/retour/i);
 assert.equal(gap({last_played:'2026-12-20',last:'2026-11-01'},'2026-12-27'),7);
 assert.equal(gap({last_played:'2026-10-28'},'2026-12-27'),60);
 assert.equal(gap({last_played:'2026-10-29'},'2026-12-27'),59);
 assert.equal(gap({last:'2026-12-20'},'2026-12-27'),7);
 assert.equal(gap({},'2026-12-27'),0);
 assert.equal(gap({last:'2026-12-30'},'2026-12-27'),0);
});
test('pillars need both at least 10 visits and 80% presence, without rounding',()=>{
 assert.equal(title({n:15,recent_played:8,recent_total:10}),'Pilier du groupe');
 assert.equal(title({n:15,recent_played:7,recent_total:10}),'Régulier');
 assert.equal(title({n:9,recent_played:9,recent_total:10}),'Régulier');
 assert.equal(title({n:15,recent_played:79,recent_total:100}),'Régulier');
 assert.equal(title({n:4,recent_played:1,recent_total:5}),'Occasionnel');
});
test('occasional attendance alone never selects return phrases',()=>{
 const category=app.match(/const category=s\.games>50[^;]*;/)[0];
 assert.match(category,/gap>=60\?'return':'regular'/);
 assert.doesNotMatch(category,/occasional87/);
});

test('player profile renders membership status directly, not only via later decorations',()=>{
 assert.match(app,/data-group-state40="1"[^\n]*Invité · ne fait pas partie du groupe/);
});
