(()=>{
'use strict';
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const appBase=()=>new URL('./',location.href);
const isTest=t=>/^TEST SWÉ\s*—/i.test(String(t?.name||''));
function makeUrls(t){
  const base=appBase();let reg='';
  try{reg=typeof registrationLink==='function'?registrationLink(t):''}catch(_){}
  if(!reg&&t?.short_code){const u=new URL(base);u.searchParams.set('s',String(t.short_code).toUpperCase());reg=u.toString();}
  const live=new URL('live.html',base);if(t?.short_code)live.searchParams.set('s',String(t.short_code).toUpperCase());else if(S?.workspace?.public_token&&t?.id){live.searchParams.set('public',S.workspace.public_token);live.searchParams.set('tournament',t.id);}
  const pay=new URL(base);if(t?.payment_short_code)pay.searchParams.set('pay',String(t.payment_short_code).toUpperCase());
  return {reg,live:live.toString(),pay:t?.payment_short_code?pay.toString():''};
}
async function copyText(text){if(!text)return false;try{await navigator.clipboard.writeText(text);return true}catch(_){const ta=document.createElement('textarea');ta.value=text;ta.style.cssText='position:fixed;opacity:0';document.body.appendChild(ta);ta.select();let ok=false;try{ok=document.execCommand('copy')}catch(__){}ta.remove();return ok;}}
let selectedTournamentId='',lastActiveTournamentId='',renderedKey='';
function linkTournaments(){
  return (S?.tournaments||[]).filter(t=>t?.format!=='league'&&t?.status!=='finished')
    .sort((a,b)=>Number(isTest(a))-Number(isTest(b))||String(a.tournament_date).localeCompare(String(b.tournament_date)));
}
function renderLinks(){
  if(typeof S==='undefined'||!S?.workspace)return;
  const view=document.getElementById('view-tournaments'),items=linkTournaments();if(!view||!items.length){document.getElementById('sweTournamentLinksCard')?.remove();renderedKey='';return}
  const activeId=String(currentTour?.()?.id||'');
  if(activeId!==lastActiveTournamentId){
    lastActiveTournamentId=activeId;
    if(items.some(t=>String(t.id)===activeId))selectedTournamentId=activeId;
  }
  if(!items.some(t=>String(t.id)===String(selectedTournamentId)))selectedTournamentId=items[0].id;
  const t=items.find(x=>String(x.id)===String(selectedTournamentId))||items[0],urls=makeUrls(t);
  const key=[t.id,urls.reg,urls.live,urls.pay,items.map(x=>x.id+':'+x.name).join('|'),typeof isAdmin==='function'&&isAdmin()].join('|');
  let card=document.getElementById('sweTournamentLinksCard');if(card&&renderedKey===key)return;
  if(!card){card=document.createElement('div');card.id='sweTournamentLinksCard';card.className='card';view.insertAdjacentElement('afterbegin',card);}
  renderedKey=key;
  const options=items.map(x=>'<option value="'+esc(x.id)+'" '+(String(x.id)===String(t.id)?'selected':'')+'>'+(isTest(x)?'🧪 Test · ':'🏆 Réel · ')+esc(x.name||x.tournament_date)+' · '+esc(x.tournament_date||'')+'</option>').join('');
  const paths={reg:'M8 5H4v17h16V5h-4M8 3h8v4H8zM8 13l3 3 5-6',live:'M3 3v18h18M7 15l4-5 4 3 5-7',pay:'M2 5h20v14H2zM2 10h20M6 15h3M12 15h1',copy:'M8 8h12v13H8zM16 8V3H3v13h5',open:'M14 3h7v7M21 3l-11 11M10 3H3v18h18v-7'};
  const icon=(name)=>'<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
  const row=(title,desc,url,type)=>'<article class="player tourLinkTile89"><div class="tourLinkTitle89"><span class="tourLinkIcon89">'+icon(type)+'</span><h3>'+esc(title)+'</h3></div><p class="tourLinkDesc89">'+esc(desc)+'</p><input class="tourLinkUrl89" aria-label="'+esc('Lien — '+title)+'" readonly value="'+esc(url||'Indisponible')+'"><div class="tourLinkActions89"><button class="tourLinkCopy89" type="button" data-swe-copy="'+type+'" '+(!url?'disabled':'')+' aria-label="'+esc('Copier — '+title)+'">'+icon('copy')+'<span>Copier</span></button>'+(url?'<a class="tourLinkOpen89" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc('Ouvrir — '+title+' (nouvel onglet)')+'">'+icon('open')+'<span>Ouvrir</span></a>':'<button type="button" class="tourLinkOpen89" disabled>'+icon('open')+'<span>Ouvrir</span></button>')+'</div></article>';
  card.innerHTML='<div class="tourLinksHead89"><div class="tourLinksCaption89">Liens du tournoi</div><h2>'+esc(t.name||'Tournoi SWÉ')+'</h2><label class="tourLinksSelect89"><span>Tournoi à afficher</span><select id="sweTournamentLinkTournament">'+options+'</select></label></div>'+row('Inscription','Lien à partager avant la clôture des inscriptions.',urls.reg,'reg')+row('Suivi Live','Équipes, classement et résultats en direct.',urls.live,'live')+row('Suivi des paiements','Feuille privée pour marquer PAYÉ / NON PAYÉ, remplaçants compris.',urls.pay,'pay')+((typeof isAdmin==='function'&&isAdmin())?'<div class="row tourLinksReset89"><button id="sweAdminResetPayments" class="danger" type="button">Réinitialiser la feuille de paiement</button></div>':'');
  card.dataset.reg=urls.reg;card.dataset.live=urls.live;card.dataset.pay=urls.pay;card.dataset.tournamentId=t.id;
  card.querySelector('#sweTournamentLinkTournament').onchange=e=>{selectedTournamentId=e.target.value;renderedKey='';renderLinks();};
  document.getElementById('sweLiveShareCard')?.style.setProperty('display','none','important');document.querySelectorAll('.payment-link-card').forEach(el=>{if(!card.contains(el))el.style.display='none';});
}
document.addEventListener('click',async e=>{
 const b=e.target.closest?.('[data-swe-copy]');if(b){e.preventDefault();const card=document.getElementById('sweTournamentLinksCard'),url=card?.dataset?.[b.dataset.sweCopy]||'';if(typeof toast==='function')toast(await copyText(url)?'Lien copié ✅':'Impossible de copier le lien.');return;}
 if(e.target?.id==='sweAdminResetPayments'){if(!(typeof isAdmin==='function'&&isAdmin()))return;const t=S.tournaments.find(x=>String(x.id)===String(document.getElementById('sweTournamentLinksCard')?.dataset.tournamentId));if(!t)return;if(!confirm('Réinitialiser toute la feuille de paiement de ce tournoi ?'))return;e.target.disabled=true;const r=await sb.rpc('admin_reset_tournament_payment_sheet',{p_tournament_id:t.id});e.target.disabled=false;if(r.error)return toast(r.error.message);toast('Feuille de paiement réinitialisée ✅');}
},true);
function tick(){window.SWEApplyBuild?.();renderLinks();document.getElementById('paymentDeskReset')?.remove();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',tick,{once:true});else tick();document.addEventListener('swe:rendered',tick);
})();