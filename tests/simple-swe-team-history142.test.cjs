const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const source=read('player-home.js');
const api=vm.runInNewContext(`(()=>{const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));${source.slice(source.indexOf('function simpleTeamLabel('),source.indexOf('function draw61('))};return {simpleTeamLabel,simpleTeamDetails}})()`);
const teams={published_at:'2026-12-29',my_team:'b',a:[{name:'Alex',me:false}],b:[{name:'Alex',me:true},{name:'<img src=x>',me:false}],substitutes:[]};
test('Personal assignment is determined by API key not matching names and both compositions stay visible inside player space',()=>{
 const html=api.simpleTeamDetails({id:'test',published_teams:teams},'history');
 assert.match(html,/Ton équipe : Équipe B/);assert.match(html,/Voir les compositions/);
 assert.match(html,/Équipe A · 1/);assert.match(html,/Équipe B · 2/);
 assert.equal((html.match(/class="simple-roster-me"/g)||[]).length,1);
 assert.doesNotMatch(html,/<img src=x>/);assert.match(html,/&lt;img src=x&gt;/);
 assert.equal(api.simpleTeamDetails({id:'test',published_teams:{...teams,published_at:null}},'active'),'');
 assert.match(api.simpleTeamDetails({id:'test',published_teams:{...teams,my_team:'substitutes',substitutes:[{name:'Joueur',me:true}]}},'active'),/Tu es remplaçant/);
});
test('Production includes team in Home, upcoming matches, organized matches and newest-first archive; refresh preserves expanded lists',()=>{
 for(const context of ["next,'home'","x,'active'","x,'created'","x,'history'"])assert.ok(source.includes('simpleTeamDetails('+context+')'));
 assert.match(source,/x\.match_status==='finished'/);assert.match(source,/Terminé.*x\.score81/);
 assert.match(source,/Date\.parse\(b\.start_at\)-Date\.parse\(a\.start_at\)/);
 assert.match(source,/details\[data-simple-rosters\]\[open\]/);
 assert.ok(read('assets/generated/swe-runtime-r550-part1.js').includes(source.trim()));
});
test('SQL uses stable identity, only published/private-authorized results and refuses closure before publication',()=>{
 const sql=read('supabase/migrations/20261229155733_simple_swe_player_team_history142.sql');
 assert.match(sql,/r\.vote_key=e\.player->>'vote_key'/);
 assert.match(sql,/'my_team',\(SELECT CASE WHEN count\(\*\)=1 THEN min\(k\) END/);
 assert.match(sql,/s\.status IN \('open','finished'\)/);
 assert.match(sql,/'match_status',s\.status,'score81',s\.score81/);
 assert.match(sql,/generated_teams->>'published_at' is not null and private\.full81/);
 assert.match(sql,/status <> 'finished' and generated_teams is not null/);
 assert.match(sql,/REVOKE ALL ON FUNCTION private\.published_simple_swe_teams_v1/);
 assert.match(read('simple-swe-page-v4350.js'),/x\.generated_teams\?\.published_at&&Number\(x\.confirmed\)/);
});