const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const app=read('app.js'),nav=read('navigation-ranking-r9.js'),html=read('index.html');
const helper=app.slice(app.indexOf('function selectedRankingSeason91()'),app.indexOf('function canEditCurrentMatches()'));
const dataset=app.slice(app.indexOf('async function rankingDataset()'),app.indexOf('function competitionRanks('));
const row=app.slice(app.indexOf('function rankingPlayerRow91('),app.indexOf('let rankingRequest91='));
function ctx(){
  const S={workspace:{id:'w1',public_token:'pub'},seasons:[{id:'s1',name:'Saison 1'},{id:'s2',name:'Saison 2',is_active:true}],tournaments:[{id:'t1',season_id:'s1',status:'finished',short_code:'past'},{id:'t2',season_id:'s2',status:'finished',short_code:'now'},{id:'live',season_id:'s2',status:'in_progress'},{id:'other',season_id:'s2',status:'draft'},{id:'league',season_id:'s1',format:'league',status:'finished'},{id:'outside',status:'finished'}],rankMode:'season',activeTour:'live',matches:[{id:'ml',tournament_id:'live'}],goals:[{match_id:'ml'}]};
  const queries=[];
  const sb={from:table=>({select:()=>({in:async(key,ids)=>{queries.push([table,key,[...ids]]);return {data:ids.map(id=>table==='matches'?{id:'m'+id,tournament_id:id}: {match_id:id})}}})})};
  const c=vm.createContext({S,sb,APP_URL:'https://app.example/',URLSearchParams,currentTour:()=>S.tournaments.find(x=>x.id===S.activeTour),excludeUnplayedFixtures:x=>x,esc:x=>String(x).replace(/</g,'&lt;'),guestLabel:()=> 'Invité',p:()=>({})});
  vm.runInContext(helper+'\n'+dataset+'\n'+row,c);return {c,S,queries};
}
test('default active season, historical season and matching public link',async()=>{
  const {c,S,queries}=ctx();assert.equal(c.selectedRankingSeason91().id,'s2');
  await c.rankingDataset();assert.deepEqual(queries[0],['matches','tournament_id',['t2','live']]);
  S.rankingSeasonId='s1';const r=await c.rankingDataset();assert.deepEqual([...r.tournaments].map(t=>t.id),['t1']);
  assert.match(c.seasonPublicRankingLink(),/saison\/\?s=PAST$/);
  S.workspace.id='w2';assert.equal(c.selectedRankingSeason91().id,'s2');
  S.rankingSeasonId='missing';assert.equal(c.selectedRankingSeason91().id,'s2');
  S.seasons=[];assert.equal(c.seasonPublicRankingLink(),'');assert.equal((await c.rankingDataset()).matches.length,0);
});
test('tournament mode still uses current competition independent of season',async()=>{
  const {c,S}=ctx();c.selectedRankingSeason91();S.rankingSeasonId='s1';S.rankMode='day';
  const r=await c.rankingDataset();assert.equal(r.tournaments[0].id,'live');assert.equal(r.goals.length,1);
});
test('both rows show participation and preserve guest, name escaping and daily delta',()=>{
  const {c}=ctx();const x={rank:2,id:'p',name:'<Player>',g:5,a:1,todayG:2,todayA:1,is_group_member:false,tournamentIds:new Set(['1','2']),matchIds:new Set(['a','b','c'])};
  for(const key of ['g','a']){const row=c.rankingPlayerRow91(x,key);assert.match(row,/2 tournois • 3 matchs/);assert.match(row,/guest-badge/);assert.match(row,/&lt;Player>/);assert.match(row,/aujourd’hui/);}
  assert.match(c.rankingPlayerRow91(x,'g'),/5 buts/);assert.match(c.rankingPlayerRow91(x,'a'),/1 passe/);
});
test('selector and identical 10-row limits, filtered rerender and versioned loader',()=>{
  assert.match(html,/id="rankingSeason91"/);assert.match(html,/ranking-manager91\.css\?v=91/);
  assert.match(nav,/rankLimit91=10/);assert.match(nav,/index>=rankLimit91/);assert.match(nav,/rankingSeasonId/);
  assert.match(app,/window\.SWEApplyRankLimits\?\.\(\)/);
  assert.match(read('assets/generated/swe-runtime-r550-part2.js'),/navigation-ranking-r9\.js\?v=131-king-points/);
  assert.match(read('sw.js'),/ranking-season91/);
});
