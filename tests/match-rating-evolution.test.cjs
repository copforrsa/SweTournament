const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'..');
function render(oldScores,newScores,adjust=()=>{}){
 const dom=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://app.swetournament.fr/'}),w=dom.window;
 const form=w.document.createElement('div');form.id='publicRegistration';form.innerHTML='<select id="publicPlayerSelect"><option value="p">Joueur</option></select>';w.document.getElementById('publicRegistrationCard').append(form);
 w.eval(fs.readFileSync(path.join(root,'registration-presentation.js'),'utf8'));
 const tours=[{id:'old',format:'fast_conquest',status:'finished',season_id:'s',tournament_date:'2026-10-01'},{id:'new',format:'fast_conquest',status:'finished',season_id:'s',tournament_date:'2026-10-07'}];
 const matches=[...newScores.map((r,i)=>({id:'new'+i,tournament_id:'new',rating:r})),...oldScores.map((r,i)=>({id:'old'+i,tournament_id:'old',rating:r}))].map(m=>({...m,status:'finished',home_team_id:'home',away_team_id:'away'}));
 const data={tournament:{id:'current',format:'fast_conquest',status:'draft',registration_open:true,season_id:'s'},tournaments:tours,seasons:[{id:'s',is_active:true}],matches,teams:[],registrations:[],teamPlayers:[],players:[{id:'p',name:'Joueur'}],pitches:[],goals:[],matchAssignments:matches.map(m=>({match_id:m.id,player_id:'p',team_id:'home'}))};
 adjust(data);
 w.SWERegistrationPresentation.mount({data:()=>data,appUrl:'https://app.swetournament.fr/',token:'x',setEntryMode:()=>{},rateMatch:m=>({rating:m.rating})});
 const card=w.document.querySelector('.sp-match-rating'),text=card.textContent,badge=card.querySelector('.sp-rating-change');const result={text,bands:[...card.querySelectorAll('.sp-recent-notes li b')].map(el=>el.dataset.grade),recent:[...card.querySelectorAll('.sp-recent-notes li b')].map(el=>el.textContent),badge:badge?.textContent,classes:badge?.className};w.close();return result;
}
test('latest tournament updates weighted seasonal mean independently of match order',()=>{const r=render([4,4],[10]);assert.match(r.text,/6,0/);assert.match(r.badge,/↑ \+2,00/);assert.match(r.classes,/up/)});
test('lower latest scores show red decrease',()=>{const r=render([8],[4]);assert.match(r.badge,/↓ −?\-?2,00/);assert.match(r.classes,/down/)});
test('unchanged scores show stable indicator',()=>{const r=render([6],[6]);assert.match(r.badge,/→ 0,00/);assert.match(r.classes,/stable/)});
test('first rated tournament never invents a previous average',()=>{const r=render([],[7]);assert.match(r.text,/7,0/);assert.equal(r.badge,undefined)});

function nextSeason(d){
 d.seasons[0].ends_on='2026-11-29';
 d.seasons.push({id:'s2',starts_on:'2026-12-06'});
 d.tournament.season_id='s2';
 d.tournaments.push(d.tournament);
}
test('new season opens on the last season including its last tournament',()=>{
 const r=render([4,4],[8,10,5,6,6],nextSeason);
 assert.match(r.text,/6,14/);assert.match(r.text,/7 matchs notés · Saison précédente/);
 assert.match(r.text,/Dernier tournoi · 7 \/ 10 sur 5 matchs/);
});
test('the first real current-season grade replaces the past season',()=>{
 const r=render([10],[10],d=>{
  nextSeason(d);d.matches.push({id:'s2played',tournament_id:'current',status:'finished',home_team_id:'home',away_team_id:'away',rating:6});
  d.matchAssignments.push({match_id:'s2played',team_id:'home',player_id:'p'});
 });
 assert.match(r.text,/6,0/);assert.match(r.text,/1 match noté · Saison en cours/);assert.equal(r.badge,undefined);
});
test('untouched fixtures and bench players are excluded while substitutions count',()=>{
 const r=render([4],[10,9],d=>{
  d.matches[0].status='scheduled';d.teamPlayers.push({team_id:'home',player_id:'p'});
  d.matchAssignments.forEach(a=>a.player_id='another');
  d.matches[2].substitutions=[{in_id:'p',team_id:'home'}];
 });
 assert.match(r.text,/4,0/);assert.match(r.text,/1 match noté/);
});

test('registration and tournament sheets share one scorer even after payment widgets load',()=>{
 const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
 const score=new Function(app.slice(app.indexOf('function ratingForMatchPlayer('),app.indexOf('function topPlayersFromData('))+';return ratingForMatchPlayer')();
 const match={id:'fixture',home_team_id:'blue',away_team_id:'red',home_score:1,away_score:2};
 assert.equal(score(match,'p','blue',[]).rating,4);
 assert.equal(score(match,'p','blue',[{match_id:'fixture',scorer_player_id:'p',is_own_goal:true}]).rating,3);
 for(const f of ['hotfix-v4273-payment-ratings-ui.js','hotfix-v4274-payment-rating-admin.js']){
  assert.doesNotMatch(fs.readFileSync(path.join(root,f),'utf8'),/ratingForMatchPlayer\s*=\s*function/);
 }
 assert.doesNotMatch(fs.readFileSync(path.join(root,'assets/generated/swe-runtime-r550-part2.js'),'utf8'),/queue\('\/match-rating-rules-v4323/);
 assert.match(app,/rateMatch:\(\.\.\.args\)=>ratingForMatchPlayer\(\.\.\.args\)/);
});

test('five latest personal grades use tournament dates and match order across seasons',()=>{
 const r=render([1,2,3],[4,5,6],d=>{
  for(const m of d.matches)m.match_order=Number(m.id.at(-1))+1;
  nextSeason(d);
  d.matches.unshift({id:'today',tournament_id:'current',match_order:1,status:'finished',home_team_id:'home',away_team_id:'away',rating:8});
  d.matchAssignments.push({match_id:'today',player_id:'p',team_id:'home'});
 });
 assert.deepEqual(r.recent,['8','6','5','4','3']);
 assert.match(r.text,/Moyenne de 1 match noté/);
 assert.deepEqual(render([],[7]).recent,['7']);
 assert.deepEqual(render([],[]).recent,[]);
});

test('recent marks use five as the exact threshold, including half-points',()=>{
 const r=render([],[4.5,5,5.5]);
 assert.deepEqual(Object.fromEntries(r.recent.map((v,i)=>[v,r.bands[i]])),{'4,5':'below','5':'equal','5,5':'above'});
});
