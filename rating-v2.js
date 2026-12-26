/* SWÉ — barème V2, clean sheet et gardien facultatif. */
(function(root){
'use strict';
const key=v=>String(v??'');
const v2=m=>Number(m?.rating_version)===2;
const esc=v=>key(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const zero=v=>v!=null&&v!==''&&Number(v)===0;
const cleanSides=m=>[['home',m.home_team_id,m.away_score],['away',m.away_team_id,m.home_score]].filter(([,tid,conceded])=>tid&&zero(conceded));
function grade({match,teamId,playerId,goals=0,assists=0,ownGoals=0}){
 const home=key(teamId)===key(match.home_team_id),away=key(teamId)===key(match.away_team_id);
 const own=Number((home?match.home_score:match.away_score)||0),opp=Number((home?match.away_score:match.home_score)||0);
 const keeper=home?match.home_goalkeeper_id:away?match.away_goalkeeper_id:null;
 const cleanKeeper=!!keeper&&key(keeper)===key(playerId)&&zero(home?match.away_score:match.home_score);
 const result=own>opp?'V':own===opp?'N':'D',teamBonus=result==='V'?1:result==='N'?.5:0,defenseBonus=opp===0?1:opp===1?.5:opp===2?.25:0;
 const base=5+teamBonus+defenseBonus,individual=Math.min(3,.75*goals+.5*assists),goalkeeperBonus=cleanKeeper?.75:0;
 return {rating:Math.max(0,Math.min(10,base+individual+goalkeeperBonus-.5*ownGoals)),base,goals,assists,ownGoals,teamBonus,defenseBonus,individual,goalkeeperBonus,result};
}
function keeperRows({tournament,matches=[],assignments=[],players=[],teams=[]}){
 const persons=new Map(players.map(p=>[key(p.id),p])),teamMap=new Map(teams.map(t=>[key(t.id),t]));
 const roster=new Set(assignments.map(a=>[a.match_id,a.team_id,a.player_id].map(key).join(':'))),result=new Map();
 for(const m of matches){
  if(!v2(m)||key(m.tournament_id)!==key(tournament?.id)||m.status!=='finished'||m.home_score==null||m.away_score==null)continue;
  for(const [side,tid] of cleanSides(m)){
   const pid=m[side+'_goalkeeper_id'];
   if(!pid||!persons.has(key(pid))||!roster.has([m.id,tid,pid].map(key).join(':')))continue;
   if(!result.has(key(pid)))result.set(key(pid),{id:key(pid),name:persons.get(key(pid)).name,matches:0,cleanSheets:0,conceded:0,teamInfo:[],cleanMatches:[]});
   const x=result.get(key(pid)),t=teamMap.get(key(tid));x.matches++;x.cleanSheets++;
   if(t&&!x.teamInfo.some(y=>y.name===t.name))x.teamInfo.push({name:t.name,color:t.color});
   x.cleanMatches.push({match:m.match_order,team:t?.name||'',opponent:teamMap.get(key(side==='home'?m.away_team_id:m.home_team_id))?.name||''});
  }
 }
 return [...result.values()].sort((a,b)=>b.cleanSheets-a.cleanSheets||a.name.localeCompare(b.name,'fr'));
}
function cleanSheetHtml(match,assignments,players,teams){
 if(!v2(match)||match.status!=='finished')return '';
 return keeperRows({tournament:{id:match.tournament_id},matches:[match],assignments,players,teams}).map(x=>
 '<div class="swe-v2-cleansheet">🧤 <strong>'+esc(x.name)+'</strong> · Goal de feu · Match sans but encaissé <span class="swe-v2-bonus">+0,75 pt</span></div>').join('');
}
function control(tag,txt){const el=document.createElement(tag);if(txt!=null)el.textContent=txt;return el}
function rosterFor(state,match,teamId){
 const seen=new Set(),people=new Map((state.players||[]).map(p=>[key(p.id),p]));
 return (state.matchAssignments||[]).filter(a=>key(a.match_id)===key(match.id)&&key(a.team_id)===key(teamId)).map(a=>people.get(key(a.player_id))).filter(p=>p&&!seen.has(key(p.id))&&seen.add(key(p.id))).sort((a,b)=>a.name.localeCompare(b.name,'fr'));
}
function picker(people,teamName,value){
 const sel=control('select');sel.setAttribute('aria-label','Gardien de '+teamName);
 const blank=control('option','Non renseigné (facultatif)');blank.value='';sel.append(blank);
 for(const p of people){const opt=control('option',p.name);opt.value=p.id;sel.append(opt)}
 sel.value=people.some(p=>key(p.id)===key(value))?value:'';
 sel.disabled=!people.length;return sel;
}
function makeSide({state,match,side,teamId,teamById,editable}){
 const teamName=teamById(teamId)?.name||'Équipe',people=rosterFor(state,match,teamId),field=side+'_goalkeeper_id';
 const block=control('div');block.className='swe-v2-side';
 const label=control('label',teamName+' · Gardien');block.append(label);
 const badge=control('p');badge.className='swe-v2-counter';
 const selected=()=>people.find(p=>key(p.id)===key(match[field]));
 const updateBadge=()=>{const p=selected();badge.textContent=p?'🧤 '+p.name+' · Goal de feu · +0,75 pt':'Facultatif · aucun gardien renseigné';badge.classList.toggle('swe-v2-cleansheet',!!p)};
 if(!editable){updateBadge();block.append(badge);return {block,field,updateBadge}}
 const sel=picker(people,teamName,match[field]);label.append(sel);block.append(badge);updateBadge();
 return {block,field,sel,updateBadge};
}
// After closing a match: display the form only for sides which actually kept a clean sheet.
function mount(card,match,{client,state,teamById,notify,editable}){
 if(!v2(match)||match.status!=='finished'||!cleanSides(match).length)return;
 const box=control('section');box.className='swe-v2-entry';
 box.append(control('h4','🧤 Goal de feu · match sans but encaissé'));
 const content=control('div');content.className='swe-v2-entry-grid';box.append(content);
 const sides=cleanSides(match),entries=sides.map(([side,teamId])=>makeSide({state,match,side,teamId,teamById,editable}));
 if(sides.length===1)content.classList.add('swe-v2-single');
 let busy=false;
 for(const entry of entries){
  content.append(entry.block);
  if(!entry.sel)continue;
  entry.sel.onchange=async()=>{
   if(busy)return;busy=true;
   const val=entry.sel.value||null;
   const controls=entries.map(e=>e.sel).filter(Boolean),disabled=controls.map(el=>el.disabled);controls.forEach(el=>el.disabled=true);
   try{
    const r=await client.from('matches').update({[entry.field]:val}).eq('id',match.id).select('home_goalkeeper_id,away_goalkeeper_id').single();
    if(r.error)throw r.error;
    Object.assign(match,r.data);const current=(state.matches||[]).find(x=>key(x.id)===key(match.id));if(current)Object.assign(current,r.data);
    notify(val?'Goal de feu enregistré ✅':'Gardien retiré');
   }catch(e){notify(e?.message||'Enregistrement impossible')}
   finally{busy=false;controls.forEach((el,i)=>el.disabled=disabled[i]);entry.sel.value=match[entry.field]||'';entries.forEach(e=>e.updateBadge())}
  };
 }
 const hint=control('p','Facultatif · le gardien désigné reçoit +0,75 point en plus du bonus collectif.');hint.className='swe-v2-hint';box.append(hint);card.appendChild(box);
}
// One confirmation at the final score; no interruption during scoring or rotation.
async function confirmFinish(match,state,message){
 const sides=v2(match)?cleanSides(match):[];
 if(!sides.length||typeof document.createElement('dialog').showModal!=='function')return root.confirm(message)?{}:null;
 const dialog=control('dialog');dialog.className='swe-v2-finish-dialog';dialog.setAttribute('aria-label','Terminer le match et désigner les Goals de feu');
 const teamById=id=>(state.teams||[]).find(t=>key(t.id)===key(id));
 dialog.append(control('h3','🧤 Goal de feu'));
 const msg=control('p',message);msg.className='swe-v2-confirm-message';dialog.append(msg);
 dialog.append(control('p','Désigne le gardien uniquement pour chaque équipe qui n’a encaissé aucun but. +0,75 point sur sa note. Tu peux aussi ne rien renseigner.'));
 const grid=control('div');grid.className='swe-v2-entry-grid';if(sides.length===1)grid.classList.add('swe-v2-single');
 const entries=sides.map(([side,teamId])=>makeSide({state,match,side,teamId,teamById,editable:true}));for(const e of entries){e.block.querySelector('.swe-v2-counter')?.remove();grid.append(e.block)}dialog.append(grid);
 const buttons=control('div');buttons.className='swe-v2-finish-buttons';const cancel=control('button','Annuler');cancel.type='button';const finish=control('button','✅ Terminer le match');finish.type='button';finish.className='primary';buttons.append(cancel,finish);dialog.append(buttons);
 return new Promise(resolve=>{
  let done=false;const complete=value=>{if(done)return;done=true;dialog.remove();resolve(value)};
  cancel.onclick=()=>complete(null);dialog.addEventListener('cancel',e=>{e.preventDefault();complete(null)});
  finish.onclick=()=>complete(Object.fromEntries(entries.map(e=>[e.field,e.sel.value||null])));
  document.body.append(dialog);dialog.showModal();
 });
}
root.SWERatingV2={v2,grade,keeperRows,cleanSheetHtml,mount,confirmFinish};
if(typeof module==='object'&&module.exports)module.exports=root.SWERatingV2;
})(typeof window==='object'?window:globalThis);
