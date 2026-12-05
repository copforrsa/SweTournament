const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {JSDOM} = require('jsdom');

test('review names the surviving record and submits the duplicate as the source', async () => {
  const dom = new JSDOM('<main></main>', {runScripts:'outside-only'});
  try {
    const {window} = dom;
    const host = window.document.querySelector('main');
    const players = [
      {name:'Anis', id:'original', group_player_code:'GRP-1', workspace_id:'A'},
      {name:'Anis', id:'copy', group_player_code:'GRP-2', workspace_id:'A'},
      {name:'Anis', id:'other', group_player_code:'GRP-3', workspace_id:'B'}
    ];
    const calls = [];
    const removed = [];
    window.eval(readFileSync(join(__dirname, '..', 'player-merge.js'), 'utf8'));
    window.mountPlayerMerge(host, () => players, async (source, target) => {
      calls.push([source, target]);
      return {matches:10, goals:1, assists:0, wrapped:1};
    }, id => removed.push(id));
    const details = host.querySelector('details');
    details.open = true;
    await details.ontoggle();
    const keep = host.querySelector('.pm-keep select');
    const remove = host.querySelector('.pm-remove select');
    const submit = host.querySelector('[data-submit]');
    assert.ok(remove.disabled && submit.disabled);
    keep.value = 'original';
    keep.onchange();
    assert.deepEqual(Array.from(remove.options, o => o.value), ['', 'copy']);
    remove.value = 'copy';
    remove.onchange();
    submit.click();
    assert.match(host.querySelector('.pm-keep .pm-identity').textContent, /GRP-1/);
    assert.match(host.querySelector('.pm-remove .pm-identity').textContent, /GRP-2/);
    host.querySelector('[data-edit]').click();
    assert.deepEqual(calls, []);
    assert.equal(keep.value, 'original');
    assert.equal(remove.value, 'copy');
    submit.click();
    await submit.onclick({detail:1});
    assert.deepEqual(calls, [['copy', 'original']]);
    assert.deepEqual(removed, ['copy']);
    assert.match(host.querySelector('[role="status"]').textContent, /1 bilan Wrapped transféré/);
    assert.deepEqual(Array.from(keep.options, o=>o.value), ['', 'original', 'other']);
  } finally { dom.window.close(); }
});
