const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const app = read('app.js');
const guestLabel = app.slice(app.indexOf('function guestTeamTournamentLabel('), app.indexOf('function renderTeams(){'));

test('guest comments use the actual player, past tournaments and fixed Academy grade', async t => {
  const dom = new JSDOM('<section id="teamList"><div class="swe-team-card"></div></section>', {runScripts:'outside-only'});
  t.after(() => dom.window.close());
  const w = dom.window;
  const guests = [{id:'other',name:'Alex Casan'}, {id:'guest',name:'Alex'}].map(p => ({...p,is_group_member:false}));
  const card = w.document.querySelector('.swe-team-card');
  for(const player of guests){
    card.insertAdjacentHTML('beforeend', '<div data-team-player-id="'+player.id+'"><span data-team-player-label>'+player.name+'</span></div>');
  }
  const tour = {status:'draft'};
  Object.assign(w, {
    S:{workspace:{id:'space',role:'coorganizer'},session:{user:{id:'user'}},players:guests,teams:[{id:'team'}],teamPlayers:[],playerParticipations:{guest:1}},
    currentTour:()=>tour,p:id=>guests.find(player=>player.id===id),canonicalPlayerId:String,
    playerSkillReviewSummary:()=>({avg:null}),requestAnimationFrame:()=>{}
  });
  let reply;
  w.sb={rpc:()=>new Promise(resolve=>{reply=resolve;})};
  w.eval(guestLabel);
  w.eval(read('hotfix-v4232.js'));
  w.eval(read('player-rating-progress-v4462.js'));
  const render=()=>w.document.dispatchEvent(new w.Event('swe:team-rosters-rendered'));
  const comment=id=>card.querySelector('[data-team-player-id="'+id+'"] .chien-player-comment').textContent;
  render();
  assert.match(comment('other'),/1er tournoi · À découvrir/);
  assert.match(comment('guest'),/2e tournoi/);
  reply({data:{players:[{player_id:'guest',rating:{academy_rating:4,avg_rating:2}}]}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(comment('guest'),/2e tournoi · Très bon niveau/);
  assert.doesNotMatch(comment('other'),/Très bon niveau/);
  tour.status='finished';
  render();
  assert.match(comment('guest'),/1 tournoi joué · Très bon niveau/);
  assert.equal(card.querySelectorAll('.chien-player-comment').length,2);
  w.S.playerParticipations=null;
  w.S.workspace.id='elsewhere';
  render();
  assert.doesNotMatch(comment('guest'),/1er tournoi|Très bon niveau/);
});
