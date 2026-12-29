/* Production composition renderer from simple-swe-page-v4350.js. Parity checked in tests. */
(()=>{'use strict';const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function renderSimpleTeams(x){
 const full=Number(x.confirmed||0)===Number(x.max_players||10);
 const teams=x.generated_teams;
 const hasTeams=teams&&Array.isArray(teams.a)&&Array.isArray(teams.b);
 const published=hasTeams&&!!teams.published_at;
 if(x.status!=='open'&&!hasTeams)return '';
 const lists=hasTeams?'<div class="swe4351-team-lists">'+[['Équipe A',teams.a],['Équipe B',teams.b],...(Array.isArray(teams.substitutes)&&teams.substitutes.length?[['Remplaçants',teams.substitutes]]:[])].map(([title,players])=>'<div class="swe4351-team"><b>⚽ '+title+'</b><ol>'+players.map(p=>'<li>'+esc(p.name)+(p.type==='guest'?' <small>(invité)</small>':'')+'</li>').join('')+'</ol></div>').join('')+'</div>':'';
 const control=x.status==='open'?(full?'<button type="button" data-simple-generate="'+esc(x.id)+'">'+(hasTeams?'🔄 Régénérer les équipes':'⚽ Générer les équipes')+'</button>':'<p class="swe4351-muted">Équipes disponibles lorsque les '+Number(x.max_players||10)+' places sont confirmées.</p>'):'';
 const state=hasTeams?'<p class="swe4351-muted"><strong>'+(published?'✅ Équipes validées · visibles par les joueurs inscrits':'⏳ Tirage à valider · invisible aux joueurs')+'</strong></p>':'';
 const publish=hasTeams&&!published&&full&&x.status==='open'?'<button type="button" class="primary" data-simple-publish="'+esc(x.id)+'">✅ Valider et publier les équipes</button>':'';
 return '<div class="swe4351-team-panel">'+state+lists+publish+control+(published?'<button type="button" data-simple-team-whatsapp="'+esc(x.id)+'">📲 Partager les équipes sur WhatsApp</button>':'')+'</div>';
}

window.SWEPreviewSimpleTeams=renderSimpleTeams;})();