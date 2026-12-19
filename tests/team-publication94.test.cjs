const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const start=src.indexOf("  const publishBtn=$('#publishTeamsOnline')"),end=src.indexOf("\n\n  if(!canFullEdit){",start);
const setup=new Function('$','t','S','isAdmin','confirm','sb','currentTour','loadTournament','renderTeams','toast',src.slice(start,end));
function scenario(admin,stamp,pending=false,kickoff=false){
 const elem=()=>({disabled:false,textContent:'',classList:{hidden:false,toggle(k,v){if(k==='hidden')this.hidden=v}}});
 const pub=elem(),withdraw=elem(),status=elem(),els={'#publishTeamsOnline':pub,'#withdrawTeamsOnline94':withdraw,'#teamPublicationState94':status};
 const t={id:'test',teams_published_at:stamp,team_review_status:pending?'pending':'approved'},S={teams:[{}],teamPlayers:[{}],matches:kickoff?[{status:'started'}]:[]},calls=[];
 setup(q=>els[q],t,S,()=>admin,()=>true,{rpc:async(n,p)=>{calls.push([n,p]);return {data:{published_at:p.p_publish?'now':null}}}},()=>t,async()=>{},()=>{},()=>{});
 return {pub,withdraw,status,t,calls};
}
test('only explicit admin action publishes and withdraws a draft',async()=>{
 let d=scenario(true,null);assert.equal(d.pub.disabled,false);assert.match(d.status.textContent,/Brouillon/);await d.pub.onclick();assert.equal(d.t.teams_published_at,'now');assert.deepEqual(d.calls[0],['admin_set_tournament_teams_publication_v94',{p_tournament_id:'test',p_publish:true}]);
 d=scenario(true,'now');assert.equal(d.pub.disabled,true);assert.equal(d.withdraw.disabled,false);await d.withdraw.onclick();assert.equal(d.t.teams_published_at,null);
 assert.equal(scenario(false,null).pub.classList.hidden,true);assert.equal(scenario(true,null,true).pub.disabled,true);assert.equal(scenario(true,'now',false,true).withdraw.disabled,true);
});
test('both registration bundles and live gate team visibility on the publication flag',()=>{
 for(const file of ['registration-presentation.js','assets/generated/swe-preapp-r550.js','assets/generated/swe-preapp-r5609.js']){
 const code=fs.readFileSync(path.join(__dirname,'../'+file),'utf8');assert.match(code,/const visibleTeams=teamsPublished\?/);assert.match(code,/const assigned=d\.tournament\.teams_published_at\?/);
 }
 assert.match(fs.readFileSync(path.join(__dirname,'../live.js'),'utf8'),/const teams=\(data\.is_test\|\|tour\.teams_published_at\?/);
});
