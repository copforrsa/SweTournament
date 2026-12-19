const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const src=read('hotfix-v4230.js');
function fixture(){
 const events={},cards={},view={insertAdjacentElement(_,el){cards[el.id]=el;}};
 const makeCard=()=>({dataset:{},contains(){return false},querySelector(){return this.select??={}},remove(){}});
 const document={readyState:'complete',getElementById(id){return id==='view-tournaments'?view:cards[id]},createElement:makeCard,querySelectorAll(){return []},addEventListener(name,fn){events[name]=fn}};
 const a={id:'a',name:'Tournoi A',tournament_date:'2026-12-20',short_code:'REG1',payment_short_code:'PAY1'},b={id:'b',name:'Tournoi B',tournament_date:'2026-12-27',short_code:'REG2'};
 let current=a;
 const S={workspace:{public_token:'test-token'},tournaments:[a,b]};
 const ctx=vm.createContext({document,window:{},location:{href:'https://example.test/'},URL,S,currentTour:()=>current,isAdmin:()=>true,registrationLink:t=>'https://example.test/?s='+t.short_code});
 vm.runInContext(src,ctx);
 return {card:cards.sweTournamentLinksCard,events,activate(t){current=t;events['swe:rendered']()},a,b};
}
test('all three real links open a new tab, with safe relationship attributes',()=>{
 const {card}=fixture();
 const opens=[...card.innerHTML.matchAll(/<a class="tourLinkOpen89" href="([^"]+)" target="_blank" rel="noopener noreferrer"/g)];
 assert.deepEqual(opens.map(m=>m[1]),['https://example.test/?s=REG1','https://example.test/live.html?s=REG1','https://example.test/?pay=PAY1']);
 assert.equal((card.innerHTML.match(/data-swe-copy=/g)||[]).length,3);
 assert.equal((card.innerHTML.match(/class="player tourLinkTile89"/g)||[]).length,3);
 assert.match(card.innerHTML,/sweAdminResetPayments/);
});
test('selected tournament drives links; unavailable payment is disabled, not a broken link',()=>{
 const {card,b,a,activate}=fixture();
 card.select.onchange({target:{value:'b'}});
 assert.equal(card.dataset.tournamentId,b.id);
 assert.equal(card.dataset.pay,'');
 assert.match(card.innerHTML,/\?s=REG2/);
 assert.match(card.innerHTML,/<button type="button" class="tourLinkOpen89" disabled>/);
 assert.equal((card.innerHTML.match(/target="_blank"/g)||[]).length,2);
 activate(b);activate(a);
 assert.equal(card.dataset.tournamentId,a.id);
 assert.match(card.innerHTML,/\?pay=PAY1/);
});
test('source, generated bundle and manager navigation agree; legacy same-tab override removed',()=>{
 const bundle=read('assets/generated/swe-runtime-r550-part1.js');
 for(const file of ['hotfix-v4230.js','hotfix-v4231.js','hotfix-v4232.js'])assert.ok(bundle.includes(read(file)),file);
 assert.doesNotMatch(bundle,/function fixTournamentLinks\(|function fixOpenButtons\(/);
 assert.match(read('manager-nav.js'),/Choisir un tournoi ▾/);
 assert.match(read('styles.css'),/\.tourLinkTile89/);
 assert.match(read('index.html'),/swe-runtime-r550-part1\.js\?v=89/);
});
