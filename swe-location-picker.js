/* Shared place selector: explicit search, GPS permission and map pin; no manual coordinates. */
(()=>{
'use strict';
let leafletPromise,roads;
// Base Adresse Nationale 972, extraction 14/12/2026, Licence Ouverte 2.0
// https://adresse.data.gouv.fr/data/ban/adresses/latest/csv/adresses-972.csv.gz
const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function localRoads(){
 if(!roads)roads=fetch('/voies-972.json?v=32').then(r=>r.json()).then(rows=>rows.map(([name,x,y])=>({name,x,y,key:fold(name)}))).catch(()=>{roads=null;return []});
 return roads;
}
async function suggest(q){
 const key=fold(q);
 if(!key||/^\d/.test(key))return [];
 const all=await localRoads(),tokens=key.split(' ');
 const matches=all.filter(r=>r.key.startsWith(key));
 if(matches.length<6)for(const r of all){
  if(!r.key.startsWith(key)&&tokens.every(t=>(' '+r.key).includes(' '+t)))matches.push(r);
  if(matches.length>=6)break;
 }
 return matches.slice(0,6).map(r=>({geometry:{coordinates:[r.x,r.y]},properties:{label:r.name},street:true}));
}
function loadLeaflet(){
 if(window.L?.map)return Promise.resolve(window.L);
 if(leafletPromise)return leafletPromise;
 leafletPromise=new Promise((resolve,reject)=>{
  const css=document.createElement('link');css.rel='stylesheet';css.href='/assets/leaflet/leaflet.css';css.integrity='sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';css.crossOrigin='anonymous';document.head.append(css);
  const script=document.createElement('script');script.src='/assets/leaflet/leaflet.js';script.integrity='sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';script.crossOrigin='anonymous';
  const fail=()=>{script.remove();css.remove();leafletPromise=null;reject(Error('Carte indisponible. Réessaie ou recherche une adresse.'))};
  script.onload=()=>window.L?.map?resolve(window.L):fail();script.onerror=fail;document.head.append(script);
 });return leafletPromise;
}
const valid=(lat,lon)=>Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180;
function features(payload){return (Array.isArray(payload?.features)?payload.features:[]).filter(f=>f.geometry?.type==='Point'&&valid(f.geometry.coordinates?.[1],f.geometry.coordinates?.[0]))}
function label(f){return f?.properties?.label||[f?.properties?.name,f?.properties?.city].filter(Boolean).join(', ')||'Lieu trouvé'}
function martinique(f){const [lon,lat]=f.geometry.coordinates;return lat>=14.3&&lat<=15.0&&lon>=-61.4&&lon<=-60.7}
async function request(path,args,signal){const url=new URL('https://data.geopf.fr/geocodage/'+path);Object.entries(args).forEach(([k,v])=>url.searchParams.set(k,String(v)));const r=await fetch(url.href,{signal});if(!r.ok)throw Error('Service de localisation indisponible.');return features(await r.json())}
// IGN can return HTTP 200 with a blank image outside its coverage.
function visibleTile(img){
 if(!img.naturalWidth)return false;
 try{
  const c=document.createElement('canvas');c.width=c.height=32;
  const ctx=c.getContext('2d');ctx.drawImage(img,0,0,32,32);
  const a=ctx.getImageData(0,0,32,32).data;
  for(let i=0;i<a.length;i+=4)if(a[i+3]>100&&Math.min(a[i],a[i+1],a[i+2])<241&&Math.max(a[i],a[i+1],a[i+2])>12)return true;
  return false;
 }catch{return true}
}
function mount(host,{address,onChange}={}){
 if(!host||!address)throw Error('Module de localisation indisponible.');
 if(host.sweLocationPicker)return host.sweLocationPicker;
 host.classList.add('swe-location-picker');
 host.innerHTML='<div class="swe-location-tools"><button type="button" data-loc-search>Rechercher l’adresse</button><button type="button" data-loc-gps>⌖ Utiliser ma position</button><button type="button" data-loc-map>Choisir sur la carte</button></div><p class="swe-location-note">Touche la carte ou déplace le repère jusqu’à l’entrée du terrain. Tu peux corriger l’adresse sous la carte.</p><div data-loc-results class="swe-location-results" aria-label="Résultats de recherche"></div><div data-loc-mapwrap hidden><div data-loc-canvas class="swe-location-map" aria-label="Carte du point de rendez-vous"></div><button type="button" data-loc-center>Choisir le centre de la carte</button></div><div data-loc-status role="status" aria-live="polite">Aucun point sélectionné.</div><a data-loc-preview target="_blank" rel="noopener noreferrer" hidden>Vérifier sur Google Maps ↗</a>';
 const E=k=>host.querySelector('[data-loc-'+k+']'),status=E('status'),results=E('results'),mapWrap=E('mapwrap');
 const panel=document.createElement('div');
 panel.className='locReview';panel.hidden=true;
 panel.innerHTML='<label>Adresse du rendez-vous<textarea rows="2" maxlength="250"></textarea></label><p>Modifier le texte ne déplace pas le repère.</p><button type="button">Confirmer cette localisation</button><div role="status"></div>';
 host.append(panel);
 const review=panel.querySelector('textarea'),confirm=panel.querySelector('button'),notice=panel.lastChild;
 function pending(){confirm.textContent='Confirmer cette localisation';notice.textContent='';}
 review.oninput=()=>{stopRequest();address.value=review.value;pending()};
 confirm.onclick=()=>{
  if(!point)return;
  if(!review.value.trim()){notice.textContent='Indique une adresse ou une commune.';review.focus();return}
  stopRequest();address.value=review.value.trim();confirm.textContent='✓ Localisation confirmée';
  status.textContent='Localisation confirmée.';notice.textContent='Complète la fiche du terrain puis enregistre le lieu.';
  onChange?.(point);
 };
 let probe=null;
 let point=null,map=null,marker=null,version=0,controller=null,disposed=false,programmatic=false,opening=null;
 let delay;
 function stopRequest(){clearTimeout(delay);controller?.abort();controller=null;version++;return version}
 function begin(){const ticket=stopRequest();controller=new AbortController();return {ticket,signal:controller.signal}}
 function live(ticket){return !disposed&&host.isConnected&&ticket===version}
 function setAddress(value){if(value){programmatic=true;review.value=address.value=value.slice(0,250);programmatic=false}}
 function selected(lat,lon,{name='',addressText='',message='',pan=true}={}){
  if(disposed||!valid(lat,lon))return;
  point={lat,lon};panel.hidden=false;pending();review.value=address.value;if(addressText)setAddress(addressText);
  status.textContent=message||'Point de rendez-vous sélectionné. Vérifie son emplacement sur la carte.';
  const preview=E('preview');preview.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(lat+','+lon);preview.hidden=false;
  if(map){if(!marker)marker=window.L.marker([lat,lon],{draggable:true,title:'Déplacer le point de rendez-vous',icon:window.L.divIcon({className:'locPin37',iconSize:[44,44]})}).addTo(map).on('dragend',()=>{const p=marker.getLatLng();pin(p.lat,p.lng)});else marker.setLatLng([lat,lon]);if(pan)map.setView([lat,lon],Math.max(map.getZoom(),16))}
  onChange?.(point,name);
 }
 function clear(){stopRequest();point=null;panel.hidden=true;review.value="";if(marker&&map){map.removeLayer(marker);marker=null}E('preview').hidden=true;results.replaceChildren();status.textContent='Aucun point sélectionné.';onChange?.(null)}
 async function reverse(lat,lon,ticket,signal){try{const rows=await request('reverse',{lat,lon,index:'address',limit:1},signal);if(live(ticket)&&rows[0])setAddress(label(rows[0]));else if(live(ticket)&&!address.value.trim())status.textContent='Point sélectionné. Indique le nom de la commune ou du lieu dans le champ adresse.'}catch(err){if(live(ticket)&&!address.value.trim())status.textContent='Point sélectionné. Indique la commune dans le champ adresse.'}}
 async function showMap(){
  mapWrap.hidden=false;
  if(map){map.invalidateSize();return map}
  if(opening)return opening;
  opening=(async()=>{try{const L=await loadLeaflet();if(disposed||!host.isConnected)return null;
    map=L.map(E('canvas'),{scrollWheelZoom:false}).setView(point?[point.lat,point.lon]:[14.6415,-61.0242],point?16:11);
    const bar=document.createElement('div'),info=document.createElement('p');
    bar.className='locLayers41';info.setAttribute('role','status');info.hidden=true;
    E('canvas').before(bar,info);
    const layers=[
     ['Plan','GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2','png'],
     ['Vue aérienne','ORTHOIMAGERY.ORTHOPHOTOS','jpeg']
    ];
    let current=null;
    function displayLayer(index){
     if(current){current.off('load');map.removeLayer(current)}
     const [title,layer,format]=layers[index];
     Array.from(bar.children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
     info.hidden=true;
     const opts={minZoom:6,maxZoom:20,maxNativeZoom:18,updateWhenIdle:true,keepBuffer:1,attribution:'© <a href="https://www.ign.fr/" target="_blank" rel="noopener noreferrer">IGN</a> · '+title};
     const wmts='https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER='+layer+'&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILECOL={x}&TILEROW={y}&FORMAT=image/'+format;
     probe=(lat,lon,z,signal)=>new Promise(resolve=>{
      const xy=map.project([lat,lon],z).divideBy(256).floor();
      const img=new Image();img.crossOrigin='anonymous';img.referrerPolicy='no-referrer';
      const timer=setTimeout(()=>finish(false),5500);
      const cancel=()=>finish(false);
      function finish(ok){clearTimeout(timer);signal.removeEventListener('abort',cancel);img.onload=img.onerror=null;resolve(ok)}
      signal.addEventListener('abort',cancel,{once:true});
      img.onload=()=>finish(visibleTile(img));img.onerror=cancel;
      img.src=L.Util.template(wmts,{x:xy.x,y:xy.y,z});
     });
     const tiles=L.tileLayer.wms('https://data.geopf.fr/wms-r',{...opts,version:'1.3.0',uppercase:true,layers:layer,format:'image/jpeg'});
     current=tiles;
     tiles.createTile=function(coords,done){
      const img=document.createElement('img');img.alt='';img.crossOrigin='anonymous';img.referrerPolicy='no-referrer';
      let retry=false,timer;
      function finish(error){img.dataset.valid=error?"no":"yes";clearTimeout(timer);img.onload=img.onerror=null;if(current===tiles&&!disposed&&tiles._map)done(error,img)}
      function fail(){
       clearTimeout(timer);
       if(disposed||current!==tiles||!tiles._map)return;
       if(retry){finish(Error('Tuile indisponible'));return}
       retry=true;timer=setTimeout(fail,12000);
       img.src=L.Util.template(wmts,{x:coords.x,y:coords.y,z:coords.z});
      }
      img.onload=()=>visibleTile(img)?finish(null):fail();img.onerror=fail;
      timer=setTimeout(fail,9000);img.src=this.getTileUrl(coords);
      img.cancel58=()=>{clearTimeout(timer);img.onload=img.onerror=null};
      return img;
     };
     tiles.on('tileunload',e=>e.tile.cancel58?.());
     tiles.on('load',()=>{
      if(disposed||current!==tiles||!tiles.getContainer())return;
      info.hidden=Array.from(tiles.getContainer().querySelectorAll('img')).some(img=>img.dataset.valid==="yes");
      if(!info.hidden)info.textContent=title+' indisponible. Touche à nouveau ce bouton pour réessayer ou utilise la recherche par adresse.';
     });
     tiles.addTo(map);
    }
    layers.forEach(([title],index)=>{
     const btn=document.createElement('button');btn.type='button';btn.textContent=title;
     btn.onclick=()=>displayLayer(index);bar.append(btn);
    });
    displayLayer(0);
    map.on('click',e=>pin(e.latlng.lat,e.latlng.lng));if(point)selected(point.lat,point.lon,{pan:false});requestAnimationFrame(()=>map?.invalidateSize());return map;
  }catch(err){if(!disposed&&host.isConnected){mapWrap.hidden=true;status.textContent=err.message}return null}finally{opening=null}})();return opening;
 }
 function pin(lat,lon){const {ticket,signal}=begin();results.replaceChildren();selected(lat,lon,{pan:false,message:'Repère déplacé. Vérifie l’adresse avant de confirmer.'});if(!address.value.trim())reverse(lat,lon,ticket,signal)}
 E('map').onclick=()=>showMap();
 E('center').onclick=()=>{if(map){const p=map.getCenter();pin(p.lat,p.lng)}};
 E('search').onclick=async()=>{
  const q=address.value.trim();if(q.length===2){address.focus();address.dispatchEvent(new Event('input'));return}if(q.length<2){status.textContent='Indique une adresse, un terrain ou une commune.';address.focus();return}
  clear();const {ticket,signal}=begin();status.textContent='Recherche en cours…';
  try{
   const batches=await Promise.allSettled([request('search',{q,index:'address',limit:8,lat:14.6415,lon:-61.0242},signal),request('search',{q,index:'poi',limit:8,lat:14.6415,lon:-61.0242},signal)]);
   if(!live(ticket))return;
   if(batches.every(x=>x.status==='rejected'))throw Error('Recherche indisponible.');
   const seen=new Set(),rows=batches.flatMap(x=>x.status==='fulfilled'?x.value:[]).filter(martinique).filter(f=>{const key=label(f)+'|'+f.geometry.coordinates.join(',');if(seen.has(key))return false;seen.add(key);return true}).slice(0,8);
   status.textContent=rows.length?'Sélectionne le résultat correspondant à ton lieu.':'Aucun résultat en Martinique. Choisis le point sur la carte.';
   for(const f of rows){const btn=document.createElement('button');btn.type='button';btn.textContent=label(f);btn.onclick=()=>{typed=null;stopRequest();results.replaceChildren();const [lon,lat]=f.geometry.coordinates;selected(lat,lon,{addressText:label(f),message:f.street?'Position approximative de la voie. Déplace le repère sur la carte pour indiquer l’entrée du terrain.':''});showMap()};results.append(btn)}
  }catch(err){if(live(ticket))status.textContent=(err?.message||'Recherche impossible.')+' Tu peux choisir le point sur la carte.'}
 };
 E('gps').onclick=()=>{
  if(!navigator.geolocation){status.textContent='Géolocalisation indisponible. Recherche une adresse ou utilise la carte.';return}
  const {ticket,signal}=begin();status.textContent='Localisation en cours…';results.replaceChildren();
  navigator.geolocation.getCurrentPosition(async({coords})=>{
   if(!live(ticket))return;
   const {latitude:lat,longitude:lon,accuracy}=coords;
   if(!valid(lat,lon)||!martinique({geometry:{coordinates:[lon,lat]}})){
    status.textContent='Position détectée hors de Martinique. La carte reste en place. Recherche une adresse ou place le repère manuellement.';return
   }
   const m=await showMap();if(!live(ticket)||!m||!probe)return;
   status.textContent='Vérification de la carte à ta position…';
   const z=accuracy>3000?11:accuracy>500?13:accuracy>100?15:16;
   let zoom=z;
   if(!await probe(lat,lon,z,signal)){
    if(!live(ticket))return;
    zoom=Math.max(9,z-2);
    if(!await probe(lat,lon,zoom,signal)){
     if(live(ticket))status.textContent='Fond de carte indisponible à cette position. La sélection est conservée. Essaie une adresse ou déplace le repère.';
     return;
    }
   }
   if(!live(ticket))return;
   setAddress('');
   selected(lat,lon,{pan:false,message:accuracy>100?'Position approximative à '+Math.round(accuracy)+' m près. Ajuste le repère.':'Position trouvée. Vérifie le point de rendez-vous.'});
   m.invalidateSize();m.setView([lat,lon],zoom,{animate:false});
   reverse(lat,lon,ticket,signal);
  },()=>{if(live(ticket))status.textContent='Position indisponible ou refusée. Recherche une adresse ou utilise la carte.'},{timeout:12000,enableHighAccuracy:true,maximumAge:0});
 };
 host.prepend(results,status);address.addEventListener('focus',localRoads,{once:true});address.autocomplete='off';
 const guide=document.createElement('details');
 guide.className='install61';
 guide.innerHTML='<summary>Sur PC, la position peut être imprécise. Installer SWÉ sur téléphone</summary><p>Pour repérer l’entrée du terrain, ouvre <a href="https://app.swetournament.fr/">app.swetournament.fr</a> sur ton téléphone, sur place.</p><p><b>Android · Chrome</b><br>Menu ⋮ → Ajouter à l’écran d’accueil → Installer. Confirme l’installation.</p><p><b>iPhone ou iPad · Safari</b><br>Partager → Sur l’écran d’accueil. Active « Ouvrir comme app web » si proposé, puis touche Ajouter.</p><p>Ouvre SWÉ depuis son icône, retrouve « Mes lieux », puis touche « Utiliser ma position » et autorise la localisation précise. Sur PC, tu peux aussi saisir une adresse et déplacer le repère.</p>';
 if(matchMedia('(pointer:fine), (min-width:1000px)').matches)host.prepend(guide);
 let typed=null;
 address.setAttribute('aria-autocomplete','both');
 function discardPreview(){
  if(typed!==null&&address.value===results.firstChild?.textContent)address.value=typed;
  typed=null;
 }
 address.addEventListener('blur',discardPreview);
 address.placeholder='Rue, chemin, quartier…';
 address.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  if(e.key==='Escape'){discardPreview();clear()}
  if(typed!==null&&['Tab','ArrowRight'].includes(e.key)&&results.firstChild){if(e.key==='ArrowRight')e.preventDefault();results.firstChild.click();return}
  if(e.key==='ArrowDown'&&results.firstChild){e.preventDefault();results.firstChild.focus()}
  if(e.key==='Enter'){e.preventDefault();if(point&&!results.firstChild)return;(results.firstChild||E('search')).click()}
 });
 address.addEventListener('input',event=>{
  if(programmatic)return;
  typed=null;clear();const raw=address.value,q=raw.trim();
  if(q.length<2||event.isComposing)return;status.textContent='Recherche en Martinique…';
  delay=setTimeout(async()=>{
   const {ticket,signal}=begin();
   try{
    let rows=await suggest(q);
    if(!live(ticket))return;
    if(!rows.length)try{
     const url=new URL('https://data.geopf.fr/geocodage/completion');
     url.search=new URLSearchParams({text:q,terr:972,maximumResponses:5});
     const data=await (await fetch(url,{signal})).json();
     rows=data.results.filter(r=>r.fulltext&&valid(r.y,r.x)).map(r=>({geometry:{coordinates:[r.x,r.y]},properties:{label:r.fulltext}})).filter(martinique);
    }catch{if(!live(ticket))return}
    if(!rows.length)rows=(await request('search',{q,index:'address',autocomplete:1,limit:10,lat:14.6415,lon:-61.0242},signal)).filter(martinique).slice(0,5);
    if(!live(ticket))return;
    status.textContent=rows[0]?.street?'Base Adresse Nationale · Martinique · 14/12/2026. Vérifie le repère sur la carte.':rows.length?'Choisis une adresse en Martinique.':'Précise la rue ou choisis un point sur la carte.';
    for(const f of rows){
     const btn=document.createElement('button');btn.type='button';btn.textContent=label(f);
     btn.onclick=()=>{typed=null;stopRequest();results.replaceChildren();const [lon,lat]=f.geometry.coordinates;selected(lat,lon,{addressText:label(f),message:f.street?'Position approximative de la voie. Déplace le repère sur la carte pour indiquer l’entrée du terrain.':''});showMap()};
     results.append(btn);
    }
    const first=results.firstChild;
    if(!first||event.inputType?.startsWith('delete')||address.value!==raw||document.activeElement!==address||address.selectionStart!==raw.length)return;
    const full=first.textContent;
    if(rows.length===1&&rows[0].street&&q.length>=5){
     first.click();
     if(full.toLowerCase().startsWith(raw.toLowerCase()))address.setSelectionRange(raw.length,full.length);
    }else if(full.length>raw.length&&full.toLowerCase().startsWith(raw.toLowerCase())){
     typed=raw;address.value=full;address.setSelectionRange(raw.length,full.length);
     status.textContent='Continue à écrire ou choisis une adresse. Entrée valide la première proposition.';
    }
   }catch{if(live(ticket))status.textContent='Suggestions indisponibles. Utilise la carte ou ta position.'}
  },90);
 });
 const api={get:()=>point?{...point}:null,reset:()=>{clear();mapWrap.hidden=true},destroy:()=>{disposed=true;stopRequest();map?.remove();delete host.sweLocationPicker}};
 host.sweLocationPicker=api;return api;
}
window.SWELocationPicker={mount};
})();
