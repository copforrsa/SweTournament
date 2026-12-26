const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const start = app.indexOf('  let refreshTeamRoster;');
const end = app.indexOf('  const TEAM_COLOR_META', start);
const consent = fs.readFileSync(path.join(root, 'team-captain-consent-v4438.js'), 'utf8');

test('confirmed teammates remain visible and new registrations join an open draft', async t => {
  assert.ok(start >= 0 && end > start);
  const dom = new JSDOM(`
    <div id="publicEntryChoiceCard"><button id="chooseSoloMode"></button></div>
    <div id="publicRegistrationCard" class="hidden"><select id="publicPlayerSelect"><option></option><option value="captain">Alex</option></select></div>
    <div id="publicTeamBuilderCard"><div id="publicTeamBuilder"></div></div>`, {
    url: 'https://example.test/?public=demo&tournament=noel', runScripts: 'outside-only'
  });
  t.after(() => dom.window.close());
  const w = dom.window;
  const $ = s => w.document.querySelector(s);
  const player = (id, name, member = true) => ({id, name, active:true, is_group_member:member});
  const register = (id, extra = {}) => ({player_id:id, tournament_id:'noel', present:true, registration_status:'confirmed', ...extra});
  const calls = [];
  const rpc = async name => {calls.push(name); return {data:'captain'};};
  Object.assign(w, {
    $, players:[player('captain','Alex'),player('flo','Flo'),player('free','Éric'),player('other','Jean'),player('invited','Luc'),player('waiting','Max',false)],
    regTour:{id:'noel',status:'draft',registration_open:true}, matches:[], tournamentDeadlineMs:()=>null, toast:()=>{}, registrations:['captain','flo','free','other','invited'].map(id=>register(id)).concat(register('waiting',{registration_status:'waitlist',present:false})),
    teams:[{id:'team',name:'Crédit Agricole',is_preformed:true,tournament_id:'noel',created_by_player_id:'captain',color:'#2563eb'},
      {id:'another',name:'Rouges',tournament_id:'noel'}],
    teamPlayers:[{player_id:'captain',team_id:'team'},{player_id:'flo',team_id:'team'},{player_id:'other',team_id:'another'}],
    teamInvitations:[{tournament_id:'noel',player_id:'invited',team_id:'team',status:'pending'}],
    token:'demo',sb:{rpc},supabase:{createClient:()=>({rpc})},esc:String,publicRegistrationPaidBadge:()=>'',addGuestLevelField:()=>{},requestAnimationFrame:()=>{}
  });
  w.bootState = {refresh:async()=>w.redraw()};
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.confirm=()=>true;
  w.setPublicEntryMode=()=>assert.fail('The team editor must never redirect into the solo registration');
  w.eval(consent);
  w.eval(app.slice(app.indexOf('async function registerWithCooler('),app.indexOf('function withdrawalCoolerControl(')));
  w.eval(app.slice(start,end)+'\nwindow.redraw=()=>refreshTeamRoster();');
  $('#publicTeamCode').value='000000';
  await $('#publicValidateTeamCode').onclick();
  const mate = id => $('[data-team-mate="'+id+'"]');
  const text = id => mate(id).closest('label').textContent;
  for(const p of w.players)assert.ok(mate(p.id),p.name);
  assert.equal(mate('flo').disabled,true);
  assert.match(text('flo'),/Crédit Agricole/);
  assert.match(text('other'),/Rouges/);
  assert.match(text('invited'),/Proposition en attente/);
  assert.match(text('waiting'),/Liste d’attente/);
  assert.equal(mate('captain').disabled,true);
  assert.equal(mate('free').disabled,false);
  mate('free').click();
  $('[data-team-consent="free"]').click();
  $('#publicTeamMateSearch').value='Flo';
  $('#publicTeamMateSearch').dispatchEvent(new w.Event('input'));
  $('[data-team-guest]').value='Mon invité';
  w.players.push(player('new','Nouvel invité',false));
  w.registrations.push(register('new',{is_substitute:true}));
  await $('#publicTeamRefreshMates').onclick({currentTarget:$('#publicTeamRefreshMates')});
  assert.equal($('#publicTeamMateSearch').value,'Flo');
  assert.equal(mate('new').closest('label').hidden,true);
  assert.equal(mate('free').checked,true);
  assert.equal($('[data-team-consent="free"]').checked,true);
  assert.equal($('[data-team-guest]').value,'Mon invité');
  $('#publicTeamMateSearch').value='';
  $('#publicTeamMateSearch').dispatchEvent(new w.Event('input'));
  assert.equal(mate('new').disabled,false);
  assert.match(text('new'),/remplaçant/);
  w.teamPlayers.push({player_id:'free',team_id:'another'});
  w.redraw();
  assert.equal(mate('free').checked,false);
  assert.equal(mate('free').disabled,true);
  assert.equal($('[data-team-consent="free"]'),null);
  assert.deepEqual(calls,['public_validate_team_code']);

  await t.test('a failed save keeps the draft open and a successful retry retains the verified team editor', async () => {
    $('[data-team-guest]').value='';
    mate('new').click();
    w.entryChoiceCard=$('#publicEntryChoiceCard');
    w.tournamentDeadlineMs=()=>null;
    w.toast=()=>{};
    let savedPlayer;
    $('#publicPlayerSelect').addEventListener('change', e=>{savedPlayer=e.target.value;});
    w.setPublicEntryMode=()=>assert.fail('No redirect to solo after team save');
    let finishSave;
    const payloads=[];
    w.sb.rpc=(endpoint,payload)=>{
      assert.equal(endpoint,'register_team_with_guest_levels');
      payloads.push(payload);
      return new Promise(resolve=>{finishSave=resolve;});
    };
    const submit=$('#publicCreateTeam');
    const attempt=submit.onclick();
    finishSave({error:{message:'Réessaie'}});
    await attempt;
    assert.equal(savedPlayer,undefined);
    assert.equal($('#publicTeamFormAfterCode').classList.contains('hidden'),false);
    assert.equal(mate('new').checked,true);
    assert.equal(submit.disabled,false);
    const retry=submit.onclick();
    await submit.onclick();
    assert.equal(payloads.length,2);
    assert.equal(payloads[1].p_player_id,'captain');
    w.teamPlayers.push({player_id:'new',team_id:'team'});
    finishSave({error:null});
    await retry;
    assert.equal($('#publicTeamFormAfterCode').classList.contains('hidden'),false);
    assert.equal($('#publicRegistrationCard').classList.contains('hidden'),true);
    assert.equal(savedPlayer,undefined);
    assert.equal($('#publicTeamCode').value,'000000');
    assert.match($('#publicTeamCurrentRoster').textContent,/Nouvel invité/);
    assert.equal(mate('new').checked,false);
  });

  await t.test('a full preformed team stays open, and removing a teammate frees only that team slot', async () => {
    w.players.push(player('extra','Nouvelle recrue'));
    w.registrations.push(register('extra'));
    w.teamPlayers.push({player_id:'extra',team_id:'team'});
    // Make the fixture a complete team: four direct players plus one pending.
    w.sb.rpc=async(endpoint,payload)=>{
      if(endpoint==='public_validate_team_code')return {data:'captain'};
      assert.equal(endpoint,'public_remove_preformed_teammate_v112');
      assert.equal(payload.p_code,'000000');
      assert.equal(payload.p_team_id,'team');
      assert.equal(payload.p_player_id,'flo');
      w.teamPlayers=w.teamPlayers.filter(tp=>!(tp.team_id==='team'&&tp.player_id==='flo'));
      return {data:{removed:true}};
    };
    await $('#publicValidateTeamCode').onclick();
    assert.equal($('#publicTeamFormAfterCode').classList.contains('hidden'),false);
    assert.equal($('#publicTeamAdditions').hidden,true);
    assert.match($('#publicTeamCurrentRoster').textContent,/5\/5/);
    assert.equal($('[data-remove-teammate="captain"]'),null);
    const remove=$('[data-remove-teammate="flo"]');
    await $('#publicTeamCurrentRoster').onclick({target:remove});
    assert.equal($('#publicTeamCode').value,'000000');
    assert.equal($('#publicTeamAdditions').hidden,false);
    assert.match($('#publicTeamCurrentRoster').textContent,/4\/5/);
    assert.equal(w.registrations.find(r=>r.player_id==='flo').present,true);
  });
});
