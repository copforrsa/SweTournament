const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
test('real player view and preview use the same validated composition section and script',()=>{
 const html=read('swe-public.html'),preview=read('registration-preview-simple.html'),js=read('swe-public.js');
 for(const id of ['teamComposition','teamCompositionTitle','teamCompositionBadge','teamCompositionLists']){assert.ok(html.includes('id="'+id+'"'));assert.ok(preview.includes('id="'+id+'"'))}
 assert.match(js,/teams\?\.published_at/);assert.match(js,/li\.textContent=/);
 assert.match(js,/renderPublishedTeams\(data\)/);assert.match(js,/setInterval\(refreshPublishedTeams,30000\)/);
 assert.match(read('player-home.js'),/x\.published_teams\?'Voir les équipes/);
});
test('organizer explicit publication with exact draw revision and bundled source',()=>{
 const src=read('simple-swe-page-v4350.js');
 assert.match(src,/data-simple-publish/);assert.match(src,/publish_community_swe_teams_v1/);
 assert.match(src,/p_generated_at:String\(match\.generated_teams\.generated_at\)/);
 assert.ok(read('assets/generated/swe-runtime-r550-part3.js').includes(src.trim()));
});
test('database restricts published roster to participants or verified guests and denies draft access',()=>{
 const sql=read('supabase/migrations/20261229005022_simple_swe_publish_teams141.sql');
 assert.match(sql,/s\.generated_teams->>'published_at' is not null/);
 assert.match(sql,/p\.status='confirmed' and g\.user_id=auth\.uid\(\)/);
 assert.match(sql,/r\.cancel_hash=sha256/);
 assert.match(sql,/creator_user_id=auth\.uid\(\) for update/);
 assert.match(sql,/is distinct from p_generated_at/);
 assert.match(sql,/revoke all on function private\.published_simple_swe_teams_v1\(uuid,uuid\) from public,anon,authenticated/);
});
