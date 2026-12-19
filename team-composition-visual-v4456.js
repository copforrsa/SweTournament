/* Public team composition visual and administrator image upload. */
(()=>{
  'use strict';
  if(window.__SWE_TEAM_COMPOSITION_VISUAL_4456)return;
  window.__SWE_TEAM_COMPOSITION_VISUAL_4456=true;
  const E=id=>document.getElementById(id),cli=()=>{try{return typeof sb!=='undefined'?sb:null}catch(_){return null}},state=()=>{try{return typeof S!=='undefined'?S:null}catch(_){return null}},admin=()=>{try{return typeof isAdmin==='function'&&isAdmin()}catch(_){return false}};
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let timer=0;
  const feedbackByTournament=new Map(),busyByTournament=new Set();
  function showFeedback(t,text,error=false){feedbackByTournament.set(String(t.id),{text,error});const box=E('sweCompositionVisualAdmin');if(box&&box.dataset.tournamentId===String(t.id)){const f=box.querySelector('[data-feedback]');if(f){f.textContent=text;f.className='swecomp-feedback'+(error?' error':'');}}}

  function publicContext(){return window.__swePublicCompositionContext||null}
  function tournament(){const s=state(),pub=publicContext();if(pub?.tournament)return pub.tournament;if(!s)return null;const id=s.teamCompetitionId||s.activeTour||window.swePageViewContext?.id;return (s.tournaments||[]).find(t=>String(t.id)===String(id))||null}
  function css(){if(E('sweCompositionVisualStyle4456'))return;const x=document.createElement('style');x.id='sweCompositionVisualStyle4456';x.textContent=`.swecomp-admin{margin:12px 0;padding:16px;border-radius:18px;border:1px solid #b9d8ca;background:linear-gradient(135deg,#f1fff7,#eef7ff)}.swecomp-admin h3{margin:0 0 5px}.swecomp-current{display:flex;align-items:center;gap:9px;margin:12px 0;padding:11px 13px;border-radius:13px;background:#102a43;color:#fff}.swecomp-current b{color:#ffe082}.swecomp-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:10px 0}.swecomp-choice{min-height:58px;border:2px solid #b8c8d8;background:#fff;color:#14314c}.swecomp-choice.selected{border-color:#1382d3;background:linear-gradient(105deg,#1e65e3,#11bdd1);color:#fff;box-shadow:0 7px 18px #1d74cf38}.swecomp-upload{width:100%;margin-top:2px}.swecomp-preview{display:block;width:100%;max-height:760px;object-fit:contain;border-radius:18px;border:1px solid #d7e4dd;background:#071f2e;margin:12px auto}.swecomp-preview-label{font-weight:850;margin:13px 0 5px}.swecomp-public{margin:0 0 18px;padding:24px;border-radius:22px;background:radial-gradient(circle at top,#164d6a,#061f31 64%);border:1px solid #d8b84a;box-shadow:0 18px 38px rgba(4,35,49,.18);color:#fff}.swecomp-public h2{color:#fff;text-align:center;margin:5px 0 4px;font-size:clamp(26px,4vw,46px)}.swecomp-sub{text-align:center;color:#e8f4fc;margin:0 0 18px}.swecomp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}.swecomp-team{border-top:4px solid #f5d66a;border-radius:14px;padding:13px;background:#fff;color:#0a2940;min-height:110px}.swecomp-team b{display:block;font-size:18px;margin-bottom:7px}.swecomp-team span{display:block;color:#3f5870;line-height:1.45}.swecomp-image{display:block;width:100%;max-height:1100px;object-fit:contain;border-radius:14px;background:#fff}.swecomp-feedback{min-height:22px;margin:7px 0;color:#36516a}.swecomp-feedback.error{color:#b4233d;font-weight:700}@media(max-width:620px){.swecomp-options{grid-template-columns:1fr}}.swecomp-image-only #registrationTeams,.swecomp-image-only #publicTeams,.swecomp-image-only .swecomp-duplicate-roster{display:none!important}`;document.head.append(x)}
  async function saveChoice(t,mode,url,feedback){const c=cli();if(!c)throw new Error('Connexion indisponible. Recharge la page.');const id=String(t.id);busyByTournament.add(id);renderAdmin();try{const r=await c.rpc('admin_set_tournament_composition_visual_v1',{p_tournament_id:t.id,p_mode:mode,p_image_url:url||null});if(r.error)throw r.error;t.composition_display_mode=r.data?.mode||t.composition_display_mode||'site';t.composition_image_url=r.data?.image_url||t.composition_image_url||null;showFeedback(t,mode==='upload'?'Image enregistrée. Choisis le visuel à utiliser.':t.composition_display_mode==='site'?'Visuel du site sélectionné ✅':t.teams_published_at?'Affiche sélectionnée · visible sur la feuille publique ✅':'Affiche sélectionnée en brouillon · clique sur Publier les équipes avec cette affiche.')}finally{busyByTournament.delete(id);if(String(tournament()?.id)===id)renderAdmin();}}
  async function publishSelected(t){
    const id=String(t.id),c=cli(),mode=t.composition_display_mode||'site';
    if(!admin()||!c||t.teams_published_at||busyByTournament.has(id))return;
    if(mode==='image'&&!t.composition_image_url){showFeedback(t,'Importe d’abord une affiche.',true);return;}
    if(!window.confirm(mode==='image'?'Publier les équipes avec cette affiche ?':'Publier les équipes avec le visuel du site ?'))return;
    busyByTournament.add(id);renderAdmin();
    showFeedback(t,'Publication en cours…');
    try{
      const r=await c.rpc('admin_set_tournament_teams_publication_v94',{p_tournament_id:t.id,p_publish:true});
      if(r.error)throw r.error;
      if(!r.data?.published_at)throw new Error('Publication non confirmée. Réessaie.');
      t.teams_published_at=r.data.published_at;
      showFeedback(t,'Équipes publiées · visibles sur la feuille d’inscription ✅');
      if(String(tournament()?.id)===id&&typeof renderTeams==='function')renderTeams();
    }catch(e){showFeedback(t,e.message||'La publication a échoué.',true)}
    finally{busyByTournament.delete(id);if(String(tournament()?.id)===id)renderAdmin();}
  }
  function renderAdmin(){const host=E('teamsAdminCard'),t=tournament();if(!host||!admin()||!t)return;let box=E('sweCompositionVisualAdmin');if(!box){box=document.createElement('section');box.id='sweCompositionVisualAdmin';box.className='swecomp-admin';host.querySelector('#teamList')?.before(box)}const mode=t.composition_display_mode||'site',hasImage=!!t.composition_image_url,current=mode==='image'&&hasImage?'Mon image JPG/PNG':'Visuel du site',published=!!t.teams_published_at,id=String(t.id),s=state(),teamIds=new Set((s?.teams||[]).filter(team=>String(team.tournament_id)===id).map(team=>String(team.id))),hasPlayers=(s?.teamPlayers||[]).some(tp=>teamIds.has(String(tp.team_id))),busy=busyByTournament.has(id),canPublish=!published&&!busy&&hasPlayers&&!['pending','redraw_requested'].includes(t.team_review_status);box.dataset.tournamentId=id;box.innerHTML='<h3>🖼️ Affichage public des compositions</h3><p class="muted">Importe ou sélectionne ton visuel, puis publie les équipes quand les compositions sont définitives.</p><div class="swecomp-current"><span>👁️</span><span>Visuel sélectionné : <b>'+current+'</b></span></div><div class="readonly-note" role="status">'+(published?'✅ Équipes publiées · visibles sur la feuille d’inscription':'🔒 Brouillon · aucune composition publiée')+'</div><div class="swecomp-options"><button type="button" data-site class="swecomp-choice '+(mode==='site'?'selected':'')+'" aria-pressed="'+(mode==='site')+'">👑 Sélectionner le visuel du site'+(mode==='site'?'<br><small>✓ Sélectionné</small>':'')+'</button><button type="button" data-image class="swecomp-choice '+(mode==='image'?'selected':'')+'" aria-pressed="'+(mode==='image')+'" '+(!hasImage?'disabled title="Importe d’abord une image"':'')+'>🖼️ Sélectionner mon affiche'+(mode==='image'?'<br><small>✓ Sélectionnée</small>':'')+'</button></div><button type="button" data-upload class="swecomp-upload">📸 '+(hasImage?'Remplacer mon image JPG / PNG':'Importer mon image JPG / PNG')+'</button><input data-file type="file" accept="image/jpeg,image/png" hidden><button type="button" class="primary swecomp-upload" data-publish-selected '+(!canPublish?'disabled':'')+'>'+(published?'✅ Équipes publiées':(mode==='image'?'📣 Publier les équipes avec cette affiche':'📣 Publier les équipes avec le visuel du site'))+'</button><p data-feedback class="swecomp-feedback" role="status"></p>'+(hasImage?'<div class="swecomp-preview-label">Aperçu de mon image enregistrée'+(mode==='image'&&published?' et publiée':'')+'</div><img class="swecomp-preview" src="'+esc(t.composition_image_url)+'" alt="Aperçu de mon affiche">':'');const feedback=box.querySelector('[data-feedback]'),file=box.querySelector('[data-file]'),previous=feedbackByTournament.get(id);if(previous){feedback.textContent=previous.text;feedback.className='swecomp-feedback'+(previous.error?' error':'')}box.querySelector('[data-publish-selected]').onclick=()=>publishSelected(t);if(busy)box.querySelectorAll('button').forEach(b=>b.disabled=true);box.querySelector('[data-site]').onclick=async()=>{try{await saveChoice(t,'site',null,feedback)}catch(e){showFeedback(t,e.message||'Impossible d’activer le visuel.',true)}};box.querySelector('[data-image]').onclick=async()=>{try{await saveChoice(t,'image',null,feedback)}catch(e){showFeedback(t,e.message||'Impossible de sélectionner ton image.',true)}};box.querySelector('[data-upload]').onclick=()=>file.click();file.onchange=async()=>{const f=file.files?.[0];if(!f)return;if(!['image/jpeg','image/png'].includes(f.type)||f.size>8388608){feedback.textContent='Choisis un JPG ou PNG de 8 Mo maximum.';feedback.className='swecomp-feedback error';return}const c=cli();if(!c){feedback.textContent='Connexion indisponible. Recharge la page.';feedback.className='swecomp-feedback error';return}busyByTournament.add(id);showFeedback(t,'Envoi de l’image…');renderAdmin();try{const ext=f.type==='image/png'?'png':'jpg',path=t.workspace_id+'/'+t.id+'/'+crypto.randomUUID()+'.'+ext;const up=await c.storage.from('team-composition-images').upload(path,f,{contentType:f.type,upsert:false});if(up.error)throw up.error;const url=c.storage.from('team-composition-images').getPublicUrl(path).data.publicUrl;if(!url)throw new Error('Lien public indisponible.');await saveChoice(t,t.teams_published_at?'upload':'image',url,feedback)}catch(e){showFeedback(t,e.message||'Import impossible.',true)}finally{file.value='';busyByTournament.delete(id);if(String(tournament()?.id)===id)renderAdmin();}}}
  function teamCards(){const s=state(),pub=publicContext(),t=tournament(),source=pub||s;if(!source||!t)return'';const ids=new Map();(source.teamPlayers||[]).forEach(x=>{if(!ids.has(String(x.team_id)))ids.set(String(x.team_id),[]);ids.get(String(x.team_id)).push(String(x.player_id))});const players=new Map((source.players||[]).map(p=>[String(p.id),p.name||p.display_name||'Joueur']));return (source.teams||[]).filter(x=>String(x.tournament_id)===String(t.id)).map(team=>'<article class="swecomp-team"><b>'+esc(team.name||'Équipe')+'</b><span>'+esc((ids.get(String(team.id))||[]).map(id=>players.get(id)||'Joueur').join(' · ')||'Composition à venir')+'</span></article>').join('')}
  function renderPublic(){
    // Le visuel JPG/PNG sélectionné remplace le tableau de composition public.
    // Ne pas afficher de second tableau quand le visuel du site est choisi.
    const pub=publicContext(),t=pub?.tournament;
    const old=E('swePublicCompositionVisual');
    const showingImage=!!(t&&t.teams_published_at&&t.composition_display_mode==='image'&&t.composition_image_url);
    const publicView=E('publicView');
    if(publicView){
      publicView.classList.toggle('swecomp-image-only',showingImage);
      // Other presentation modules may render a second list headed
      // "Compositions des équipes"; hide only that standalone card.
      publicView.querySelectorAll('h2,h3').forEach(heading=>{
        if(!heading.textContent.includes('Compositions des équipes'))return;
        const card=heading.closest('.card,.sp-card,section,article');
        if(card&&card.id!=='swePublicCompositionVisual'){
          card.classList.toggle('swecomp-duplicate-roster',showingImage);
        }
      });
    }
    if(!showingImage){
      old?.remove();
      return;
    }
    // The solo registration form is hidden until the visitor chooses a mode.
    // Keep the image in the public entry view, before the registration choices.
    const host=E('publicEntryChoiceCard')||E('publicView');
    if(!host)return;
    let box=old;
    if(!box){
      box=document.createElement('section');
      box.id='swePublicCompositionVisual';
      box.className='swecomp-public';
    }
    box.innerHTML='<h2>⚽ Composition des équipes</h2><img class="swecomp-image" src="'+esc(t.composition_image_url)+'" alt="Affiche des équipes publiée par l’organisateur" loading="eager">';
    if(!box.isConnected)host.insertAdjacentElement('beforebegin',box);
  }
  function apply(){clearTimeout(timer);timer=setTimeout(()=>{css();renderAdmin();renderPublic()},80)}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',apply,{once:true});else apply();['swe:rendered','swe:page-view','swe:dashboard-ready','swe:public-composition-ready'].forEach(e=>document.addEventListener(e,apply));document.addEventListener('change',e=>{if(e.target?.id==='teamCompetitionSelect')setTimeout(apply,100)});window.addEventListener('pageshow',apply);
})();
