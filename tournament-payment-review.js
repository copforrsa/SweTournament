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
      sb.from('tournament_players').select('player_id,registration_status,is_substitute,payment_preference,cooler_choice_cents,manual_paid_at,third_half_participating,third_half_contribution_mode,third_half_pledge_cents,third_half_contribution_item,third_half_extra_items').eq('tournament_id',tournament.id).eq('present',true).eq('registration_status','confirmed'),
      sb.from('stripe_payments').select('player_id,amount_cents').eq('workspace_id',S.workspace.id).eq('tournament_id',tournament.id).eq('kind','tournament_entry').eq('status','paid')
    ]).then(([extras,entries,stripe])=>{
      if(extras.error||entries.error||stripe.error)cache.delete(key);
      return {extras,entries,stripe};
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
          const values={...(entry.payment_preference!=='online'&&!received?{payment_preference:'onsite'}:{}),manual_paid_at:received?null:new Date().toISOString(),manual_paid_by:received?null:userId,manual_paid_collector_name:received?null:'Administrateur'};
          let update=sb.from('tournament_players').update(values).eq('tournament_id',tournament.id).eq('player_id',entry.player_id).eq('present',true).eq('registration_status','confirmed');
          update=entry.payment_preference==null?update.is('payment_preference',null):update.eq('payment_preference',entry.payment_preference);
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
    function show({extras,entries,stripe}){
      if(entries.error||stripe.error){host.replaceChildren(node('p','Impossible de vérifier les règlements. Actualise avant de valider un paiement.','receiptError'),button('Réessayer',reload));return;}
      const stripeByPlayer=new Map();
      for(const row of stripe.data||[])if(!stripeByPlayer.has(row.player_id))stripeByPlayer.set(row.player_id,row);
      const isPaid=entry=>!!entry.manual_paid_at||stripeByPlayer.has(entry.player_id);
      const mode=entry=>entry.payment_preference==='online'||stripeByPlayer.has(entry.player_id)?'online':'onsite';
      const totalFor=entry=>Number((mode(entry)==='onsite'?tournament.onsite_entry_fee_cents:null)??tournament.entry_fee_cents??0)+Number(entry.cooler_choice_cents||0);
      const receivedFor=entry=>stripeByPlayer.has(entry.player_id)?Number(stripeByPlayer.get(entry.player_id).amount_cents):totalFor(entry);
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
      if(!includeEntries||separate.length||extras.error){
        const section=node('section');
        if(!includeEntries){
          section.className='iceReceipts';
          const summary=node('div',undefined,'iceSummary');
          for(const paid of [true,false]){
            const sum=separate.reduce((v,p)=>v+((p.status==='confirmed')===paid?Number(p.cents):0),0)+bundled.reduce((v,p)=>v+(isPaid(p)===paid?Number(p.cooler_choice_cents):0),0);
            const metric=node('div',paid?'Validé':'À encaisser ou vérifier');
            metric.append(node('strong',entries.error||extras.error?'—':money(sum)));
            summary.append(metric);
          }
          section.append(node('h3','Paiements de la glacière'),summary);
        }else {section.className='receiptSection';section.append(node('h3','Glacière · contributions séparées'),node('p','Les contributions incluses dans l’inscription figurent déjà dans les règlements ci-dessus.','receiptHint'));}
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
        for(const entry of includeEntries?[]:bundled){
          const extra=Number(entry.cooler_choice_cents),total=Number((entry.payment_preference==='onsite'?tournament.onsite_entry_fee_cents:null)??entryFee)+extra,validated=isPaid(entry);
          const status=validated?'Validé':entry.payment_preference==='online'?'En attente de validation':'À encaisser sur place';
          const row=!includeEntries?receipt(name(entry.player_id),extra,'Inclus dans le règlement de '+money(total),status,validated):line(name(entry.player_id),money(extra)+' de glacière inclus dans le règlement de '+money(total)+' · '+status);
          if(!validated){row.append(entryAction(entry,total,'Valider le règlement de '+money(total)));if(mode(entry)==='online')row.append(switchToOnsite(entry));}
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
        host.classList.add('receiptDesk');
        const toolbar=node('div',undefined,'receiptToolbar');
        toolbar.append(node('p','Valide uniquement les sommes réellement reçues. Le montant indiqué comprend la glacière si elle est incluse dans l’inscription.','receiptHint'),button('Actualiser',reload,'receiptRefresh'));
        const desk=node('div',undefined,'receiptModes');desk.append(toolbar);
        for(const [which,title] of [['online','Paiements en ligne'],['onsite','Paiements sur place']]){
          const section=node('section',undefined,'receiptSection');section.dataset.receiptMode=which;
          const rows=amounts.filter(p=>mode(p)===which), due=rows.filter(p=>!isPaid(p)), paid=rows.filter(isPaid);
          section.append(node('h3',title));
          const stats=node('div',undefined,'receiptStats');
          for(const [label,arr,amount,cls] of [['À '+(which==='online'?'vérifier':'encaisser'),due,due.reduce((a,p)=>a+totalFor(p),0),'receiptDue'],['Payés',paid,paid.reduce((a,p)=>a+receivedFor(p),0),'receiptPaid']]){
            const stat=node('div',undefined,cls);stat.append(node('span',label+' · '+arr.length),node('strong',money(amount)));stats.append(stat);
          }
          section.append(stats);
          for(const [label,arr,confirmed] of [[which==='online'?'À vérifier':'À encaisser',due,false],['Payés',paid,true]]){
            const group=node('div',undefined,'receiptGroup');group.append(node('h4',label+' ('+arr.length+')'));
            if(!arr.length)group.append(node('p',confirmed?'Aucun règlement confirmé.':'Tout est à jour.','receiptHint'));
            for(const entry of arr){
              const auto=stripeByPlayer.has(entry.player_id),extra=Number(entry.cooler_choice_cents||0),total=confirmed?receivedFor(entry):totalFor(entry);
              const row=node('div',undefined,'receiptRow '+(confirmed?'isPaid':'isDue'));
              const identity=node('div',undefined,'receiptIdentity');identity.append(node('strong',name(entry.player_id)),node('small',(entry.is_substitute?'Remplaçant · ':'')+(extra?'dont '+money(extra)+' de glacière · ':'')+(auto?'Stripe · confirmé automatiquement':entry.payment_preference==null?'Mode non renseigné':which==='online'?'En ligne':'Sur place')));
              const info=node('div',undefined,'receiptAmount');info.append(node('strong',money(total)),node('span',confirmed?'✓ Payé':which==='online'?'À vérifier':'À encaisser',confirmed?'receiptBadge receiptPaid':'receiptBadge receiptDue'));
              row.append(identity,info);
              if(!auto){const actions=node('div',undefined,'receiptActions');actions.append(entryAction(entry,total,confirmed?'Annuler la validation':which==='online'?'✓ Valider le paiement':'✓ Encaisser'));
                if(!confirmed&&which==='online')actions.append(switchToOnsite(entry));row.append(actions);}
              group.append(row);
            }
            section.append(group);
          }
          desk.append(section);
        }
        fragment.prepend(desk);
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
