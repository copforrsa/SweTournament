const api66='sb_publishable_Kl3HDD4S08YC1EB-cWJKaQ_e9gCbygp';
const main=document.querySelector('main'),title=document.querySelector('h1'),msg=document.querySelector('[role=status]');
async function watch66(){
 if(!document.hidden)try{
 const res=await fetch('https://fbppesfxkvledwjemwsn.supabase.co/rest/v1/rpc/league_watch66',{method:'POST',headers:{apikey:api66,'Content-Type':'application/json'},body:JSON.stringify({key66:location.hash.slice(1)})});
 if(!res.ok)throw Error();
 const data=await res.json();
 main.replaceChildren();
 if(!data){title.textContent='Tirage indisponible';msg.textContent='Ce lien est invalide ou désactivé.';return}
 title.textContent=data.title;
 const names=data.players||[],groups=new Map();
 for(const p of names){const key=p.side||'Inscrits';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p.name)}
 msg.textContent=data.date.split('-').reverse().join('/')+' · '+data.size+'v'+data.size+' · '+(names.some(p=>p.side&&p.side!=='Remplaçants')?'Équipes tirées':'En attente du tirage')+' · '+names.length+' inscrit(s)';
 for(const [name,list] of [...groups].sort(([a],[b])=>a.localeCompare(b))){
 const card=document.createElement('section'),h=document.createElement('h2');h.textContent=name+' · '+list.length;card.append(h);
 for(const n of list){const p=document.createElement('p');p.textContent=n;card.append(p)}
 main.append(card)
 }
 }catch{msg.textContent='Actualisation interrompue. Nouvelle tentative dans quelques secondes.'}
 setTimeout(watch66,8000);
}
watch66();
