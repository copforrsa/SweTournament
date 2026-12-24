/* Public match performance and admin-only per-SWÉ editorial controls. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports){module.exports=api;return;}
 root.SWEPerformancePhrase101=api;
 api.init();
})(typeof globalThis==='undefined'?this:globalThis,function(){
 'use strict';
 const dateLabel=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||''))?String(value).split('-').reverse().join('/'):'';
 const clean=value=>String(value??'').trim();
 const valid=value=>clean(value).length>0&&clean(value).length<=240;
 const publicLine=performance=>performance?.hidden||!clean(performance?.phrase)||!dateLabel(performance?.date)?null:{date:dateLabel(performance.date),phrase:clean(performance.phrase)};
 const metric=(n,one,many)=>Number(n||0)+' '+(Number(n||0)===1?one:many);
 const metrics=p=>[metric(p.games,'match','matchs'),metric(p.goals,'but','buts'),metric(p.assists,'passe décisive','passes décisives'),metric(p.wins,'victoire','victoires'),metric(p.clean_sheets,'match sans but encaissé en équipe','matchs sans but encaissé en équipe')].join(' · ');
 function init(){
  const E=id=>document.getElementById(id);
  const state=()=>{try{return S}catch(_){return null}};
  const admin=s=>!!s?.session?.user?.id&&!!s.workspace?.id&&!s.publicMode&&s.workspace.role==='admin';
  const node=(tag,value,cls)=>{const el=document.createElement(tag);if(value!=null)el.textContent=value;if(cls)el.className=cls;return el};
  const button=(value,action,cls)=>{const el=node('button',value,cls);el.type='button';el.onclick=action;return el};
  let scope='',snapshot=null,requestId=0,dialog=null,queued=false;
  const key=s=>s.session.user.id+'/'+s.workspace.id;
  const live=(d,k)=>dialog===d&&d.isConnected&&admin(state())&&key(state())===k;
  function close(){const d=dialog;dialog=null;if(d){if(d.open)d.close();d.remove()}}
  function schedule(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;attach()})}
  function refresh(s){
   if(!admin(s))return;
   const k=key(s);
   if(scope===k&&snapshot)return;
   scope=k;const call=++requestId;
   snapshot={loading:true};
   sb.rpc('admin_swe_performance_phrases101',{p_workspace:s.workspace.id,p_action:'list'}).then(({data,error})=>{
    if(call!==requestId||!admin(state())||key(state())!==k)return;
    snapshot=error?{error:true}:new Map((Array.isArray(data)?data:[]).map(r=>[String(r.player_id),r.performance]));schedule();
   }).catch(()=>{if(call===requestId){snapshot={error:true};schedule()}});
  }
  function open(p,id,name){
   const s=state();if(!admin(s)||!p?.tournament_id)return;
   close();
   const k=key(s),wid=s.workspace.id;
   const d=node('dialog',null,'swe-perf-dialog101');d.setAttribute('aria-labelledby','swePerfTitle101');dialog=d;d._scope=k;
   const header=node('header');const headline=node('div');
   const h=node('h2','Phrase du dernier SWÉ');h.id='swePerfTitle101';headline.append(h,node('p',name||'Joueur'));
   header.append(headline,button('×',close,'swe-perf-close101'));header.lastChild.setAttribute('aria-label','Fermer');
   const body=node('div',null,'swe-perf-body101'), event=node('p',p.tournament_name+' · '+dateLabel(p.date),'swe-perf-event101');
   const stat=node('p',metrics(p),'swe-perf-metrics101');
   const autoTitle=node('strong','Suggestion automatique');
   const auto=node('blockquote',p.automatic,'swe-perf-auto101');
   const info=node('p','Ta modification sera visible sur les prochaines feuilles d’inscription de ce joueur, jusqu’à son prochain SWÉ joué. Les notes privées ne sont pas publiées.','swe-perf-info101');
   const label=node('label','Phrase publique');label.htmlFor='swePerfText101';
   const input=node('textarea');input.id=label.htmlFor;input.maxLength=240;input.rows=4;input.value=p.phrase||p.automatic||'';
   const count=node('small',null,'swe-perf-count101'),actions=node('div',null,'swe-perf-actions101');
   const status=node('p',p.hidden?'Phrase masquée.':p.edited?'Phrase personnalisée.':'Phrase automatique.','swe-perf-status101');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
   let busy=false;
   const save=button('Enregistrer',()=>submit('save'),'primary'),reset=button('Revenir à la phrase automatique',()=>submit('reset')),hide=button('Masquer la phrase',()=>submit('hide'));
   function controls(){count.textContent=input.value.length+' / 240';input.disabled=busy;save.disabled=busy||!valid(input.value);reset.disabled=busy||!p.edited;hide.disabled=busy||p.hidden}
   async function submit(action){
    if(busy||!live(d,k)||(action==='save'&&!valid(input.value)))return;
    busy=true;status.textContent='Enregistrement…';controls();
    try{
     const {data,error}=await sb.rpc('admin_swe_performance_phrases101',{p_workspace:wid,p_action:action,p_player:id,p_tournament:p.tournament_id,p_phrase:action==='save'?clean(input.value):null});
     if(!live(d,k))return;
     if(error)throw error;
     const row=Array.isArray(data)?data.find(r=>String(r.player_id)===String(id)):null;
     if(!row?.performance)throw Error('Le dernier SWÉ a changé. Recharge les joueurs.');
     p=row.performance;if(snapshot instanceof Map)snapshot.set(String(id),p);else snapshot=null;
     input.value=p.phrase||p.automatic||'';auto.textContent=p.automatic;status.textContent=p.hidden?'Phrase masquée sur les feuilles publiques.':p.edited?'Phrase personnalisée enregistrée.':'Phrase automatique rétablie.';schedule();
    }catch(error){if(live(d,k))status.textContent=error?.message||'Impossible d’enregistrer. Réessaie.'}
    finally{busy=false;if(live(d,k))controls()}
   }
   input.oninput=controls;actions.append(save,reset,hide);
   body.append(event,stat,autoTitle,auto,info,label,input,count,actions,status);d.append(header,body);document.body.append(d);
   d.onclose=()=>{d.remove();if(dialog===d)dialog=null};
   d.showModal();controls();
  }
  function paint(slot,p,id,name){
   const row=snapshot instanceof Map?snapshot.get(String(id)):snapshot;
   if(slot._row===row&&slot._ready===true)return;slot._row=row;slot._ready=true;
   slot.replaceChildren();
   if(snapshot?.loading){slot.append(node('small','Chargement de la performance…'));return}
   if(snapshot?.error){slot.append(button('Performance indisponible · Réessayer',()=>{snapshot=null;schedule()}));return}
   if(!p){slot.append(node('small','Aucun SWÉ joué avec des matchs terminés.'));return}
   const head=node('div',null,'swe-perf-admin-head101');head.append(node('strong','⚽ Dernier SWÉ joué · '+dateLabel(p.date)),node('span',p.hidden?'Masquée':p.edited?'Personnalisée':'Automatique','swe-perf-state101'));
   const phrase=node('p',p.hidden?'Phrase masquée sur la feuille publique.':p.phrase);
   slot.append(head,phrase,node('small',metrics(p)),button('Modifier la phrase',()=>open(p,id,name),'swe-perf-edit101'));
  }
  function attach(){
   const s=state(),view=E('view-players');
   if(!admin(s)||!view?.classList.contains('active')){
    if(dialog)close();if(scope){scope='';snapshot=null;requestId++}
    view?.querySelectorAll('.swe-perf-admin101').forEach(el=>el.remove());return
   }
   if(dialog&&dialog._scope!==key(s))close();
   refresh(s);
   const players=new Map((s.players||[]).map(p=>[String(p.id),p]));
   for(const card of E('playersList')?.querySelectorAll(':scope > .player[data-player-id]')||[]){
    const id=card.dataset.playerId,p=players.get(id);if(!p)continue;
    let slot=card.querySelector(':scope > .swe-perf-admin101');
    if(!slot){slot=node('section',null,'swe-perf-admin101');card.append(slot)}
    paint(slot,snapshot instanceof Map?snapshot.get(id):null,id,p.name);
   }
  }
  const view=E('view-players');if(view)new MutationObserver(schedule).observe(view,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  document.addEventListener('swe:rendered',schedule);document.addEventListener('swe:page-view',()=>{if(!E('view-players')?.classList.contains('active'))close();schedule()});
  window.addEventListener('pageshow',()=>{snapshot=null;schedule()});schedule();
 }
 return {dateLabel,valid,publicLine,metrics,init};
});
