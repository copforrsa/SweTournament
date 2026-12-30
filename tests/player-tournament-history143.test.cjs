const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const source=read('player-home.js'),context=vm.createContext({window:{}});
vm.runInContext(read('rating-v2.js'),context);vm.runInContext(read('tournament-mvp119.js'),context);
const api=vm.runInContext(`(()=>{const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));${source.slice(source.indexOf('/* Tournament history:'),source.indexOf('function draw61('))};return {tournamentRoster,tournamentNotes,tournamentAwards,ownTitles,tournamentCard,rankingsMarkup,load:(x)=>{tournamentData=x}}})()`,context);
const x={tournament:{id:'t',status:'finished',rating_version:2,teams_published_at:'2026-12-29',name:'Test',tournament_date:'2026-12-29',rotation_state:{}},
my_player_ids:['p'],notes_enabled:true,awards_enabled:true,teams:[{id:'a',tournament_id:'t',name:'Rouge'},{id:'b',tournament_id:'t',name:'Bleu'}],players:[{id:'p',name:'Alex'},{id:'o',name:'Alex'}],roster:[{team_id:'a',player_id:'p'},{team_id:'b',player_id:'o'}],matches:[{id:'m',tournament_id:'t',match_order:1,status:'finished',home_team_id:'a',away_team_id:'b',home_score:2,away_score:0,home_goalkeeper_id:'p',rating_version:2,pitch:'Carrefour'},{id:'m2',tournament_id:'t',match_order:2,status:'live',home_team_id:'a',away_team_id:'b',home_score:0,away_score:0,rating_version:2}],assignments:[{match_id:'m',player_id:'p',team_id:'a'},{match_id:'m',player_id:'o',team_id:'b'},{match_id:'m2',player_id:'p',team_id:'a'}],goals:[{match_id:'m',scorer_player_id:'p'},{match_id:'m',scorer_player_id:'p'}],top:[{player_id:'p',name:'Alex',avg_rating:9.25},{player_id:'o',name:'Alex',avg_rating:5}]};
test('Published rosters + identity, not nickname',()=>{
 const html=api.tournamentRoster(x,'test');assert.match(html,/Ton équipe : Rouge/);assert.match(html,/Bleu/);assert.equal((html.match(/class="simple-roster-me"/g)||[]).length,1);
 assert.doesNotMatch(api.tournamentRoster({...x,tournament:{...x.tournament,teams_published_at:null}},'test'),/Rouge|Bleu/);
});
test('Actual completed match and official MVP/keeper: no award for interrupted or active tournament',()=>{
 const html=api.tournamentNotes(x);assert.match(html,/9,25/);assert.match(html,/Carrefour/);assert.match(html,/Goal de feu/);assert.doesNotMatch(html,/Match 2/);
 assert.equal(api.ownTitles(x).length,3);assert.match(api.tournamentAwards(x,'test'),/Meilleur gardien/);
 assert.equal(api.ownTitles({...x,tournament:{...x.tournament,status:'live'}}).length,0);
 assert.equal(api.ownTitles({...x,tournament:{...x.tournament,rotation_state:{completion_reason:'interrupted_no_winner'}}}).length,0);
});
test('Official season standings isolate seasons and identify own rank',()=>{
 api.load({seasons:[{id:'s',name:'S2',workspace_name:'Groupe',is_active:true,my_player_ids:['p'],mvp_enabled:true,rankings_enabled:true,mvp:{rated_tournaments:2,players:[{player_id:'o',name:'Alex',mvp_count:2},{player_id:'p',name:'Alex',mvp_count:1}]},players:[]}]});
 const html=api.rankingsMarkup();assert.match(html,/Ta position : <b>2 \/ 2/);assert.equal((html.match(/class="swe-tourney-rank is-me"/g)||[]).length,1);
});
test('Player preview uses real renderer for both events; entrypoint has new asset version',()=>{
 assert.match(read('registration-preview.js'),/const player=\$\('previewSurface'\)\.value==='player'/);
 assert.match(read('registration-preview-player-fixture.js'),/get_my_tournament_history_v143/);
 assert.match(read('registration-preview-player.html'),/tournament-mvp119\.js/);
 assert.match(source,/data-player-panel="distinctions"/);assert.match(source,/data-player-panel="season"/);
 assert.ok(read('assets/generated/swe-runtime-r550-part1.js').includes(source.trim()));
 assert.match(read('index.html'),/player-home\.css\?v=143b-tournament-player/);
 const sql=read('supabase/migrations/20261230171523_swe_player_tournament_history_v143.sql');
 assert.match(sql,/gp\.user_id=auth\.uid\(\)/);assert.match(sql,/private\.swe_tournament_mvp_v2/);assert.match(sql,/private\.swe_season_mvp_v1/);assert.match(sql,/revoke all on function public\.get_my_tournament_history_v143\(\) from public,anon/);
});
