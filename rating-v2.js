/* SWÉ — barème V2, activé par version enregistrée sur le match. */
(function(root){
'use strict';
const key=v=>String(v??'');
const v2=m=>Number(m?.rating_version)===2;
const esc=v=>key(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function grade({match,teamId,playerId,goals=0,assists=0,ownGoals=0}){
 const home=key(teamId)===key(match.home_team_id),own=Number((home?match.home_score:match.away_score)||0),opp=Number((home?match.away_score:match.home_score)||0);
 const act=match.rating_actions?.[key(playerId)]||{},saves=Number(act.saves||0),defense=Number(act.defense||0);
 const result=own>opp?'V':own===opp?'N':'D',teamBonus=result==='V'?1:result==='N'?.5:0,defenseBonus=opp===0?1:opp===1?.5:opp===2?.25:0;
 const base=5+teamBonus+defenseBonus,individual=Math.min(3,.75*goals+.5*assists+.75*saves+.75*defense);
 return {rating:Math.max(0,Math.min(10,base+individual-.5*ownGoals)),base,goals,assists,ownGoals,saves,defense,teamBonus,defenseBonus,individual,result};
}
function keeperRows({tournament,matches=[],assignments=[],players=[],teams=[]}){
 const persons=new Map(players.map(p=>[key(p.id),p])),teamMap=new Map(teams.map(t=>[key(t.id),t]));
 const roster=new Set(assignments.map(a=>[a.match_id,a.team_id,a.player_id].map(key).join(':'))),result=new Map();
 for(const m of matches){
  if(!v2(m)||key(m.tournament_id)!==key(tournament?.id)||m.status!=='finished'||m.home_score==null||m.away_score==null)continue;
  for(const [pid,tid,conceded] of [[m.home_goalkeeper_id,m.home_team_id,m.away_score],[m.away_goalkeeper_id,m.away_team_id,m.home_score]]){
   if(!pid||!persons.has(key(pid))||!roster.has([m.id,tid,pid].map(key).join(':')))continue;
   if(!result.has(key(pid)))result.set(key(pid),{id:key(pid),name:persons.get(key(pid)).name,matches:0,cleanSheets:0,conceded:0,teamInfo:[],cleanMatches:[]});
   const x=result.get(key(pid)),t=teamMap.get(key(tid));x.matches++;x.conceded+=Number(conceded);
   if(t&&!x.teamInfo.some(y=>y.name===t.name))x.teamInfo.push({name:t.name,color:t.color});
   if(Number(conceded)===0){x.cleanSheets++;x.cleanMatches.push({match:m.match_order,team:t?.name||'',opponent:teamMap.get(key(key(tid)===key(m.home_team_id)?m.away_team_id:m.home_team_id))?.name||''});}
  }
 }
 return [...result.values()].sort((a,b)=>b.cleanSheets-a.cleanSheets||a.name.localeCompare(b.name,'fr'));
}
function cleanSheetHtml(match,assignments,players,teams){
 if(!v2(match)||match.status!=='finished')return '';
 const records=keeperRows({tournament:{id:match.tournament_id},matches:[match],assignments,players,teams}).filter(x=>x.cleanSheets);
 return records.map(x=>'<div class="swe-v2-cleansheet">🧤 '+esc(x.name)+' · Match sans but encaissé</div>').join('');
}
function mount(card,match,{client,state,teamById,notify,editable}){
 if(!v2(match))return;
 const details=document.createElement('details');details.className='swe-v2-entry';
 const summary=document.createElement('summary');const designated=()=>Number(!!match.home_goalkeeper_id)+Number(!!match.away_goalkeeper_id);const refreshSummary=()=>{summary.textContent='🧤 Gardiens ('+designated()+'/2) · actions défensives';};refreshSummary();details.appendChild(summary);
 const content=document.createElement('div');content.className='swe-v2-entry-grid';details.appendChild(content);
 const hint=document.createElement('p');hint.className='swe-v2-hint';hint.textContent='Facultatif · indiquez le gardien de chaque équipe avant de terminer le match. Arrêts décisifs et interventions défensives : +0,75 chacun (bonus individuels plafonnés à 3).';details.appendChild(hint);
 card.appendChild(details);if(editable&&match.status==='finished'&&((Number(match.away_score)===0&&!match.home_goalkeeper_id)||(Number(match.home_score)===0&&!match.away_goalkeeper_id)))details.open=true;
 let busy=false;
 const roster=teamId=>(state.matchAssignments||[]).filter(a=>key(a.match_id)===key(match.id)&&key(a.team_id)===key(teamId)).map(a=>(state.players||[]).find(p=>key(p.id)===key(a.player_id))).filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name,'fr'));
 function control(tag,txt){const el=document.createElement(tag);if(txt!=null)el.textContent=txt;return el}
 function selectFor(people,label,value){const sel=control('select');sel.setAttribute('aria-label',label);const blank=control('option',label);blank.value='';sel.append(blank);for(const p of people){const opt=control('option',p.name);opt.value=p.id;sel.append(opt)}sel.value=value||'';return sel}
 function sync(values){Object.assign(match,values);const current=(state.matches||[]).find(x=>key(x.id)===key(match.id));if(current)Object.assign(current,values);refreshSummary()}
 async function lock(task,refresh){if(busy)return;busy=true;const controls=Array.from(details.querySelectorAll('button,select'));const disabled=controls.map(el=>el.disabled);controls.forEach(el=>el.disabled=true);try{await task()}catch(e){notify(e?.message||'Enregistrement impossible')}finally{busy=false;controls.forEach((el,i)=>el.disabled=disabled[i]);refresh?.()}}
 for(const [side,teamId] of [['home',match.home_team_id],['away',match.away_team_id]]){
  const block=control('div');block.className='swe-v2-side';content.append(block);block.append(control('strong',teamById(teamId)?.name||'Équipe'));
  const people=roster(teamId),field=side+'_goalkeeper_id',keeperLabel=control('label','Gardien du match');
  if(!editable){const kp=people.find(p=>key(p.id)===key(match[field]));block.append(control('p',kp?'🧤 '+kp.name:'Gardien non renseigné'));for(const p of people){const a=match.rating_actions?.[key(p.id)]||{};if(a.saves||a.defense)block.append(control('p',p.name+' · '+(a.saves||0)+' arrêt(s) · '+(a.defense||0)+' intervention(s)'))}continue}
  const keeper=selectFor(people,'Gardien (facultatif)',match[field]);keeperLabel.append(keeper);block.append(keeperLabel);
  keeper.disabled=!people.length;
  keeper.onchange=()=>{const value=keeper.value||null;lock(async()=>{const r=await client.from('matches').update({[field]:value}).eq('id',match.id).select('home_goalkeeper_id,away_goalkeeper_id').single();if(r.error)throw r.error;sync(r.data);notify('Gardien enregistré ✅')},()=>{keeper.value=match[field]||''})};
  const actionLabel=control('label','Auteur de l’action décisive'),person=selectFor(people,'Choisir un joueur','');actionLabel.append(person);block.append(actionLabel);
  const counters=control('p');counters.className='swe-v2-counter';block.append(counters);
  const buttons=control('div');buttons.className='swe-v2-action-buttons';block.append(buttons);
  const actions=[['saves',1,'+ Arrêt'],['saves',-1,'− Arrêt'],['defense',1,'+ Défense'],['defense',-1,'− Défense']];
  const btns=actions.map(([kind,delta,label])=>{const b=control('button',label);b.type='button';b.className=delta===1?'swe-v2-plus':'swe-v2-minus';buttons.append(b);b.onclick=()=>{if(!person.value)return;lock(async()=>{const r=await client.rpc('swe_record_rating_action_v2',{p_match_id:match.id,p_player_id:person.value,p_kind:kind,p_delta:delta});if(r.error)throw r.error;sync({rating_actions:r.data});notify('Action enregistrée ✅')},refresh)};return b});
  function refresh(){const a=match.rating_actions?.[key(person.value)]||{};counters.textContent=person.value?(a.saves||0)+' arrêt(s) décisif(s) · '+(a.defense||0)+' intervention(s)':'Sélectionne le joueur qui a réalisé l’action.';btns.forEach((b,i)=>b.disabled=!person.value||(actions[i][1]===-1&&!a[actions[i][0]]))}
  person.onchange=refresh;refresh();
 }
}
root.SWERatingV2={v2,grade,keeperRows,cleanSheetHtml,mount};
if(typeof module==='object'&&module.exports)module.exports=root.SWERatingV2;
})(typeof window==='object'?window:globalThis);
