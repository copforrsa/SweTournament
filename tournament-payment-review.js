/* Receipts for the tournament desk and the Glacière admin tab. */
(()=>{
  'use strict';
  const cache=new Map();
  const money=cents=>(Number(cents)/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
  function node(tag,text,className){
    const el=document.createElement(tag);
    if(text!==undefined)el.textContent=text;
    if(className)el.className=className;
    return el;
  }
  function button(label,action,className){
    const el=node('button',label,className);el.type='button';el.onclick=()=>action(el);return el;
  }
  function line(name,detail){
    const row=node('div',undefined,'row');
    row.style.cssText='padding:9px 0;gap:8px;border-bottom:1px solid #ddd;flex-wrap:wrap';
    const label=node('div');label.style.cssText='flex:1;min-width:12em';
    label.append(node('b',name));const status=node('small',detail);status.style.display='block';label.append(status);row.append(label);
    return row;
  }
  function read(tournament,key){
    const saved=cache.get(key);
    if(saved&&(saved.pending||Date.now()-saved.time<20000))return saved.promise;
    const request={pending:true,time:Date.now()};
    cache.set(key,request);
    request.promise=Promise.all([
      sb.rpc('admin_cooler_extras',{p_tournament_id:tournament.id}),
      sb.from('tournament_players').select('player_id,payment_preference,cooler_choice_cents,manual_paid_at,third_half_participating,third_half_contribution_mode,third_half_pledge_cents,third_half_contribution_item,third_half_extra_items').eq('tournament_id',tournament.id).eq('present',true)
    ]).then(([extras,entries])=>{
      if(extras.error||entries.error)cache.delete(key);
      return {extras,entries};
    }).catch(error=>{cache.delete(key);throw error;}).finally(()=>{request.pending=false;});
    return request.promise;
  }
  function mount(host,tournament,includeEntries){
    host.dataset.tournamentPaymentReview=tournament.id;
    const scope=S.workspace?.id,userId=S.session?.user?.id;
    const key=JSON.stringify([scope,userId,tournament.id]);
    let sequence=0;
    const active=()=>host.isConnected&&!!host.closest('.view.active')&&S.workspace?.id===scope&&S.session?.user?.id===userId&&isAdmin();
    const name=id=>S.players.find(p=>p.id===id)?.name||'Joueur';
    function reload(){
      cache.delete(key);
      for(const el of document.querySelectorAll('.view.active [data-tournament-payment-review]')){
        if(el.dataset.tournamentPaymentReview===tournament.id)el.sweRefreshPayments?.();
      }
    }
    async function review(btn,question,write){
      if(btn.disabled||!active()||!confirm(question))return;
      btn.disabled=true;
      try{
        const {error}=await write();if(error)throw error;
        reload();document.dispatchEvent(new Event('swe:overview-update'));
      }catch(error){btn.disabled=false;toast(error.message||'Vérification impossible. Actualise la liste.');}
    }
    function entryAction(entry,total,label){
      const received=entry.manual_paid_at!=null;
      return button(label,btn=>review(btn,received?'Annuler la validation du règlement de '+name(entry.player_id)+' ?':
        'Confirmer la réception de '+money(total)+' pour '+name(entry.player_id)+' ?',
        async()=>{
          const values={manual_paid_at:received?null:new Date().toISOString(),manual_paid_by:received?null:userId,manual_paid_collector_name:received?null:'Administrateur'};
          let update=sb.from('tournament_players').update(values).eq('tournament_id',tournament.id).eq('player_id',entry.player_id).eq('present',true).eq('payment_preference','online');
          update=entry.cooler_choice_cents==null?update.is('cooler_choice_cents',null):update.eq('cooler_choice_cents',entry.cooler_choice_cents);
          update=received?update.eq('manual_paid_at',entry.manual_paid_at):update.is('manual_paid_at',null);
          return update.select('player_id').single();
        }),received?'danger':'primary');
    }
    function switchToOnsite(entry){
      const onsite=Number(tournament.onsite_entry_fee_cents??tournament.entry_fee_cents??0)+Number(entry.cooler_choice_cents||0);
      return button('Virement non reçu · Passer en Payé SP',btn=>review(btn,
        'Passer '+name(entry.player_id)+' en Payé SP ? '+money(onsite)+' seront à encaisser sur place.',
        ()=>sb.rpc('admin_entry_transfer_to_onsite',{p_tournament_id:tournament.id,p_player_id:entry.player_id,p_expected_cooler_cents:entry.cooler_choice_cents??null})));
    }
    function show({extras,entries}){
      const fragment=document.createDocumentFragment();
      if(!includeEntries)host.classList.add('iceDesk');
      function receipt(player,cents,detail,status,validated){
        const row=line(player,detail);
        row.append(node('strong',money(cents),'iceMoney'),node('span',status,validated?'icePaid':'iceDue'));
        return row;
      }
      const amounts=entries.data||[],separate=extras.data||[];
      if(!includeEntries&&!entries.error){
        const labels={cooler:'Glacière',ice:'Glaçons',beer:'Bières',beers:'Bières',beers_3:'3 bières',beers_5:'5 bières',beers_6:'6 bières',beers_12:'12 bières',soft_drinks:'Boissons sans alcool',ti_punch:'Ti-punch',fruits:'Fruits',cups:'Gobelets',snacks:'Amuse-gueules',other:'Autre apport'};
        const contributions=[];
        for(const p of amounts){
          const items=[p.third_half_contribution_item,...(p.third_half_extra_items||[])].filter(Boolean).map(k=>labels[k]||k);
          if(p.third_half_pledge_cents>0)items.push('Promesse de '+money(p.third_half_pledge_cents));
          if(!items.length&&p.third_half_participating&&!Number(p.cooler_choice_cents)&&!separate.some(x=>x.player_id===p.player_id))items.push('Participation déclarée');
          if(items.length)contributions.push(line(name(p.player_id),items.join(' · ')));
        }
        const supplies=node('section',undefined,'iceSupplies');
        supplies.append(node('h3','Apports et engagements ('+contributions.length+')'),...contributions);
        fragment.append(supplies);
        if(!contributions.length)supplies.append(node('p','Aucun apport en nature ni engagement complémentaire.'));
      }
      const bundled=amounts.filter(p=>Number(p.cooler_choice_cents)>0);
      if(tournament.third_half_active||!includeEntries||bundled.length||separate.length||extras.error){
        const section=node('section');
        if(!includeEntries){
          section.className='iceReceipts';
          const summary=node('div',undefined,'iceSummary');
          for(const paid of [true,false]){
            const sum=separate.reduce((v,p)=>v+((p.status==='confirmed')===paid?Number(p.cents):0),0)+bundled.reduce((v,p)=>v+(!!p.manual_paid_at===paid?Number(p.cooler_choice_cents):0),0);
            const metric=node('div',paid?'Validé':'À encaisser ou vérifier');
            metric.append(node('strong',entries.error||extras.error?'—':money(sum)));
            summary.append(metric);
          }
          section.append(node('h3','Paiements de la glacière'),summary);
        }else section.append(node('h3','🧊 Paiements de la glacière'));
        section.append(button('Actualiser les paiements',reload));
        const awaiting=[],paid=[];
        for(const extra of separate){
          const validated=extra.status==='confirmed';
          const row=!includeEntries?receipt(name(extra.player_id),extra.cents,'Glacière seule',validated?'Validé':'À vérifier',validated):line(name(extra.player_id),money(extra.cents)+' · Glacière seule · '+(validated?'Validé':'En attente de validation'));
          if(!validated){
            for(const [accept,label] of [[true,'Valider '+money(extra.cents)],[false,'Écarter']]){
              row.append(button(label,btn=>review(btn,(accept?'Confirmer la réception de ':'Écarter la déclaration de ')+money(extra.cents)+' pour '+name(extra.player_id)+' ?',
                ()=>sb.rpc('review_cooler_extra',{p_id:extra.id,p_confirm:accept})),accept?'primary':''));
            }
          }
          (validated?paid:awaiting).push(row);
        }
        const entryFee=Number(tournament.entry_fee_cents||0);
        for(const entry of bundled){
          const extra=Number(entry.cooler_choice_cents),total=Number((entry.payment_preference==='onsite'?tournament.onsite_entry_fee_cents:null)??entryFee)+extra,validated=!!entry.manual_paid_at;
          const status=validated?'Validé':entry.payment_preference==='online'?'En attente de validation':'À encaisser sur place';
          const row=!includeEntries?receipt(name(entry.player_id),extra,'Inclus dans le règlement de '+money(total),status,validated):line(name(entry.player_id),money(extra)+' de glacière inclus dans le règlement de '+money(total)+' · '+status);
          if(!validated&&entry.payment_preference==='online')row.append(entryAction(entry,total,'Valider le règlement de '+money(total)),switchToOnsite(entry));
          (validated?paid:awaiting).push(row);
        }
        if(extras.error)section.append(node('p','Contributions séparées indisponibles. '+extras.error.message));
        if(entries.error)section.append(node('p','Règlements avec inscription indisponibles. '+entries.error.message));
        if(awaiting.length)section.append(...awaiting);
        else if(!extras.error&&!entries.error)section.append(node('p','Aucun paiement de glacière en attente.'));
        if(paid.length){
          const details=node('details');details.append(node('summary','Paiements validés ('+paid.length+')'),...paid);section.append(details);
        }
        fragment.append(section);
      }
      if(includeEntries){
        const section=node('section');section.append(node('h3','💳 Validation des paiements en ligne'),node('p','Les règlements sur place sont pointés par l’agent sur la feuille de suivi.','muted'));
        if(entries.error)section.append(node('p',entries.error.message));
        for(const entry of amounts){
          const extra=Number(entry.cooler_choice_cents||0),total=Number((entry.payment_preference==='onsite'?tournament.onsite_entry_fee_cents:null)??tournament.entry_fee_cents??0)+extra;
          const mode=entry.payment_preference==='online'?'En ligne':entry.payment_preference==='onsite'?(entry.manual_paid_at?'Payé SP · Encaissé':'Payé SP · À encaisser sur place'):'Non renseigné';
          const row=line(name(entry.player_id),mode+' · '+money(total)+(extra?' dont '+money(extra)+' de glacière':''));
          if(entry.payment_preference==='online')row.append(entryAction(entry,total,entry.manual_paid_at?'↩ Annuler payé':'✓ Valider payé'));
          if(entry.payment_preference==='online'&&!entry.manual_paid_at)row.append(switchToOnsite(entry));
          section.append(row);
        }
        if(!entries.error&&!amounts.length)section.append(node('p','Aucun inscrit.'));
        fragment.append(section);
      }
      host.replaceChildren(fragment);
    }
    host.sweRefreshPayments=async()=>{
      if(!active())return;
      const id=++sequence;
      try{
        const result=await read(tournament,key);
        if(id===sequence&&active())show(result);
      }catch(error){
        if(id===sequence&&active())host.replaceChildren(node('p',error.message||'Paiements indisponibles.'),button('Réessayer',reload));
      }
    };
    queueMicrotask(host.sweRefreshPayments);
  }
  document.addEventListener('swe:page-view',()=>{
    for(const el of document.querySelectorAll('.view.active [data-tournament-payment-review]'))el.sweRefreshPayments?.();
  });
  window.sweMountTournamentPaymentReview=mount;
})();
