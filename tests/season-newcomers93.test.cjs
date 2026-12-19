const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const raw=read('season-hotfix-v4244.js');
const ctx=vm.createContext({window:{}});vm.runInContext(raw.replace('window.sweRenderSeasonNewcomers=function','window.buildSeasonNewcomers93=buildSeasonNewcomers93;window.sweRenderSeasonNewcomers=function'),ctx);
const build=ctx.window.buildSeasonNewcomers93;
const fixture=()=>{
 const players=['rookie','third','fourth','return','outside','guest','joined','no-show','future','many'].map(id=>({id,name:id,is_group_member:id!=='guest',was_guest:id==='joined' || id==='return'}));
 const tournaments=['old','outside','one','two','three','four','next'].map((id,i)=>({id,season_id:id==='old'?'s1':id==='outside'?null:'s2',format:'classic',status:id==='next'?'draft':'finished',tournament_date:'2026-12-'+String(i+1).padStart(2,'0')}));
 const data={players,tournaments,matches:[],goals:[],match_player_assignments:[],tournament_players:[]};
 function match(id,tour,player,n=1){for(let i=0;i<n;i++){const m={id:id+i,tournament_id:tour,status:'finished',home_team_id:'home',away_team_id:'away',home_score:1,away_score:0};data.matches.push(m);data.match_player_assignments.push({match_id:m.id,player_id:player,team_id:'home'});}}
 function presence(player,tour,extras={}){data.tournament_players.push({player_id:player,tournament_id:tour,present:true,registration_status:'confirmed',...extras})}
 match('r','one','rookie');presence('rookie','one');presence('rookie','next');presence('rookie','old',{registration_status:'cancelled'});
 match('t','one','third');match('t2','two','third');match('t3','three','third');presence('third','one');presence('third','one');
 match('f','one','fourth');match('f2','two','fourth');match('f3','three','fourth');match('f4','four','fourth');
 match('ret','two','return');presence('return','old');
 match('out','one','outside');presence('outside','outside');
 match('g','one','guest');match('j','one','joined');
 presence('no-show','one',{present:false});presence('future','next');
 match('many','one','many',15);
 data.match_player_assignments.push({...data.match_player_assignments[0]});
 data.matches.push({id:'future-match',tournament_id:'next',status:'scheduled',home_team_id:'home',away_team_id:'away',home_score:0,away_score:0});data.match_player_assignments.push({match_id:'future-match',player_id:'third',team_id:'home'});
 return data;
};
test('lifetime participation, actual matches, no returns or fourth tournament, includes guest/new member',()=>{
 const rows=build(fixture(),'s2');const byId=new Map([...rows].map(r=>[r.id,r]));
 assert.deepEqual([...byId.keys()].sort(),['guest','joined','many','rookie','third']);
 assert.equal(byId.get('third').participations,3);assert.equal(byId.get('rookie').participations,1);assert.equal(byId.get('rookie').matches,1);
 assert.equal(byId.get('many').matches,15);assert.equal(byId.get('many').participations,1);
 assert.equal(byId.get('guest').guest,true);assert.equal(byId.get('joined').wasGuest,true);
});
test('a fourth actual participation removes the player, even before the tournament finishes',()=>{
 const data=fixture(),m={id:'started',tournament_id:'next',status:'started',home_team_id:'home',away_team_id:'away',home_score:0,away_score:0};
 data.matches.push(m);data.match_player_assignments.push({match_id:m.id,player_id:'third',team_id:'home'});
 assert.equal(build(data,'s2').some(x=>x.id==='third'),false);
});
test('goals prove historical play even without assigned roster',()=>{
 const data=fixture();data.matches.push({id:'manual-old',tournament_id:'old',status:'finished',home_team_id:'home',away_team_id:'away'});data.goals.push({match_id:'manual-old',scorer_player_id:'rookie'});
 assert.equal(build(data,'s2').some(x=>x.id==='rookie'),false);
});
test('fails closed if history is incomplete and removes obsolete guest fallback',()=>{
 const data=fixture();delete data.tournament_players;assert.throws(()=>build(data,'s2'),/Historique/);
 assert.doesNotMatch(read('season.js'),/averages\.filter\(x=>x\.guest\)/);
 assert.match(read('season.html'),/season-hotfix-v4244\.js\?v=newcomers93/);
 assert.match(read('season.html'),/season\.js\?v=newcomers93/);
});
