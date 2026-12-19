(()=>{
'use strict';
if(window.__SWE_NAVIGATION_RANKING_R9)return;window.__SWE_NAVIGATION_RANKING_R9=true;
const E=id=>document.getElementById(id);
const state=()=>{try{return typeof S!=='undefined'?S:null}catch(_){return null}};
const client=()=>{try{return typeof sb!=='undefined'?sb:null}catch(_){return null}};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let rankCache=null;
const rankingExpanded={scorerRank:false,assistRank:false,teamRank:false};
let rankingContext='';

function css(){if(E('sweNavigationRankingR9Style'))return;const s=document.createElement('style');s.id='sweNavigationRankingR9Style';s.textContent=`
.swe-ranking-picker{display:grid;grid-template-columns:minmax(240px,1fr) auto;gap:14px;align-items:end;margin-bottom:14px;padding-bottom:14px;border-bottom:1px solid #dbe7f3}.swe-ranking-picker[hidden]{display:none!important}.rank[hidden]{display:none!important}.swe-ranking-picker label{display:grid;gap:6px;font-weight:900;color:#102342}.swe-ranking-picker select{width:100%;min-height:46px;border:1px solid #bcd3eb;border-radius:13px;background:#f8fbff;color:#102342;padding:0 42px 0 14px;font-weight:850}.swe-ranking-picker .swe-archive-badge{align-self:end;display:inline-flex;align-items:center;min-height:44px;padding:0 13px;border-radius:12px;background:#fff3ca;color:#765000;font-weight:850}.swe-ranking-more{margin-top:12px;width:100%;min-height:42px;border:1px solid #bdd4ed!important;border-radius:12px!important;background:#f5f9ff!important;color:#0d55ae!important;font-weight:900!important}.swe-player-nav{display:grid;grid-template-columns:minmax(210px,1fr) 170px;gap:10px;margin:0 0 13px}.swe-player-nav input,.swe-player-nav select{min-height:44px;border:1px solid #c9dced;border-radius:12px;background:#f8fbff}.swe-player-count{grid-column:1/-1;color:#5d7085;font-size:12px;font-weight:750}.swe-premium-share{position:relative;overflow:hidden;background:linear-gradient(135deg,#102a59 0%,#174db3 62%,#09b7d1 100%)!important;color:#fff!important;border:0!important;box-shadow:0 16px 38px rgba(16,50,108,.18)!important}.swe-premium-share:after{content:'⚽';position:absolute;right:-18px;top:-30px;font-size:150px;opacity:.07}.swe-premium-share .sectiontitle{color:#fff!important;font-size:22px}.swe-premium-share .swe-share-copy{color:#d9ebff;margin:-4px 0 13px;max-width:680px}.swe-premium-share textarea{position:relative;z-index:1;min-height:170px;max-height:240px;border:1px solid rgba(255,255,255,.35)!important;border-radius:15px!important;background:rgba(255,255,255,.96)!important;color:#102342!important;padding:15px!important;line-height:1.55;box-shadow:inset 0 1px 3px rgba(8,30,70,.08)}.swe-premium-share .swe-share-actions{position:relative;z-index:1;display:flex;gap:9px;flex-wrap:wrap;margin-top:12px}.swe-premium-share .swe-share-actions button{border:0;min-height:43px;font-weight:900}.swe-premium-share #shareWhatsapp{background:#1fb765!important;color:#fff!important}.swe-premium-share #sweCopyRankingR9{background:#ffd354!important;color:#15284a!important}
@media(max-width:650px){.swe-ranking-picker,.swe-player-nav{grid-template-columns:1fr}.swe-ranking-picker .swe-archive-badge{display:none}.swe-player-count{grid-column:auto}.swe-premium-share textarea{min-height:150px}}
`;document.head.appendChild(s)}

function tournamentLabel(t){const raw=t.name||t.title||'SWÉ';const date=t.tournament_date||t.starts_at||t.created_at;if(!date)return raw;const d=new Date(date);return Number.isNaN(d.getTime())?raw:raw+' · '+d.toLocaleDateString('fr-FR')}
function archived(t){return ['finished','archived','cancelled'].includes(String(t.status||'').toLowerCase())||!!t.archived_at}
function rankingTourId(){const s=state();return String(s?.rankingTournamentId||s?.activeTour||'')}

function mountRankingPicker(){const s=state(),view=E('view-ranking');if(!s||!view)return;const modeCard=view.querySelector('.rankMode')?.closest('.card');if(!modeCard)return;let box=E('sweRankingTournamentPickerR9');if(!box){box=document.createElement('div');box.id='sweRankingTournamentPickerR9';box.className='swe-ranking-picker';modeCard.prepend(box)}const tours=(s.tournaments||[]).filter(t=>t.format!=='league');const live=tours.filter(t=>!archived(t)),old=tours.filter(archived);let selected=rankingTourId();if(!tours.some(t=>String(t.id)===selected))selected=String(live[0]?.id||old[0]?.id||'');s.rankingTournamentId=selected||null;const options=(label,rows)=>rows.length?'<optgroup label="'+label+'">'+rows.map(t=>'<option value="'+esc(t.id)+'" '+(String(t.id)===selected?'selected':'')+'>'+esc(tournamentLabel(t))+'</option>').join('')+'</optgroup>':'';box.innerHTML='<label><span>🏆 Résultats du tournoi</span><select id="sweRankingTournamentSelectR9" aria-label="Choisir un tournoi actif ou archivé">'+options('Tournois en cours',live)+options('Tournois archivés',old)+'</select></label><span class="swe-archive-badge">🗂 Historique inclus</span>';box.hidden=s.rankMode!=='day';box.setAttribute('aria-hidden',box.hidden?'true':'false');const select=E('sweRankingTournamentSelectR9');select.onchange=async()=>{s.rankingTournamentId=select.value;s.rankMode='day';document.querySelectorAll('.rankMode').forEach(b=>b.classList.toggle('primary',b.dataset.mode==='day'));select.disabled=true;try{if(typeof renderRanking==='function')await renderRanking()}finally{select.disabled=false}}}

const rankLimit91=10;
function rankingKey(){const s=state();return [s?.workspace?.id,s?.rankMode,s?.rankMode==='day'?rankingTourId():s?.rankingSeasonId,E('rankTabs64')?.dataset.filter||'all'].join('|')}
function limitRanking(id,label){const box=E(id);if(!box)return;const rows=[...box.children].filter(x=>x.classList.contains('rank'));let button=E('sweMore'+id);if(!button){button=document.createElement('button');button.id='sweMore'+id;button.type='button';button.className='swe-ranking-more';box.after(button)}button.onclick=e=>{e.preventDefault();rankingExpanded[id]=!rankingExpanded[id];limitRanking(id,label)};const expanded=!!rankingExpanded[id],remaining=Math.max(0,rows.length-rankLimit91);rows.forEach((row,index)=>{row.hidden=!expanded&&index>=rankLimit91;row.style.setProperty('display',row.hidden?'none':'','important')});button.hidden=rows.length<=rankLimit91;button.textContent=expanded?'Réduire':'Développer · voir les '+remaining+' '+label+(remaining>1?'s':'')+' suivant'+(remaining>1?'s':'')}
function limitRankings(){const key=rankingKey();if(key!==rankingContext){rankingContext=key;Object.keys(rankingExpanded).forEach(id=>rankingExpanded[id]=false)}limitRanking('scorerRank','buteur');limitRanking('assistRank','passeur');limitRanking('teamRank','équipe')}

window.SWEApplyRankLimits=limitRankings;

function decoratePlayers(){const list=E('playersList');if(!list)return;let bar=E('swePlayerNavigationR9');if(!bar){bar=document.createElement('div');bar.id='swePlayerNavigationR9';bar.className='swe-player-nav';bar.innerHTML='<input id="swePlayerSearchR9" type="search" placeholder="🔎 Rechercher un joueur" aria-label="Rechercher un joueur"><select id="swePlayerSortR9" aria-label="Trier les joueurs"><option value="az">Nom : A → Z</option><option value="za">Nom : Z → A</option></select><span id="swePlayerCountR9" class="swe-player-count"></span>';list.before(bar);E('swePlayerSearchR9').addEventListener('input',applyPlayerNavigation);E('swePlayerSortR9').addEventListener('change',applyPlayerNavigation)}applyPlayerNavigation()}
function playerName(row){return String(row.querySelector('.row b, b')?.textContent||'').trim()}
function applyPlayerNavigation(){const list=E('playersList'),search=E('swePlayerSearchR9'),sort=E('swePlayerSortR9');if(!list||!search||!sort)return;const q=search.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();const rows=[...list.children].filter(x=>x.classList.contains('player'));rows.sort((a,b)=>playerName(a).localeCompare(playerName(b),'fr',{sensitivity:'base'})*(sort.value==='za'?-1:1));rows.forEach(row=>{list.appendChild(row);const hay=(playerName(row)+' '+row.textContent).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();row.hidden=!!q&&!hay.includes(q)});const shown=rows.filter(x=>!x.hidden).length;E('swePlayerCountR9').textContent=shown+' joueur'+(shown>1?'s':'')+' affiché'+(shown>1?'s':'')+' sur '+rows.length}

function decorateShare(){const text=E('shareText'),button=E('shareWhatsapp');if(!text||!button)return;const card=text.closest('.card');if(!card)return;card.classList.add('swe-premium-share');const title=card.querySelector('.sectiontitle');if(title)title.textContent='📲 Partager les scores';let copy=card.querySelector('.swe-share-copy');if(!copy){copy=document.createElement('p');copy.className='swe-share-copy';copy.textContent='Un résumé prêt à envoyer à ton groupe, avec les buteurs, passeurs et trophées.';title?.after(copy)}let actions=card.querySelector('.swe-share-actions');if(!actions){actions=document.createElement('div');actions.className='swe-share-actions';card.querySelector('.space')?.remove();button.before(actions);actions.appendChild(button)}button.textContent='🟢 Partager avec WhatsApp';button.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();const message=String(text.value||'').trim();if(!message)return typeof toast==='function'&&toast('Aucun classement à partager.');window.open('https://wa.me/?text='+encodeURIComponent(message),'_blank','noopener,noreferrer')};if(!E('sweCopyRankingR9')){const b=document.createElement('button');b.id='sweCopyRankingR9';b.type='button';b.textContent='📋 Copier le résumé';b.onclick=async()=>{try{await navigator.clipboard.writeText(text.value);if(typeof toast==='function')toast('Résumé copié ✅')}catch(_){text.select();document.execCommand('copy')}};actions.prepend(b)}}

async function archivedDataset(){const s=state(),c=client(),id=rankingTourId(),tour=(s?.tournaments||[]).find(t=>String(t.id)===id);if(!s||!c||!tour)return {goals:[],matches:[],tournaments:[]};const mr=await c.from('matches').select('*').eq('tournament_id',tour.id).order('match_order');const matches=mr.data||[],mids=matches.map(x=>x.id);let goals=[];if(mids.length){const gr=await c.from('goals').select('*').in('match_id',mids);goals=gr.data||[]}const tr=await c.from('teams').select('*').eq('tournament_id',tour.id).order('created_at');rankCache={id:String(tour.id),matches,teams:tr.data||[]};return {goals,matches,tournaments:[tour]}}

try{const nativeDataset=rankingDataset;rankingDataset=async function(){const s=state();if(s?.rankMode==='day'&&s.rankingTournamentId)return archivedDataset();return nativeDataset()}}catch(_){ }
try{const nativeTeams=renderTeamRanking;renderTeamRanking=function(){
 const s=state();if(s?.rankMode!=='day'||!rankCache||rankCache.id!==rankingTourId())return nativeTeams();
 const tour=(s.tournaments||[]).find(t=>String(t.id)===String(rankCache.id))||{};
 const isKing=tour.format==='king_of_pitch'||tour.rotation_mode==='king_of_pitch';
 const fourPoints=isKing&&String(tour.tournament_date||tour.date||'')>='2026-10-24';
 const kingMatch=m=>m.rotation_role==='king'||
   (tour.king_pitch_id&&m.pitch_id&&String(m.pitch_id)===String(tour.king_pitch_id))||
   String(m.pitch||'').trim().toLocaleLowerCase('fr')==='carrefour';
 const rows=rankCache.teams.map(x=>({id:x.id,name:x.name,mj:0,v:0,n:0,d:0,bp:0,bc:0,pts:0})),
       map=new Map(rows.map(x=>[String(x.id),x]));
 rankCache.matches.filter(m=>m.status==='finished').forEach(m=>{
  const h=map.get(String(m.home_team_id)),a=map.get(String(m.away_team_id));if(!h||!a)return;
  const hs=Number(m.home_score||0),as=Number(m.away_score||0);
  const winPts=fourPoints&&kingMatch(m)?4:3;
  h.mj++;a.mj++;h.bp+=hs;h.bc+=as;a.bp+=as;a.bc+=hs;
  if(hs>as){h.v++;a.d++;h.pts+=winPts}
  else if(as>hs){a.v++;h.d++;a.pts+=winPts}
  else{h.n++;a.n++;h.pts++;a.pts++}
 });
 rows.sort((a,b)=>b.pts-a.pts||(b.bp-b.bc)-(a.bp-a.bc)||b.bp-a.bp||a.name.localeCompare(b.name,'fr'));
 const box=E('teamRank');
 if(box)box.innerHTML=rows.map((x,i)=>'<div class="rank"><b>'+(i+1)+'</b><span>'+esc(x.name)+' <span class="muted">('+x.mj+' MJ)</span></span><b class="right">'+x.pts+' pts</b></div>').join('')||'<p class="muted">Aucune équipe</p>';
}}catch(_){ }
try{const nativeRanking=renderRanking;renderRanking=async function(){mountRankingPicker();const result=await nativeRanking();mountRankingPicker();limitRankings();decorateShare();return result}}catch(_){ }
try{const nativePlayers=renderPlayers;renderPlayers=function(){const result=nativePlayers.apply(this,arguments);decoratePlayers();return result}}catch(_){ }

function apply(){css();mountRankingPicker();limitRankings();decoratePlayers();decorateShare()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',apply,{once:true});else apply();
document.addEventListener('swe:rendered',()=>setTimeout(apply,30));window.addEventListener('pageshow',()=>setTimeout(apply,60));
})();
