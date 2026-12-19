const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const source=fs.readFileSync(path.join(__dirname,'../team-composition-visual-v4456.js'),'utf8');
const flush=async()=>{for(let i=0;i<15;i++)await Promise.resolve()};
test('admin separately uploads and explicitly selects the public registration visual',async()=>{
 const dom=new JSDOM('<div id="teamsAdminCard"><div id="teamList"></div></div><div id="publicView"><div id="publicEntryChoiceCard"></div><section id="registrationTeams"><div id="registrationTeamGrid"></div></section></div>',{runScripts:'outside-only'}),w=dom.window;
 w.setTimeout=fn=>{fn();return 1};w.clearTimeout=()=>{};w.isAdmin=()=>true;
 const tournament={id:'t',workspace_id:'w',composition_display_mode:'site',composition_image_url:'https://example.test/custom.png'};
 w.S={activeTour:'t',teamCompetitionId:'t',tournaments:[tournament],teams:[],teamPlayers:[],players:[]};
 const calls=[];w.sb={rpc:async(name,args)=>{calls.push({name,args});if(args.p_mode!=='upload')tournament.composition_display_mode=args.p_mode;if(args.p_image_url)tournament.composition_image_url=args.p_image_url;return {data:{mode:tournament.composition_display_mode,image_url:tournament.composition_image_url}}}};
 w.eval(source);w.document.dispatchEvent(new w.Event('DOMContentLoaded'));await flush();
 assert.match(w.document.getElementById('sweCompositionVisualAdmin').textContent,/Visuel sélectionné : Visuel du site/);
 assert.equal(w.document.querySelector('[data-image]').disabled,false);
 w.document.querySelector('[data-image]').click();await flush();
 assert.equal(calls.at(-1).args.p_mode,'image');assert.equal(calls.at(-1).args.p_image_url,null);
 assert.match(w.document.getElementById('sweCompositionVisualAdmin').textContent,/Visuel sélectionné : Mon image JPG\/PNG/);
 assert.equal(w.document.querySelector('[data-image]').getAttribute('aria-pressed'),'true');
 w.__swePublicCompositionContext={tournament};
 w.document.dispatchEvent(new w.Event('swe:rendered'));await flush();
 assert.equal(w.document.querySelector('#swePublicCompositionVisual img'),null,'unpublished images stay private');
 w.__swePublicCompositionContext={tournament};
 tournament.teams_published_at='2026-12-19T20:00:00Z';
 w.document.dispatchEvent(new w.Event('swe:rendered'));await flush();
 assert.equal(w.document.querySelector('#swePublicCompositionVisual img').src,'https://example.test/custom.png');
 w.document.querySelector('[data-site]').click();await flush();
 assert.equal(calls.at(-1).args.p_mode,'site');assert.match(w.document.getElementById('sweCompositionVisualAdmin').textContent,/Visuel sélectionné : Visuel du site/);
});

test('publish button uses the selected poster only after explicit admin confirmation',async()=>{
 const dom=new JSDOM('<div id="teamsAdminCard"><div id="teamList"></div></div><section id="registrationTeams"><div id="registrationTeamGrid"></div></section>',{runScripts:'outside-only'}),w=dom.window;
 w.setTimeout=fn=>{fn();return 1};w.clearTimeout=()=>{};w.isAdmin=()=>true;w.confirm=()=>true;
 const tournament={id:'t',workspace_id:'w',composition_display_mode:'image',composition_image_url:'https://example.test/updated.png',teams_published_at:null};
 w.S={activeTour:'t',teamCompetitionId:'t',tournaments:[tournament],teams:[{id:'one',tournament_id:'t'}],teamPlayers:[{team_id:'one',player_id:'p'}],players:[]};
 const calls=[];w.sb={rpc:async(name,args)=>{calls.push({name,args});return {data:{published_at:'2026-12-19T20:00:00Z'}}}};
 w.eval(source);w.document.dispatchEvent(new w.Event('DOMContentLoaded'));await flush();
 const btn=w.document.querySelector('[data-publish-selected]');
 assert.equal(btn.disabled,false);assert.match(btn.textContent,/Publier les équipes avec cette affiche/);
 assert.equal(tournament.teams_published_at,null);assert.equal(calls.length,0);
 btn.click();await flush();
 assert.deepEqual(JSON.parse(JSON.stringify(calls[0])),{name:'admin_set_tournament_teams_publication_v94',args:{p_tournament_id:'t',p_publish:true}});
 assert.equal(tournament.teams_published_at,'2026-12-19T20:00:00Z');assert.equal(w.document.querySelector('[data-publish-selected]').disabled,true);
 assert.match(w.document.querySelector('[data-feedback]').textContent,/Équipes publiées/);
 dom.window.close();
});

test('upload in a draft selects its image without publishing teams',async()=>{
 const dom=new JSDOM('<div id="teamsAdminCard"><div id="teamList"></div></div>',{runScripts:'outside-only'}),w=dom.window;
 w.setTimeout=fn=>{fn();return 1};w.clearTimeout=()=>{};w.isAdmin=()=>true;
 Object.defineProperty(w.crypto,'randomUUID',{value:()=> 'fake-image-id',configurable:true});
 const tournament={id:'t',workspace_id:'w',composition_display_mode:'site',composition_image_url:null,teams_published_at:null};
 w.S={activeTour:'t',teamCompetitionId:'t',tournaments:[tournament],teams:[{id:'one',tournament_id:'t'}],teamPlayers:[{team_id:'one',player_id:'p'}],players:[]};
 const calls=[];w.sb={storage:{from:()=>({upload:async()=>({data:{},error:null}),getPublicUrl:()=>({data:{publicUrl:'https://example.test/affiche.png'}})})},rpc:async(name,args)=>{calls.push({name,args});return {data:{mode:args.p_mode,image_url:args.p_image_url}}}};
 w.eval(source);w.document.dispatchEvent(new w.Event('DOMContentLoaded'));await flush();
 const file=w.document.querySelector('[data-file]');Object.defineProperty(file,'files',{value:[new w.File(['png'],'affiche.png',{type:'image/png'})]});file.dispatchEvent(new w.Event('change'));await flush();
 assert.equal(calls.length,1);assert.equal(calls[0].name,'admin_set_tournament_composition_visual_v1');assert.equal(calls[0].args.p_mode,'image');
 assert.equal(tournament.teams_published_at,null);assert.equal(tournament.composition_display_mode,'image');assert.match(w.document.querySelector('[data-publish-selected]').textContent,/Publier les équipes avec cette affiche/);
 dom.window.close();
});
