const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const engine = fs.readFileSync(path.join(root, 'match-engine-v4300.js'), 'utf8');
const refresh = fs.readFileSync(path.join(root, 'match-refresh-coorg-v4458.js'), 'utf8');
const quick = fs.readFileSync(path.join(root, 'quick-match-v4460.js'), 'utf8');
const extras = fs.readFileSync(path.join(root, 'match-extras-v4306.js'), 'utf8');
const permissions = fs.readFileSync(path.join(root, 'supabase/quick-match-permissions-v4472.sql'), 'utf8');

const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const remount = 'window.SWE_MOUNT_MATCH_EXTRAS_4306?.(true)';

assert.match(engine, /finally\{[\s\S]*renderStableMatches\(false\);[\s\S]*SWE_MOUNT_MATCH_EXTRAS_4306/,
  'a mobile/remote hydration must rebuild the launch counter');
assert.ok(engine.split(remount).length >= 3,
  'both hydration and ordinary stable rendering must rebuild the launch counter');
assert.match(refresh, /renderMatches\(\);[\s\S]*SWE_MOUNT_MATCH_EXTRAS_4306\?\.\(true\)/,
  'the desktop targeted refresh must rebuild the launch counter');
for(const [part,source] of [[1,engine],[2,refresh]]){
  const filename='swe-runtime-r550-part'+part+'.js';
  const bundle=fs.readFileSync(path.join(root,'assets/generated',filename),'utf8');
  assert.ok(bundle.includes(source.trim()),filename+' must contain the current source');
  assert.ok(index.includes(filename+'?v='),filename+' must have a browser cache key');
}
assert.match(engine, /swe4300-pitch-tabs[\s\S]*role','tablist'/,
  'matches must expose one accessible tab per pitch/match');
assert.match(engine, /if\(selected\)detailHost\.appendChild\(buildCard\(selected,rows\.indexOf\(selected\)\)\)/,
  'only the selected current match must be rendered');
assert.ok(extras.includes("b.textContent='🏁 Terminer le match'"),
  'the rotation action must expose the finish-match button');
assert.match(quick, /if\(String\(m\.status\)==='finished'\)return groupAdmin\(\)/,
  'finished matches must only be editable by the group admin in the workspace UI');
assert.match(permissions, /m\.status='finished' and not \(is_super or is_operational_admin\)/,
  'the database must reject co-manager corrections on finished matches');
assert.match(permissions, /t\.status='finished' and not is_super/,
  'only the platform super admin may edit after tournament closure');
assert.match(engine, /Matchs terminés \('/,
  'completed matches must be grouped under one fixed tab');
assert.match(engine, /swe4300-finished-tab[\s\S]*outside the horizontal terrain strip/,
  'the completed-match control must stay reachable on mobile');
assert.match(engine, /previous==='finished'&&finished\.length\?'finished'/,
  'the completed-match view must remain selected after its click');
assert.match(engine, /selectedFinishedMatchByTournament/,
  'the completed-match view must remember one opened match');
assert.match(engine, /box\.appendChild\(buildCard\(selectedFinished,rows\.indexOf\(selectedFinished\)\)\)/,
  'the completed-match view must render only one selected match');
assert.ok(engine.includes("const rows=(state.matches||[]).filter(m=>!interrupted||m.status==='finished').sort((a,b)=>Number(a.match_order||0)-Number(b.match_order||0))"),
  'match numbering must stay in chronological order');
assert.ok(quick.includes("swe4460-goal swe4460-goal-'+teamTone(g.team_id)"),
  'the scorer/assist block must carry the team color');
assert.doesNotMatch(quick, /swe4460-scorer swe4460-team-/,
  'scorer buttons must keep their neutral treatment');

console.log('king launch refresh v4471: ok');
