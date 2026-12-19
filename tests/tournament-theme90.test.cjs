const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const css=read('tournament-manager90.css'),html=read('index.html');
test('manager theme loaded after legacy styles and scoped to the tournament page',()=>{
 assert.match(html,/tournament-manager90\.css\?v=90/);
 assert.ok(html.indexOf('tournament-manager90.css')>html.indexOf('manager-dashboard.css'));
 for(const selector of ['#tours64','#seasonAdminCard','#tournamentAdminCard','.tournament-current-card','.tournament-action-section','.tournament-archives-section','#seasonScorerSummary','#sweLateAddPlayer','#sweRatingReportsCard']){
   assert.ok(css.includes(selector),selector);
 }
 assert.doesNotMatch(css,/\#view-(?:home|league|teams|matches|myplayer|ranking|cooler)/);
 assert.match(css,/data-swe-theme="dark"/);
 assert.match(css,/max-width:650px/);
 assert.match(css,/--card-format-bg/);
 assert.match(css,/\.danger/);
 assert.doesNotMatch(css,/display\s*:\s*(?:block|flex|grid)\s*!important/);
});
test('previous link-card assets, handlers and cache version are retained',()=>{
 assert.match(html,/styles\.css\?v=89/);
 assert.match(html,/manager-nav\.js\?v=89/);
 assert.match(html,/swe-runtime-r550-part1\.js\?v=89/);
 assert.match(read('sw.js'),/tournament-theme90/);
});
