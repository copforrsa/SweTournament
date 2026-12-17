(()=>{
const modes={
 public:['Accès libre','Public','Inscription immédiate, même sans compte.','#006349','#e0f6ea','M12 2a10 10 0 1 0 .01 0M2 12h20M12 2Q3 12 12 22Q21 12 12 2'],
 manual:['Sur demande','Public','Tu acceptes ou refuses chaque demande.','#1555b2','#e5efff','M3 5h11v15H3zM6 3h5v4H6zM10 14l4 4 8-9'],
 private:['Sur invitation','Privé','Seuls les joueurs que tu invites peuvent répondre.','#7042aa','#f1e8ff','M4 10h16v11H4zM7 10V7a5 5 0 0 1 10 0v3M12 14v3'],
 link:['Par lien','Privé','Toute personne qui reçoit le lien peut jouer.','#9b4700','#fff0d6','M10 7l3-3a5 5 0 0 1 7 7l-3 3M7 10l-3 3a5 5 0 0 0 7 7l3-3M8 16l8-8']
};
const mode=x=>x.key78?'link':x.visibility==='private'?'private':x.moderation_mode==='manual'?'manual':'public';
const label=k=>modes[k][1]+' · '+modes[k][0];
const url=(id,key)=>location.origin+'/swe-public.html?swe='+encodeURIComponent(id)+(key?'#invite='+encodeURIComponent(key):'');
const cards=()=>Object.entries(modes).map(([k,[name,type,hint,color,bg,path]])=>'<button type="button" data-simple-vis="'+k+'" style="--tone:'+color+';--wash:'+bg+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg><span><b>'+type+' · '+name+'</b><small>'+hint+'</small></span><i aria-hidden="true"></i></button>').join('');
const hint=k=>({public:'Visible dans les matchs à rejoindre. Les places sont attribuées par ordre d’inscription.',manual:'Visible dans les matchs à rejoindre. Les joueurs se connectent pour demander une place.',private:'Invisible dans les recherches. Ajoute les joueurs par ID SWÉ, téléphone ou e-mail.',link:'Invisible dans les recherches. Le lien peut être transféré et tu peux le désactiver à tout moment.'})[k];
function manage(x){
 if(x.status!=='open'||Date.parse(x.start_at)<=Date.now())return '';
 return '<div class="manage78" data-id="'+x.id+'"><label>Accès au match<select aria-label="Mode d’accès">'+Object.keys(modes).map(k=>'<option value="'+k+'" '+(k===mode(x)?'selected':'')+'>'+label(k)+'</option>').join('')+'</select></label>'+(x.key78?'<button type="button" data-key78="copy">Copier le lien privé</button><button type="button" data-key78="link">Renouveler</button><button type="button" data-key78="private">Désactiver</button>':'')+'<small role="status">'+(x.queue78?x.queue78+' en attente':'')+'</small></div>';
}
async function handle(e){
 const el=e.target.closest('.manage78');if(!el)return;
 const select=el.querySelector('select'),key=e.type==='change'?select.value:e.target.closest('[data-key78]')?.dataset.key78;
 if(!key||el.inert)return;
 const msg=el.querySelector('small'),id=el.dataset.id;
 if(key==='copy'){
  const result=await sb.rpc('get_my_community_swes_v2'),x=result.data?.created?.find(a=>a.id===id);
  if(!x?.key78){msg.textContent='Lien indisponible. Actualise la page.';return}
  try{await navigator.clipboard.writeText(url(id,x.key78));msg.textContent='Lien privé copié ✓'}catch{prompt('Copie ton lien privé',url(id,x.key78))}
  return;
 }
 const previous=select.querySelector('[selected]').value;
 if(!confirm(label(key)+' — '+hint(key)+(previous==='link'?' L’ancien lien privé sera révoqué.':'')+' Les inscriptions existantes sont conservées.')){select.value=previous;return}
 el.inert=true;
 try{
  const {error}=await sb.rpc('mode78',{sid78:id,mode78:key});if(error)throw error;
  location.reload();
 }catch(err){msg.textContent=err.message;select.value=previous;el.inert=false}
}
document.addEventListener('change',handle);document.addEventListener('click',handle);
window.access78={modes,mode,label,url,cards,hint,manage};
})();
