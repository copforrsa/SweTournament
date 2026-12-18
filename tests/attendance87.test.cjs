const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
const fn=src.slice(src.indexOf('function attendanceLevel87('),src.indexOf('const rosterCache39='));
const context=vm.createContext({esc:String});
vm.runInContext(fn,context);
const level=(n,played,total)=>context.attendanceLevel87({n,recent_played:played,recent_total:total})[1];
test('first two completed participations never earn a senior badge',()=>{
 assert.equal(level(0,0,0),'Nouveau');
 assert.equal(level(1,1,1),'De retour');
 assert.equal(level(2,2,2),'De retour');
 assert.equal(level(2,2,9),'De retour');
});
test('highest eligible tier on exact fractions and completed seniority',()=>{
 assert.equal(level(3,3,3),'Habitué');
 assert.equal(level(4,4,4),'Habitué');
 assert.equal(level(5,5,5),'Régulier');
 assert.equal(level(9,9,9),'Régulier');
 assert.equal(level(10,9,10),'Pilier du groupe');
 assert.equal(level(11,9,10),'Pilier du groupe');
 assert.equal(level(8,8,10),'Régulier');
 assert.equal(level(7,7,10),'Régulier');
 assert.equal(level(6,6,10),'Habitué');
 assert.equal(level(7,4,10),'Habitué');
 assert.equal(level(3,3,10),'Occasionnel');
 assert.equal(level(10,0,10),'Occasionnel');
 assert.equal(level(8,8,9),'Régulier');
});
test('planned third participation does not change the historical ratio',()=>{
 const gilles={n:2,recent_played:2,recent_total:9};
 const html=context.attendanceSummary88(gilles,true);
 assert.match(html,/De retour · 2\/9/);
 assert.match(html,/3ᵉ participation prévue/);
 assert.match(context.attendanceSummary88({n:1,recent_played:1,recent_total:1},true),/2ᵉ participation prévue/);
 assert.match(context.attendanceSummary88({n:0},true),/1ʳᵉ participation prévue/);
 assert.match(context.attendanceSummary88({n:11},true),/12ᵉ participation prévue/);
 assert.doesNotMatch(context.attendanceSummary88(gilles,false),/prévue/);
});
test('planned label only for an active confirmed non-substitute registration',()=>{
 const t={status:'draft'},r={present:true,registration_status:'confirmed'};
 assert.equal(context.isPlannedParticipation88(t,r),true);
 assert.equal(context.isPlannedParticipation88(t,{present:true}),true);
 for(const status of ['waitlist','cancelled','late_withdrawal','payment_pending']){
  assert.equal(context.isPlannedParticipation88(t,{...r,registration_status:status}),false);
 }
 assert.equal(context.isPlannedParticipation88(t,{...r,present:false}),false);
 assert.equal(context.isPlannedParticipation88(t,{...r,is_substitute:true}),false);
 assert.equal(context.isPlannedParticipation88({status:'finished'},r),false);
 assert.equal(context.isPlannedParticipation88({status:'cancelled'},r),false);
});
test('completed results continue to move players up and down',()=>{
 assert.equal(level(11,8,10),'Régulier');
 assert.equal(level(12,9,10),'Pilier du groupe');
 assert.match(src,/completed:ordered\(/);
 assert.match(src,/swe_roster_attendance87/);
 assert.doesNotMatch(src,/Au moins deux retours après avoir manqué/);
});
