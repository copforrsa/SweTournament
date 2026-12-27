'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const live=fs.readFileSync(path.resolve(__dirname,'../live.js'),'utf8');
const css=fs.readFileSync(path.resolve(__dirname,'../live-dashboard130.css'),'utf8');
const escLine=live.split('\n').find(line=>line.startsWith('const esc='));
const helper=live.slice(live.indexOf('function teamColor(t)'),live.indexOf('function teamFg(bg)'));
const label=new Function(escLine+'\n'+helper+'\nreturn rankingTeamLabel;')();
test('ranking dots use current team colors, not names or position',()=>{
 const colors=['#dc2626','#f97316','#2563eb','#111827','#f8fafc','#16a34a','#7c3aed'];
 for(const color of colors){
   const html=label({name:'Equipe arbitraire',color},'Équipe de test');
   assert.ok(html.includes('--team-color:'+color));
   assert.ok(html.includes('<b>Équipe de test</b>'));
 }
 assert.ok(label({name:'Rouges',color:'#16a34a'},'Rouges').includes('--team-color:#16a34a'));
});
test('unsafe color and team name input remain escaped',()=>{
 const html=label({color:'red;display:none'},'<img src=x>');
 assert.ok(html.includes('--team-color:#64748b'));
 assert.ok(html.includes('&lt;img src=x&gt;'));
 assert.ok(!html.includes('display:none'));
});
test('all live ranking rows use the label and dots remain visible on white and mobile',()=>{
 assert.ok(live.includes('rankingTeamLabel(teamMap.get(String(r.id)),r.name)'));
 assert.match(css,/\.live-ranking-team \.live-color-dot\{[^}]*border:1px solid/);
 assert.match(css,/\.live-ranking-team \.live-color-dot\{width:10px;height:10px;flex-basis:10px\}/);
});
