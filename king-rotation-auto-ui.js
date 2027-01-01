/* Roi du terrain — activation explicite du circuit et suivi des trois terrains. */
(function(){
'use strict';
let pending=false,scheduled=false;
const roles=[
  {key:'king',title:'👑 Terrain du Roi',param:'p_king_pitch_id'},
  {key:'middle',title:'⚔️ Terrain des Conquérants',param:'p_middle_pitch_id'},
  {key:'stream',title:'🛡️ Terres des Bannis',param:'p_stream_pitch_id'}
];
const tour=()=>{try{return currentTour()}catch(_){return null}};
const admin=()=>typeof isAdmin==='function'&&(isAdmin()||!!S.isSuperAdmin);
const make=(tag,txt)=>{const el=document.createElement(tag);if(txt!==undefined)el.textContent=txt;return el};

function resolveTie(match,home,away,homeScore,awayScore){
  if(Number(homeScore)!==Number(awayScore))
    return {tie_break_winner_team_id:null,tie_break_method_used:null};
  const t=tour();
  if(t?.format!=='king_of_pitch')return null;
  const role=match.king_custom_match&&!match.rotation_generated?'custom':match.rotation_role||
    (String(match.pitch||'').toLocaleLowerCase('fr').includes('carrefour')?'king':
     String(match.pitch||'').toLocaleLowerCase('fr').includes('mercedes')?'middle':
     String(match.pitch||'').toLocaleLowerCase('fr').includes('boulogne')?'stream':
     Number(match.match_order)===1?'king':Number(match.match_order)===2?'middle':'stream');
  const active=!!t.rotation_state?.initialized&&t.rotation_mode==='king_of_pitch';
  const round=active?Number(t.rotation_state?.round||1):1;
  if(role==='king'&&round>1){
    const holder=String(t.rotation_state?.king_holder_team_id||'');
    if(![match.home_team_id,match.away_team_id].some(id=>String(id)===holder)){
      toast('Roi en titre inconnu : actualise le circuit avant de terminer le match.');
      return null;
    }
    const name=String(match.home_team_id)===holder?home:away;
    if(!confirm('Match nul sur Carrefour : le Roi en titre '+name+' conserve la couronne.\n'+(Number(t.rotation_state?.team_count)===3?'Le prétendant laisse sa place à l’équipe au repos.':'Le prétendant descend sur le terrain inférieur.')+'\nConfirmer la clôture ?'))return null;
    return {tie_break_winner_team_id:holder,tie_break_method_used:'king_retains'};
  }
  let method='penalties_3',description='tirs au but obligatoires avec 3 tireurs (pas de Shifumi)';
  if(role!=='king'){
    method=t.tie_break_method||'shifumi_1';
    description={shifumi_1:'Shifumi · 1 manche',shifumi_3:'Shifumi · 3 manches',penalties:'tirs au but (TAB)'}[method]||'départage prévu pour le tournoi';
  }
  return new Promise(resolve=>{
    const overlay=make('div');
    overlay.className='swe-king-tie-overlay';
    overlay.setAttribute('role','dialog');
    overlay.setAttribute('aria-modal','true');
    overlay.setAttribute('aria-label','Choisir le vainqueur du départage');
    overlay.innerHTML='<div class="swe-king-tie-dialog"><h3>🤜 ✋ ✌️ Match nul — départage</h3><p class="swe-king-tie-method"></p><p>Quelle équipe a gagné ?</p><div class="swe-king-tie-choices"></div><button type="button" class="swe-king-tie-cancel">Annuler — ne pas clôturer</button></div>';
    overlay.querySelector('.swe-king-tie-method').textContent=description;
    const choices=overlay.querySelector('.swe-king-tie-choices');
    let settled=false;
    const done=value=>{if(settled)return;settled=true;document.removeEventListener('keydown',escapeKey);overlay.remove();resolve(value);};
    const escapeKey=e=>{if(e.key==='Escape')done(null);};
    [[home,match.home_team_id],[away,match.away_team_id]].forEach(([label,id])=>{
      const button=make('button',label);
      button.type='button';
      button.className='swe-king-tie-team';
      button.onclick=()=>done({tie_break_winner_team_id:id,tie_break_method_used:method});
      choices.append(button);
    });
    overlay.querySelector('.swe-king-tie-cancel').onclick=()=>done(null);
    document.addEventListener('keydown',escapeKey);
    document.body.append(overlay);
    choices.querySelector('button')?.focus();
  });
}
window.SWEKingResolveTie=resolveTie;

const refresh=async()=>{await loadAll();renderMatches();};

function mountFourTeamCircuit(current,panel){
 const matches=(S.matches||[]).filter(m=>String(m.tournament_id)===String(current.id)).sort((a,b)=>Number(a.match_order)-Number(b.match_order));
 const active=current.rotation_mode==='king_of_pitch'&&Number(current.rotation_state?.version)===3&&!!current.rotation_state?.initialized;
 const round=Number(current.rotation_state?.round||1);
 const currentRound=matches.filter(m=>Number(m.match_order)>2*(round-1)&&Number(m.match_order)<=2*round);
 const done=currentRound.filter(m=>m.status==='finished').length;
 const signature=JSON.stringify([current.id,active,round,current.rotation_state?.stop_after_round,matches.map(m=>[m.id,m.status,m.match_order,m.pitch]),current.reserved_pitch_ids]);
 if(panel.dataset.signature===signature)return;
 panel.dataset.signature=signature;panel.replaceChildren();
 panel.append(make('h3','👑 Roi du Terrain — 4 équipes / 2 terrains'));
 const pitchName=id=>(S.sportsPitches||[]).find(p=>String(p.id)===String(id))?.name||'Terrain inférieur';
 panel.append(make('p','👑 '+pitchName(current.king_pitch_id)+' : le gagnant conserve le terrain du Roi. ⚔️ '+pitchName(current.stream_pitch_id)+' : le vainqueur monte défier le Roi, les autres équipes restent sur le terrain inférieur.'));
 if(!active&&(current.reserved_pitch_ids||[]).length!==2){panel.append(make('p','⚠️ Le circuit à 4 équipes nécessite exactement 2 terrains réservés : Carrefour et Mercedes. Corrige la réservation avant de lancer les rotations.'));return;}
 if(active){
  const status=make('p','✅ Circuit actif · Tour '+round+' · '+done+' / 2 matchs terminés');
  status.style.fontWeight='700';panel.append(status);
  const next=make('p',done===2?'Deux matchs terminés : la rotation suivante doit apparaître automatiquement.':'La prochaine paire de matchs sera créée dès que les deux résultats seront validés.');
  next.className='muted';panel.append(next);
  for(const m of currentRound){
   const teamName=id=>(S.teams||[]).find(x=>String(x.id)===String(id))?.name||'Équipe';
   const entry=make('p',(m.rotation_role==='king'?'👑 ':'⚔️ ')+(m.pitch||'Terrain')+' · '+teamName(m.home_team_id)+' — '+teamName(m.away_team_id)+' · '+(m.status==='finished'?'Terminé':'À jouer'));
   panel.append(entry);
  }
  return;
 }
 const info=make('p',matches.length+' matchs enregistrés · '+matches.filter(x=>x.status==='finished').length+' terminés');
 info.style.fontWeight='700';panel.append(info);
 if(matches.length!==2){panel.append(make('p','Ce circuit démarre avec exactement 2 matchs : un à Carrefour et un à Mercedes.'));return;}
 if(!admin()){panel.append(make('p','Connexion organisateur requise pour activer la rotation.'));return;}
 const pitches=(current.reserved_pitch_ids||[]).map(id=>(S.sportsPitches||[]).find(p=>String(p.id)===String(id))).filter(Boolean);
 const king=pitches.find(p=>String(p.name||'').toLocaleLowerCase('fr').trim()==='carrefour');
 const lower=pitches.find(p=>String(p.name||'').toLocaleLowerCase('fr').trim()==='mercedes');
 if(!king||!lower){panel.append(make('p','Carrefour et Mercedes doivent être réservés pour ce tournoi.'));return;}
 const button=make('button',matches.every(m=>m.status==='finished')?'👑 Débloquer et créer les matchs 3 et 4':'👑 Activer la rotation automatique');
 button.type='button';button.className='primary';button.disabled=pending;
 const feedback=make('p');feedback.className='muted';feedback.setAttribute('role','status');
 panel.append(make('p','Les deux matchs déjà enregistrés, leurs scores et leurs buteurs seront conservés.'));panel.append(button,feedback);
 button.onclick=async()=>{
  if(pending)return;
  if(!confirm('Activer le circuit Roi du Terrain à 4 équipes / 2 terrains ?\n\nLes scores existants seront conservés. Si les deux premiers matchs sont terminés, les matchs 3 et 4 seront créés automatiquement.'))return;
  pending=true;button.disabled=true;feedback.textContent='Création des rencontres en cours…';
  try{
   const {data,error}=await sb.rpc('swe_king_start_four_v1',{p_tournament_id:current.id,p_king_pitch_id:king.id,p_stream_pitch_id:lower.id,p_tie_break_method:current.tie_break_method||'shifumi_1'});
   if(error)throw error;
   await refresh();
   toast(data?.generated?'👑 Matchs 3 et 4 créés — Carrefour et Mercedes':'👑 Circuit activé. Prochains matchs générés après les résultats.');
  }catch(error){feedback.textContent=error?.message||'Activation impossible';button.disabled=false;}
  finally{pending=false;}
 };
}

function mountOddTeamCircuit(current,panel,count){
 const k=(count-1)/2;
 const matches=(S.matches||[]).filter(m=>String(m.tournament_id)===String(current.id)).sort((a,b)=>Number(a.match_order)-Number(b.match_order));
 const active=current.rotation_mode==='king_of_pitch'&&Number(current.rotation_state?.version)===4&&!!current.rotation_state?.initialized;
 const round=Number(current.rotation_state?.round||1);
 panel.replaceChildren();
 panel.append(make('h3','👑 Roi du terrain · '+count+' équipes / '+k+' terrains'));
 const desc=make('p','Chaque tour comporte '+k+' matchs et une équipe au repos. Les gagnants montent ou conservent leur terrain, et une équipe ayant perdu laisse sa place à celle qui était au repos.');
 panel.append(desc);
 if(active){
  const currentRound=matches.filter(m=>Number(m.match_order)>k*(round-1)&&Number(m.match_order)<=k*round);
  panel.append(make('p','✅ Circuit actif · Tour '+round+' · '+currentRound.filter(m=>m.status==='finished').length+' / '+k+' matchs terminés'));
  const teams=S.teams||[];
  const resting=teams.find(t=>String(t.id)===String(current.rotation_state?.bye_team_id));
  panel.append(make('p','🪑 Équipe au repos : '+(resting?.name||'Équipe à confirmer')));
  for(const m of currentRound){
   const line=make('p',(m.rotation_role==='king'?'👑 ':m.rotation_role==='middle'?'⚔️ ':'🛡️ ')+(m.pitch||'Terrain')+' · '+(teams.find(t=>String(t.id)===String(m.home_team_id))?.name||'Équipe')+' contre '+(teams.find(t=>String(t.id)===String(m.away_team_id))?.name||'Équipe')+' · '+(m.status==='finished'?'✓ terminé':'À jouer'));
   panel.append(line);
  }
  return;
 }
 if(current.rotation_mode!=='standard'){panel.append(make('p','Ce tournoi possède déjà une rotation différente.'));return;}
 const ids=current.reserved_pitch_ids||[];
 if(ids.length!==k){panel.append(make('p','⚠️ Réserve exactement '+k+' terrains pour lancer ce format.'));return;}
 if(matches.length!==k){panel.append(make('p','Prépare '+k+' matchs initiaux sur les '+k+' terrains, avec '+(2*k)+' équipes différentes. La dernière équipe sera au repos.'));return;}
 if(!admin()){panel.append(make('p','Connexion organisateur requise.'));return;}
 const pitches=ids.map(id=>(S.sportsPitches||[]).find(p=>String(p.id)===String(id))).filter(Boolean);
 if(pitches.length!==k){panel.append(make('p','Chargement des terrains réservés nécessaire.'));return;}
 const roleNames=k===2?['👑 Terrain du Roi','🛡️ Terrain inférieur']:['👑 Terrain du Roi','⚔️ Terrain intermédiaire','🛡️ Terrain inférieur'];
 const selects=[];
 for(let i=0;i<k;i++){
  const label=make('label',roleNames[i]);label.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:10px;margin:9px 0;flex-wrap:wrap;';
  const select=make('select');select.style.cssText='min-width:180px;max-width:100%;';
  for(const p of pitches){const o=make('option',p.name);o.value=p.id;select.append(o)}
  select.value=pitches[i].id;label.append(select);panel.append(label);selects.push(select);
 }
 const notice=make('p','Les '+k+' matchs initiaux doivent être placés sur les terrains sélectionnés dans cet ordre. Les résultats déjà saisis sont conservés.');
 notice.className='muted';panel.append(notice);
 const button=make('button','👑 Activer le circuit à '+count+' équipes');button.type='button';button.className='primary';
 const feedback=make('p');feedback.setAttribute('role','status');panel.append(button,feedback);
 button.onclick=async()=>{
  if(pending)return;
  if(new Set(selects.map(s=>s.value)).size!==k){feedback.textContent='Choisis '+k+' terrains distincts.';return}
  if(!confirm('Activer le circuit Roi du terrain à '+count+' équipes avec une équipe au repos à chaque tour ?'))return;
  pending=true;button.disabled=true;feedback.textContent='Activation en cours…';
  try{
   const ids=selects.map(s=>s.value);
   const {data,error}=await sb.rpc('swe_king_start_odd_v1',{p_tournament_id:current.id,p_king_pitch_id:ids[0],p_middle_pitch_id:k===3?ids[1]:null,p_stream_pitch_id:ids[k-1]});
   if(error)throw error;
   await refresh();toast(data?.generated?'👑 Tour suivant généré':'👑 Circuit activé. Termine les matchs pour passer au tour suivant.');
  }catch(error){feedback.textContent=error?.message||'Activation impossible';button.disabled=false;}
  finally{pending=false}
 };
}



function bindOpeningTeamSwaps(selects,onChange,onBlocked){
 const previous=new Map(selects.map(select=>[select,select.value]));
 for(const select of selects)select.addEventListener('change',()=>{
   const before=previous.get(select),next=select.value;
   if(select.disabled||next===before)return;
   const other=selects.find(candidate=>candidate!==select&&candidate.value===next);
   if(other?.disabled){
     select.value=before;
     onBlocked();
     return;
   }
   if(other){
     other.value=before;
     previous.set(other,other.value);
   }
   previous.set(select,select.value);
   onChange();
 });
}

function mountOpening102(current,panel,teams){
 const count=teams.length,k=Math.floor(count/2),matches=(S.matches||[]).filter(m=>String(m.tournament_id)===String(current.id)).sort((a,b)=>a.match_order-b.match_order);
 const pitches=(current.reserved_pitch_ids||[]).map(id=>(S.sportsPitches||[]).find(p=>String(p.id)===String(id))).filter(Boolean);
 const crown=current.format==='swe_crown';
 const prepared=!!current.rotation_state?.opening_prepared,initial=matches.filter(m=>Number(m.match_order)>=1&&Number(m.match_order)<=k&&m.rotation_generated),done=initial.filter(m=>m.status==='finished').length;
 const signature=JSON.stringify(['opening102',current.id,prepared,teams.map(t=>[t.id,t.name]),pitches.map(p=>[p.id,p.name]),matches.map(m=>[m.id,m.status,m.home_team_id,m.away_team_id,m.pitch,m.home_score,m.away_score]),current.tie_break_method]);
 if(panel.dataset.signature===signature)return;
 panel.dataset.signature=signature;panel.replaceChildren();
 panel.append(make('h3',crown?'👑 Roi du terrain · Premier tour':'👑 Préparer le premier tour'));
 if(crown&&count!==6){panel.append(make('p','Ce nouveau format nécessite exactement six équipes de cinq joueurs. Compose les équipes avant de préparer les trois rencontres.'));return;}
 if(count<3||count>7){panel.append(make('p',count<3?'Génère les équipes avant de préparer la rotation automatique (3 à 7 équipes).':'La préparation automatique est disponible pour 3 à 7 équipes.'));return;}
 const lead=make('p',count+' équipes · '+k+' terrain'+(k>1?'s':'')+' · '+(prepared?initial.length+' / '+k+' matchs de départ enregistrés':k+' match'+(k>1?'s':'')+' à préparer'));
 lead.style.fontWeight='800';panel.append(lead);
 const explanation=make('p',prepared?'✅ Matchs de départ : '+initial.length+' / '+k+' · Résultats validés : '+done+' / '+k+'. Les prochains matchs seront générés après le dernier résultat.':'Choisis les premières rencontres à l’avance. Elles resteront à jouer, et la rotation automatique se déclenchera après '+k+' match'+(k>1?'s terminés':' terminé')+'.');
 panel.append(explanation);
 if(pitches.length<k){panel.append(make('p','⚠️ Réserve au moins '+k+' terrain'+(k>1?'s':'')+' avant de préparer le premier tour.'));return;}
 if(matches.length>k||matches.some(m=>m.match_order<1||m.match_order>k)){panel.append(make('p','Des matchs supplémentaires sont déjà enregistrés. Vérifie le tournoi avant de préparer le circuit.'));return;}
 const teamName=id=>teams.find(t=>String(t.id)===String(id))?.name||'Équipe';
 if(prepared&&matches.length===k&&initial.length===k){
   matches.forEach(m=>{const line=make('p',(m.rotation_role==='king'?'👑 ':m.rotation_role==='middle'?'⚔️ ':'🛡️ ')+(m.pitch||'Terrain')+' · '+teamName(m.home_team_id)+' – '+teamName(m.away_team_id)+' · '+(m.status==='finished'?'✓ Terminé':['live','in_progress'].includes(m.status)?'En cours':'À jouer'));panel.append(line)});
   if(count%2)panel.append(make('p','🪑 Équipe au repos : '+teamName(current.rotation_state?.bye_team_id)));
   if(count===6&&Number(current.rotation_state?.version)===2&&admin()&&current.status!=='finished'){
     const launch=make('button','🚀 Lancer le Roi du terrain');launch.type='button';launch.className='primary';launch.disabled=pending;
     const feedback=make('p');feedback.setAttribute('role','status');panel.append(launch,feedback);
     launch.onclick=async()=>{
       if(pending)return;
       pending=true;launch.disabled=true;feedback.textContent='Lancement du circuit…';
       try{
         const {error}=await sb.rpc('swe_king_launch_prepared127',{p_tournament_id:current.id});
         if(error)throw error;
         await refresh();toast('👑 Circuit actif ! Le prochain tour sera créé après les 3 résultats.');
       }catch(error){feedback.textContent=error?.message||'Lancement impossible';launch.disabled=false;}
       finally{pending=false;}
     };
   }
   panel.append(make('p','Les rencontres sont disponibles ci-dessous. Termine chaque match normalement.'));
   return;
 }
 if(!admin()){panel.append(make('p','L’organisateur prépare le premier tour.'));return;}
 const roleTitles=k===1?['👑 Terrain du Roi']:k===2?['👑 Terrain du Roi','🛡️ Terrain inférieur']:roles.map(r=>r.title);
 const occupiedTeams=new Set(matches.flatMap(m=>[String(m.home_team_id),String(m.away_team_id)]));
 const remaining=teams.filter(t=>!occupiedTeams.has(String(t.id)));
 const usedPitchNames=new Set(matches.map(m=>String(m.pitch||'').trim().toLowerCase()));
 const available=pitches.filter(p=>!usedPitchNames.has(String(p.name||'').trim().toLowerCase()));
 const preferred=crown?['carrefour','mercedes','boulogne'].map(n=>pitches.find(p=>String(p.name).trim().toLowerCase()===n)?.id):k===1?[current.king_pitch_id]:k===2?[current.king_pitch_id,current.stream_pitch_id]:[current.king_pitch_id,current.middle_pitch_id,current.stream_pitch_id];
 const picks=[],selectedPitches=new Set();let nextTeam=0;
 const choose=(label,items,value,disabled=false)=>{
   const wrap=make('label');wrap.style.cssText='display:flex;flex-direction:column;gap:4px;min-width:0;font-size:13px;font-weight:700;';
   wrap.append(make('span',label));const select=make('select');select.style.cssText='width:100%;min-width:0;max-width:100%;';select.setAttribute('aria-label',label);
   for(const item of items){const o=make('option',item.name);o.value=String(item.id);select.append(o);}
   select.value=String(value||'');select.disabled=disabled;wrap.append(select);return {wrap,select};
 };
 for(let i=0;i<k;i++){
   const m=matches.find(x=>Number(x.match_order)===i+1);
   const p=m?pitches.find(x=>String(x.name).trim().toLowerCase()===String(m.pitch||'').trim().toLowerCase()):available.find(x=>String(x.id)===String(preferred[i])&&!selectedPitches.has(String(x.id)))||available.find(x=>!selectedPitches.has(String(x.id)));
   if(p)selectedPitches.add(String(p.id));
   const field=make('section');field.style.cssText='padding:12px;margin:10px 0;border:1px solid #e1d5b9;border-radius:12px;background:#fff;';
   const label=make('p','Match '+(i+1)+' · '+roleTitles[i]);label.style.cssText='font-weight:800;margin:0 0 8px;';field.append(label);
   const pitch=choose('Terrain',pitches,p?.id,!!m||crown);
   const h=choose('Équipe 1',teams,m?.home_team_id||remaining[nextTeam++]?.id,!!m);
   const a=choose('Équipe 2',teams,m?.away_team_id||remaining[nextTeam++]?.id,!!m);
   const row=make('div');row.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:8px;';row.append(h.wrap,a.wrap);field.append(pitch.wrap,row);
   if(m)field.append(make('small','Match déjà enregistré : les équipes, le terrain et le résultat sont conservés.'));
   picks.push({pitch:pitch.select,h:h.select,a:a.select});panel.append(field);
 }
 const resting=make('p');resting.style.fontWeight='700';
 const updateRest=()=>{const chosen=picks.flatMap(x=>[x.h.value,x.a.value]);resting.textContent=count%2?'🪑 Équipe au repos : '+(new Set(chosen).size===2*k?teams.filter(t=>!chosen.includes(String(t.id))).map(t=>t.name).join(', '):'Choisis des équipes différentes'):''};
 if(count%2){panel.append(resting);updateRest();}
 const feedback=make('p');feedback.setAttribute('role','status');
 bindOpeningTeamSwaps(picks.flatMap(x=>[x.h,x.a]),()=>{feedback.textContent='';updateRest();},()=>{feedback.textContent='Cette équipe participe à un match déjà enregistré.';});
 const button=make('button','Enregistrer les premiers matchs');button.type='button';button.className='primary';button.disabled=pending;
 panel.append(button,feedback);
 button.onclick=async()=>{
   if(pending)return;
   const roster=picks.map(x=>({home_team_id:x.h.value,away_team_id:x.a.value,pitch_id:x.pitch.value}));
   if(roster.some(m=>!m.home_team_id||!m.away_team_id||!m.pitch_id)||new Set(roster.flatMap(m=>[m.home_team_id,m.away_team_id])).size!==2*k||new Set(roster.map(m=>m.pitch_id)).size!==k){feedback.textContent='Choisis des équipes et des terrains tous distincts.';return;}
   pending=true;button.disabled=true;feedback.textContent='Enregistrement du premier tour…';
   try{
    const {data,error}=crown?await sb.rpc('swe_crown_prepare_v1',{p_tournament_id:current.id,p_matches:roster}):await sb.rpc('swe_king_prepare_initial102',{p_tournament_id:current.id,p_matches:roster,p_tie_break_method:current.tie_break_method||'shifumi_1'});
    if(error)throw error;
    await refresh();toast(data?.rotation?.generated?'👑 Tour suivant créé automatiquement':'👑 Premier tour préparé. Rotation automatique après '+k+' résultat'+(k>1?'s':'')+'.');
   }catch(error){feedback.textContent=error?.message||'Préparation impossible';button.disabled=false;}
   finally{pending=false}
 };
}


function crownRoundActions(current,panel,teams,playing,r,completed){
 if(!(admin()||(typeof hasAdminOps==='function'&&hasAdminOps()))||current.status==='finished')return;
 const locks=m=>m.status==='finished'||!!m.started_at||!!m.finished_at||Number(m.home_score||0)>0||Number(m.away_score||0)>0||
   (Array.isArray(m.substitutions)&&m.substitutions.length>0)||Object.keys(m.rating_actions||{}).length>0||
   !!m.home_goalkeeper_id||!!m.away_goalkeeper_id||(S.goals||[]).some(g=>String(g.match_id)===String(m.id));
 const board=make('div');board.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin-top:12px';
 const edit=make('button','✏️ Modifier les matchs du tour');edit.type='button';
 const finish=make('button','🏁 Terminer le tournoi');finish.type='button';finish.className='primary';
 const eligible=playing.length===3&&playing.filter(m=>!locks(m)).length>0;
 edit.disabled=!eligible;edit.title=eligible?'Réorganiser les rencontres non jouées':'Les rencontres en cours de jeu ou terminées sont protégées.';
 const canFinish=playing.length===0||playing.every(m=>m.status==='finished')||playing.every(m=>!locks(m));
 finish.disabled=!canFinish;finish.title=canFinish?'Clôturer et retirer uniquement les matchs proposés mais non joués':'Termine les trois matchs de ce tour avant de clôturer.';
 board.append(edit,finish);panel.append(board);
 if(!canFinish){const info=make('p','Termine les trois matchs du tour avant de clôturer le tournoi.');info.className='muted';panel.append(info);}
 finish.onclick=async()=>{
  if(pending||!confirm('Terminer le tournoi ? Les résultats enregistrés seront conservés. Le prochain tour, s’il est entièrement vierge, sera retiré.'))return;
  pending=true;finish.disabled=true;edit.disabled=true;
  try{const {error}=await sb.rpc('finish_tournament_with_payment_report',{p_tournament_id:current.id});if(error)throw error;
   if(S.activeTour===current.id)S.activeTour=null;await loadAll();toast('Tournoi terminé ✅');
  }catch(error){toast(error?.message||'Clôture impossible');finish.disabled=!canFinish;edit.disabled=!eligible;}finally{pending=false}
 };
 edit.onclick=()=>{
  if(pending||!eligible)return;
  edit.disabled=true;
  const editor=make('div');editor.style.cssText='margin-top:12px;border:1px solid #d5ac55;border-radius:12px;padding:12px;background:white';
  editor.append(make('h4','Réorganiser le tour '+r),make('p','Sélectionne une équipe : sa place sera échangée avec celle déjà sélectionnée. Les matchs joués ou renseignés restent bloqués.'));
  const picks=[],feedback=make('p');feedback.setAttribute('role','status');feedback.style.cssText='font-size:13px;font-weight:700;color:#79510c';
  const actions=make('div');actions.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin-top:12px';
  const save=make('button','Enregistrer les rencontres');save.type='button';save.className='primary';save.disabled=true;
  const cancel=make('button','Annuler');cancel.type='button';actions.append(save,cancel);
  for(const m of playing){
   const section=make('section');section.style.cssText='padding:10px 0;border-bottom:1px solid #e8e2d3';
   const locked=locks(m);const label=make('p',(m.rotation_role==='king'?'👑 ':'')+(m.pitch||'Terrain')+' · Match '+m.match_order+(locked?' · 🔒 Protégé':''));label.style.cssText='font-weight:800;margin:0 0 7px';section.append(label);
   const row=make('div');row.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px';
   for(const [key,caption] of [['home_team_id','Équipe 1'],['away_team_id','Équipe 2']]){
    const wrap=make('label',caption);wrap.style.cssText='display:flex;flex-direction:column;gap:4px;min-width:0;font-size:12px;font-weight:700';
    const select=make('select');select.style.cssText='width:100%;min-width:0';select.setAttribute('aria-label',(m.pitch||'Terrain')+' '+caption);
    for(const t of teams){const option=make('option',t.name);option.value=String(t.id);select.append(option)}
    select.value=String(m[key]);select.disabled=locked;select.dataset.previous=select.value;
    picks.push({m,key,select,original:select.value});wrap.append(select);row.append(wrap);
   }
   section.append(row);editor.append(section);
  }
  const dirty=()=>picks.some(x=>x.select.value!==x.original);
  const check=()=>{const v=picks.map(x=>x.select.value);save.disabled=pending||!dirty()||v.some(x=>!x)||new Set(v).size!==6;};
  for(const x of picks)x.select.addEventListener('change',()=>{
   const next=x.select.value,prev=x.select.dataset.previous;
   const other=picks.find(y=>y!==x&&y.select.value===next);
   if(other?.select.disabled){x.select.value=prev;feedback.textContent='Cette équipe participe à un match protégé.';check();return;}
   if(other){other.select.value=prev;other.select.dataset.previous=prev}
   x.select.dataset.previous=x.select.value;feedback.textContent='';check();
  });
  editor.append(feedback,actions);panel.append(editor);
  cancel.onclick=()=>{editor.remove();edit.disabled=false;};
  save.onclick=async()=>{
   if(pending||save.disabled)return;
   if(!confirm('Enregistrer ce tour modifié par l’administrateur ? La rotation automatique reprendra après les trois résultats. Les points restent liés au terrain effectivement joué.'))return;
   const roster=playing.map(m=>({match_id:m.id,home_team_id:picks.find(p=>p.m.id===m.id&&p.key==='home_team_id').select.value,away_team_id:picks.find(p=>p.m.id===m.id&&p.key==='away_team_id').select.value}));
   pending=true;save.disabled=true;cancel.disabled=true;finish.disabled=true;feedback.textContent='Enregistrement…';
   try{const {data,error}=await sb.rpc('swe_crown_edit_round_v2',{p_tournament_id:current.id,p_round:r,p_matches:roster});if(error)throw error;
    panel.dataset.signature='';await refresh();toast((data?.modified||0)+' rencontre(s) modifiée(s) ✅');
   }catch(error){feedback.textContent=error?.message||'Modification impossible';cancel.disabled=false;finish.disabled=!canFinish;}
   finally{pending=false;check();}
  };
 };
}

function mount(){
  const current=tour();
  let panel=document.getElementById('sweKingCircuit');
  if(!current||!['king_of_pitch','swe_crown'].includes(current.format)||S.publicMode){
    panel?.remove();return;
  }
  const anchor=document.getElementById('matchCompetitionStatus');
  if(!anchor)return;
  if(!panel){
    panel=make('section');panel.id='sweKingCircuit';
    panel.className='player';
    panel.style.cssText='margin:10px 0 16px;padding:14px;border:2px solid #d4a64a;border-radius:14px;background:#fffcf3;';
    anchor.after(panel);
  }
  const teams=(S.teams||[]).filter(x=>String(x.tournament_id)===String(current.id));
  const teamCount=teams.length;
  if(current.format==='swe_crown'){
    const create=document.getElementById('matchCreateAdminCard');if(create)create.classList.add('swe-king-opening-hidden102');
    if(!current.rotation_state?.initialized){mountOpening102(current,panel,teams);return;}
    const matches=(S.matches||[]).filter(m=>String(m.tournament_id)===String(current.id));
    const r=Number(current.rotation_state?.round||1), completed=matches.filter(m=>m.status==='finished'),
      playing=matches.filter(m=>Math.ceil(Number(m.match_order)/3)===r).sort((a,b)=>a.match_order-b.match_order),
      visited=new Set(completed.filter(m=>m.rotation_role==='king').flatMap(m=>[String(m.home_team_id),String(m.away_team_id)]));
    const signature=JSON.stringify(['crown',current.id,current.status,r,current.rotation_state?.complete,current.rotation_state?.manual_revision,completed.length,matches.map(m=>[m.id,m.status,m.home_team_id,m.away_team_id,m.home_score,m.away_score,m.started_at,m.substitutions,m.rating_actions,m.home_goalkeeper_id,m.away_goalkeeper_id]),teams.map(t=>[t.id,t.name])]);
    if(panel.dataset.signature===signature)return;
    panel.dataset.signature=signature;panel.replaceChildren();
    panel.append(make('h3','👑 Roi du terrain'));
    panel.append(make('p',current.status==='finished'?'✅ Tournoi terminé · '+completed.length+' matchs joués':'Tour '+r+' · '+playing.filter(m=>m.status==='finished').length+' / 3 résultats validés · '+completed.length+' matchs terminés'));
    if(current.rotation_state?.last_manual_round===r){const edited=make('p','✏️ Ce tour a été ajusté par l’administrateur.');edited.className='muted';panel.append(edited);}
    const last=completed.filter(m=>m.rotation_role==='king').sort((a,b)=>a.match_order-b.match_order).at(-1);
    const holder=last?(last.home_score>last.away_score?last.home_team_id:last.away_score>last.home_score?last.away_team_id:null):null;
    const name=id=>teams.find(t=>String(t.id)===String(id))?.name||'Équipe';
    panel.append(make('p',holder?'👑 Roi en titre : '+name(holder):'👑 Couronne à conquérir'));
    panel.append(make('p','Passage à Carrefour : '+visited.size+' / 6 équipes'));
    const list=make('div');list.style.cssText='display:flex;flex-wrap:wrap;gap:6px';
    for(const t of teams){const chip=make('span',(visited.has(String(t.id))?'✓ ':'⏳ ')+t.name);chip.style.cssText='padding:5px 9px;border-radius:8px;font-size:12px;background:'+(visited.has(String(t.id))?'#e4f3e8':'#fff0c8')+';color:#173b2a';list.append(chip);}panel.append(list);
    const hint=make('p','La victoire conserve le Roi ; un nul libère les deux places. Les buts des autres terrains départagent les prétendants, avec priorité aux équipes encore jamais venues à Carrefour, puis aux rencontres inédites à égalité.');hint.className='muted';panel.append(hint);
    crownRoundActions(current,panel,teams,playing,r,completed);
    return;
  }
  const live=!!current.rotation_state?.initialized&&current.rotation_mode==='king_of_pitch';
  if(!live && teamCount!==2){mountOpening102(current,panel,teams);return;}
  if(teamCount===3||teamCount===5||teamCount===7){mountOddTeamCircuit(current,panel,teamCount);return;}
  const fourTeams=teamCount===4;
  if(fourTeams){mountFourTeamCircuit(current,panel);return;}
  const active=current.rotation_mode==='king_of_pitch'&&!!current.rotation_state?.initialized;
  const round=Number(current.rotation_state?.round||1);
  const matches=(S.matches||[]).filter(m=>String(m.tournament_id)===String(current.id)).sort((a,b)=>Number(a.match_order)-Number(b.match_order));
  const currentRound=active?matches.filter(m=>Number(m.match_order)>3*(round-1)&&Number(m.match_order)<=3*round):matches.slice(0,3);
  const finished=currentRound.filter(m=>m.status==='finished').length;
  const signature=JSON.stringify([current.id,active,round,current.rotation_state?.stop_after_round,matches.map(m=>[m.id,m.match_order,m.status,m.pitch]),current.reserved_pitch_ids,(S.sportsPitches||[]).map(x=>[x.id,x.name])]);
  if(panel.dataset.signature===signature)return;
  panel.dataset.signature=signature;
  panel.replaceChildren();
  panel.append(make('h3','👑 Roi du terrain · Circuit automatique'));
  if(active&&Number(current.rotation_state?.version||0)<2){
    panel.append(make('p','Circuit historique : les matchs et rotations de cette ancienne version sont conservés sans changement.'));
    return;
  }

  const hint=make('p');
  hint.className='muted';
  hint.textContent='👑 Vainqueur du Roi : reste au Roi · Vainqueur des Conquérants : monte au Roi · Vainqueur des Bannis : monte aux Conquérants. Les perdants descendent ou restent sur les Bannis.';
  panel.append(hint);

  if(active){
    const stop=!!current.rotation_state?.stop_after_round;
    const state=make('p');
    state.style.cssText='font-weight:700;margin:8px 0;';
    state.textContent='✅ Circuit actif · Tour '+round+' · '+currentRound.length+' / 3 matchs enregistrés · '+finished+' / 3 résultats validés'+(stop?' · arrêt prévu après ce tour':'');
    panel.append(state);
    const next=make('p');
    next.className='muted';
    next.textContent=stop?'Les rotations sont en pause. Aucun tour supplémentaire ne sera créé avant la reprise.':
      'Les trois matchs du tour '+round+' doivent être terminés : les trois rencontres du tour '+(round+1)+' seront alors créées automatiquement sur les mêmes terrains.';
    panel.append(next);
    const list=make('div');list.style.cssText='display:flex;gap:7px;flex-wrap:wrap;';
    for(const role of roles){
      const m=currentRound.find(x=>x.rotation_role===role.key);
      if(!m)continue;
      const pill=make('span',role.title+' · '+(m.pitch||'Terrain')+' · '+(m.status==='finished'?'✓ terminé':['live','in_progress'].includes(m.status)?'En cours':'À jouer'));
      pill.style.cssText='padding:6px 10px;border:1px solid #d8b970;border-radius:9px;background:#fff;font-size:12px;';
      list.append(pill);
    }
    panel.append(list);
    if(admin()){
      const control=make('button',stop?'▶️ Reprendre les rotations':'⏹️ Arrêter après ce tour');
      control.type='button';control.className='smallbtn';
      control.style.marginTop='10px';control.disabled=pending;
      control.onclick=async()=>{
        if(pending)return;
        if(!stop&&!confirm('Arrêter la génération automatique après le tour en cours ? Les résultats et les matchs existants seront conservés.'))return;
        pending=true;control.disabled=true;
        try{
          const {error}=await sb.rpc('swe_king_set_stop_v1',{p_tournament_id:current.id,p_stop:!stop});
          if(error)throw error;
          await refresh();
          toast(stop?'Rotations relancées ✅':'Arrêt après ce tour programmé ✅');
        }catch(error){toast(error.message||'Modification des rotations impossible');control.disabled=false}
        finally{pending=false}
      };
      panel.append(control);
    }
  }else{
    const info=make('p');
    info.style.cssText='font-weight:700;margin:8px 0;';
    info.textContent=matches.length===3?'3 matchs initiaux détectés · '+finished+' / 3 terminés · rotations non activées.':
      matches.length+' matchs enregistrés · le circuit attend trois matchs initiaux.';
    panel.append(info);
    if(!admin()){
      panel.append(make('p','L’administrateur doit activer les rotations automatiques.'));
      return;
    }
    const eligible=matches.length===3&&(S.teams||[]).length===6;
    if(!eligible){
      const note=make('p','Pour activer le circuit, crée trois matchs avec six équipes distinctes (deux par terrain).');
      note.className='muted';panel.append(note);return;
    }
    const pitched=(current.reserved_pitch_ids||[]).map(id=>(S.sportsPitches||[]).find(x=>String(x.id)===String(id))).filter(Boolean);
    const byPitchName=name=>pitched.find(x=>String(x.name||'').trim().toLocaleLowerCase('fr')===String(name||'').trim().toLocaleLowerCase('fr'));
    const ordered=matches.slice().sort((a,b)=>a.match_order-b.match_order);
    const row=make('div');row.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;';
    const selects={};
    for(let i=0;i<roles.length;i++){
      const role=roles[i],label=make('label');
      label.style.cssText='display:flex;flex-direction:column;gap:4px;min-width:0;font-weight:700;';
      label.append(make('span',role.title));
      const select=make('select');
      select.style.minHeight='42px';
      select.append(new Option('Choisir le terrain',''));
      for(const pitch of pitched)select.append(new Option(pitch.name,pitch.id));
      select.value=byPitchName(ordered[i]?.pitch)?.id||'';
      selects[role.key]=select;label.append(select);row.append(label);
    }
    panel.append(row);
    const breakLabel=make('label');
    breakLabel.style.cssText='display:flex;flex-direction:column;gap:4px;margin:12px 0;font-weight:700;';
    breakLabel.append(make('span','Départage des matchs nuls sur Mercedes et Boulogne'));
    const breakSelect=make('select');
    breakSelect.style.cssText='min-height:42px;max-width:430px;';
    for(const [value,label] of [
      ['shifumi_1','Shifumi · 1 manche'],
      ['shifumi_3','Shifumi · 3 manches'],
      ['penalties','Tirs au but (TAB)']
    ])breakSelect.append(new Option(label,value));
    breakSelect.value=current.tie_break_method||'shifumi_1';
    breakLabel.append(breakSelect);
    panel.append(breakLabel);
    const noteKing=make('p','Carrefour : première égalité départagée obligatoirement aux TAB à 3 tireurs ; ensuite le Roi en titre reste en cas de nul.');
    noteKing.className='muted';panel.append(noteKing);
    const explanation=make('p','Choisis le terrain du Roi, des Conquérants et des Bannis. Tu gardes les trois matchs, leurs scores et leurs buteurs. La rotation démarrera après la clôture du troisième match.');
    explanation.className='muted';explanation.style.marginTop='8px';panel.append(explanation);
    const activate=make('button','👑 Activer les rotations automatiques');
    activate.type='button';activate.className='primary';
    activate.disabled=pending||pitched.length!==3;
    const feedback=make('p');feedback.className='muted';feedback.setAttribute('role','status');
    if(pitched.length!==3)feedback.textContent='Impossible de retrouver les trois terrains réservés : vérifie les réglages du tournoi.';
    activate.onclick=async()=>{
      if(pending)return;
      const values=roles.map(role=>selects[role.key].value);
      if(values.some(v=>!v)||new Set(values).size!==3){feedback.textContent='Choisis trois terrains différents.';return}
      const summary=roles.map(role=>role.title+' : '+selects[role.key].selectedOptions[0]?.textContent).join('\n')+'\nDépartage Mercedes/Boulogne : '+breakSelect.selectedOptions[0]?.textContent;
      if(!confirm('Activer les rotations automatiques du Roi du terrain ?\n\n'+summary+'\n\nLes matchs et résultats déjà saisis sont conservés.'))return;
      pending=true;activate.disabled=true;feedback.textContent='Activation du circuit…';
      try{
        const params={p_tournament_id:current.id,p_tie_break_method:breakSelect.value};
        for(const role of roles)params[role.param]=selects[role.key].value;
        const {error}=await sb.rpc('swe_king_start_with_tie_v1',params);
        if(error)throw error;
        await refresh();
        toast('Circuit Roi du terrain activé ✅');
      }catch(error){feedback.textContent=error.message||'Activation impossible';activate.disabled=false;}
      finally{pending=false}
    };
    panel.append(activate,feedback);
  }
}
function schedule(){
  if(scheduled)return;scheduled=true;
  setTimeout(()=>{scheduled=false;try{mount()}catch(error){console.warn('Roi du terrain',error)}},110);
}
function start(){
  const host=document.getElementById('matchesList');
  if(host){const observer=new MutationObserver(records=>{if(records.some(r=>r.addedNodes.length||r.removedNodes.length))schedule()});
    observer.observe(host,{childList:true,subtree:false});}
  document.addEventListener('swe:rendered',schedule);
  schedule();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
else start();
})();