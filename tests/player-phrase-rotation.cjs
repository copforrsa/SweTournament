const assert = require('node:assert/strict');
const {select,week,distinct}=require('../player-phrase-rotation.js');
const p={playerId:'demo-1',personal:['Phrase A','Phrase B','Phrase C','Phrase D'],portrait:'Portrait fixe'};
const dates=['2026-12-27','2027-01-03','2027-01-10','2027-01-17','2027-01-24','2027-01-31'];
const lines=dates.map(date=>select({...p,date}));
assert.equal(new Set(lines.slice(0,4)).size,4);
for(let i=1;i<lines.length;i++)assert.notEqual(lines[i],lines[i-1]);
assert.equal(select({...p,date:'2026-12-27'}),select({...p,date:'2026-12-27'}));
assert.equal(select({...p,date:'2026-12-27'}),select({...p,date:'2026-12-31'}));
assert.equal(week('2027-01-03')-week('2026-12-27'),1);
assert.deepEqual(distinct([' Portrait fixe ','a','A',' b ',''],'Portrait fixe'),['a','b']);
for(const personal of [[],['Unique'],['Unique',' UNIQUE '],null]){
  const values=dates.map(date=>select({...p,personal,date}));
  for(let i=1;i<values.length;i++)assert.notEqual(values[i],values[i-1]);
  assert.ok(values.every(Boolean));
}
assert.ok(!dates.map(date=>select({...p,personal:['Portrait fixe','A','B'],date})).includes('Portrait fixe'));
console.log('Weekly roster phrase rotation: all tests passed');
