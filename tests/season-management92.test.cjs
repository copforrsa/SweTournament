const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const app=read('app.js'),index=read('index.html');
const src=app.slice(app.indexOf('function seasonNameConflict92('),app.indexOf('function renderSeasonManagement()'));
test('name conflicts are case insensitive, trim spaces, and exclude the current season',()=>{
 const c=vm.createContext({});vm.runInContext(src,c);
 const rows=[{id:'one',name:'Saison 1 — Août à novembre 2026'},{id:'two',name:'Saison 2 — Décembre 2026 à mars 2027'}];
 assert.equal(c.seasonNameConflict92('  SAISON  1 — Août à novembre 2026  ','two',rows),true);
 assert.equal(c.seasonNameConflict92(' Saison 1 — Août à novembre 2026 ','one',rows),false);
 assert.equal(c.seasonNameConflict92('Saison 3','one',rows),false);
});
test('renaming updates only the name and scopes writes to the selected workspace and original name',()=>{
 assert.match(app,/from\('seasons'\)\.update\(\{name\}\)\.eq\('id',season\.id\)\.eq\('workspace_id',workspaceId\)\.eq\('name',state\.originalName\)\.select\('id,name'\)/);
 assert.match(app,/from\('seasons'\)\.delete\(\)\.eq\('id',season\.id\)\.eq\('workspace_id',workspaceId\)/);
 assert.match(app,/Ils passeront hors saison/);
 assert.match(app,/if\(!isAdmin\(\)\|\|S\.workspace\?\.id!==workspaceId/);
 assert.match(index,/season-manager92\.css\?v=92/);assert.match(index,/app\.js\?v=92/);
});
