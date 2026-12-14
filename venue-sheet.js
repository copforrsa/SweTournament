(()=>{
'use strict';
const surfaces={synthetic:'Synthétique',asphalt:'Goudron',grass:'Pelouse naturelle'};
async function resize(file){
 const img=await createImageBitmap(file), canvas=document.createElement('canvas');
 const scale=Math.min(1,1600/Math.max(img.width,img.height));
 canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
 canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);img.close();
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.85));
 if(!blob||blob.size>5242880)throw Error('Photo illisible ou trop volumineuse.');
 return blob;
}
function mount(host,client){
 host.innerHTML='<fieldset class="ground"><legend>Le terrain</legend><div class="ground-grid"></div><label>Photos du lieu <span>0 / 5</span><input type="file" multiple accept="image/jpeg,image/png,image/webp"></label><small>Facultatif · JPG, PNG ou WebP. Touche une photo pour la retirer.</small><div class="ground-images"></div><div role="status"></div></fieldset>';
 const box=host.firstChild,grid=box.querySelector('.ground-grid'),input=box.querySelector('input'),gallery=box.querySelector('.ground-images'),status=box.lastChild;
 function question(title,options={yes:'Oui',no:'Non'}){
  const label=document.createElement('label'),select=document.createElement('select');
  label.textContent=title;select.add(new Option('Choisir…',''));
  for(const [k,v] of Object.entries(options))select.add(new Option(v,k));
  select.required=true;label.append(select);grid.append(label);return select;
 }
 const surface=question('Revêtement',surfaces),goals=question('Cages de but'),lights=question('Éclairage de nuit'),kept=question('Pelouse entretenue');
 surface.onchange=()=>{kept.parentElement.hidden=kept.disabled=surface.value!=='grass';kept.value=''};surface.onchange();
 const files=[];
 function count(){box.querySelector('span').textContent=files.length+' / 5';status.textContent=''}
 function reset(){files.splice(0);gallery.replaceChildren();count();surface.value=goals.value=lights.value='';surface.onchange()}
 input.onchange=()=>{
  const batch=Array.from(input.files);input.value='';
  if(batch.length+files.length>5){status.textContent='5 photos maximum. Retire une photo ou sélectionne moins de fichiers.';return}
  if(batch.some(f=>!/^image\/(jpeg|png|webp)$/.test(f.type))){status.textContent='Choisis des images JPG, PNG ou WebP.';return}
  for(const f of batch){
   files.push(f);const btn=document.createElement('button'),img=new Image();
   btn.type='button';btn.setAttribute('aria-label','Retirer '+f.name);
   const url=URL.createObjectURL(f);img.onload=img.onerror=()=>URL.revokeObjectURL(url);img.src=url;
   btn.append(img,'×');gallery.append(btn);
   btn.onclick=()=>{files.splice(files.indexOf(f),1);btn.remove();count()};
  }count();
 };
 async function save(args){
  if(box.disabled)throw Error('Enregistrement en cours.');
  if(!box.reportValidity()||![surface,goals,lights,kept].every(s=>s.reportValidity()))throw Error('Complète la fiche terrain.');
  const paths=[],details={p_surface:surface.value,p_goals:goals.value==='yes',p_lights:lights.value==='yes',p_kept:kept.disabled?null:kept.value==='yes',p_photos:paths};
  box.disabled=true;
  try{
   if(files.length){
    const {data:{user}}=await client.auth.getUser();
    if(!user)throw Error('Reconnecte-toi pour ajouter des photos.');
    for(const f of files){
     status.textContent='Envoi des photos… '+(paths.length+1)+' / '+files.length;
     const path=user.id+'/'+crypto.randomUUID()+'.jpg';
     const {error}=await client.storage.from('swe-grounds').upload(path,await resize(f),{contentType:'image/jpeg'});
     if(error)throw error;paths.push(path);
    }
   }
   const r=await client.rpc('create_community_venue',{...args,...details});
   if(r.error)throw r.error;reset();return r;
  }catch(e){
   if(paths.length)await client.storage.from('swe-grounds').remove(paths).catch(()=>{});
   status.textContent='Enregistrement impossible. Vérifie les photos et réessaie.';throw e;
  }finally{box.disabled=false}
 }
 return {save};
}
function card(x,client){
 const out=document.createElement('span');out.className='ground-info';
 if(!x?.surface)return out;
 for(const t of [surfaces[x.surface],x.goals?'Avec cages':'Sans cages',x.lights?'Éclairé la nuit':'Sans éclairage',x.surface==='grass'&&(x.kept?'Pelouse entretenue':'Pelouse non entretenue')]){
  if(t){const tag=document.createElement('span');tag.textContent=t;out.append(tag)}
 }
 if(x.photos?.length){
  const btn=document.createElement('button'),gallery=document.createElement('span');
  gallery.className='ground-images';btn.type='button';btn.textContent='Voir les photos ('+x.photos.length+')';out.append(btn,gallery);
  btn.onclick=async()=>{
   if(gallery.childElementCount){gallery.replaceChildren();btn.textContent='Voir les photos ('+x.photos.length+')';return}
   btn.disabled=true;
   try{
    const {data,error}=await client.storage.from('swe-grounds').createSignedUrls(x.photos,600);
    if(error||!data?.some(p=>p.signedUrl))throw Error();
    for(const p of data.filter(p=>p.signedUrl)){
     const a=document.createElement('a'),img=new Image();a.target='_blank';a.rel='noopener noreferrer';
     img.src=a.href=p.signedUrl;img.alt='Terrain '+x.name;a.append(img);gallery.append(a);
    }btn.textContent='Masquer les photos';
   }catch{btn.textContent='Photos indisponibles · Réessayer'}finally{btn.disabled=false}
  };
 }
 return out;
}
window.VenueSheet={mount,card};
})();
