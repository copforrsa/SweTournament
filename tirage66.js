const api66='sb_publishable_Kl3HDD4S08YC1EB-cWJKaQ_e9gCbygp';
const find=s=>document.querySelector(s),main=find('main'),msg=find('[role=status]'),count=find('strong');
let previous='';
function group74(label,players,style=''){
 const section=document.createElement('section'),title=document.createElement('h2'),list=document.createElement('ol');
 section.className=style;
 title.textContent=label+' · '+players.length;
 players.forEach((p,i)=>{
  const li=document.createElement('li'),rank=document.createElement('b');
  rank.textContent=String(i+1).padStart(2,'0');
  li.style.setProperty('--delay',i*75+'ms');
  li.append(rank,document.createTextNode(p.name));list.append(li);
 });
 section.append(title,list);main.append(section);
}
async function watch66(){
 if(!document.hidden)try{
 const res=await fetch('https://fbppesfxkvledwjemwsn.supabase.co/rest/v1/rpc/league_watch66',{method:'POST',headers:{apikey:api66,'Content-Type':'application/json'},body:JSON.stringify({key66:location.hash.slice(1)}) ,signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error();
 const data=await res.json(),snapshot=JSON.stringify(data);
 if(snapshot!==previous){
 main.replaceChildren();count.hidden=true;
 if(!data){
  find('h1').textContent='Tirage indisponible';find('#when').textContent='';msg.textContent='Ce lien est invalide ou désactivé.';find('footer').textContent='';
 }else{
 const all=data.players||[],queue=all.filter(p=>p.side==='Liste d’attente'),players=all.filter(p=>p.side!=='Liste d’attente');
 const size=data.size||5,drawn=players.some(p=>p.side&&p.side!=='Remplaçants');
 find('h1').textContent=data.title;
 find('#when').textContent=size+'v'+size+'  ·  '+new Date(data.date+'T12:00:00').toLocaleDateString('fr-FR',{dateStyle:'full'})+'  ·  '+(data.time||'').slice(0,5);
 msg.textContent=drawn?'● Équipes tirées':players.length>=size*2?'● En attente du lancement':'● Inscriptions en cours';
 count.hidden=false;count.textContent=players.length+' / '+(data.capacity||2*size)+' confirmés';
 find('footer').textContent=drawn?'Les compositions sont actualisées en cas de remplacement.':'Les équipes s’affichent automatiquement dès que l’admin lance le tirage.';
 if(drawn){
  for(const name of [...new Set(players.map(p=>p.side))].sort())group74(name||'À affecter',players.filter(p=>p.side===name));
 }else group74('Joueurs confirmés',players,'wide');
 if(queue.length)group74('Liste d’attente',queue,'wide queue');
 }
 previous=snapshot;
 }
 }catch{previous='';msg.textContent='Direct interrompu · reconnexion en cours…'}
 setTimeout(watch66,5000);
}
watch66();
