/* Public roster phrases: stable for an entire week, advance on each new week. */
(function(root,factory){
  const rotation=factory();
  if(typeof module==='object'&&module.exports)module.exports=rotation;
  else root.SWEPlayerPhraseRotation=rotation;
})(typeof globalThis==='undefined'?this:globalThis,function(){
  'use strict';
  const fallback=[
    "An sèl bagay pou fè : jwé ansanm épi pran plézi nou !",
    "Dimanch, sé balon-an ki ka ba nou balan. Annou jwé !",
    "Tèren-an paré, konpayèl-la paré : annou fè bèl jwèt !",
    "An bon pas pé chanjé tout an match. Fè ékip-la palé !",
    "Pa bizwen pwomès, sé pyé nou ki kay palé anlè tèren-an !",
    "Bon jwèt, respé épi bon lèspri : sé sa SWÉ yé.",
    "Balon-an won, istwa match-la poko ékri !",
    "Randevou-a pwan : sé pi bèl jwèt ékip-la ki ké genyen !"
  ];
  const canonical=s=>String(s||'').trim().normalize('NFC').toLocaleLowerCase('fr');
  function distinct(lines,portrait){
    const seen=new Set([canonical(portrait)]);
    return (Array.isArray(lines)?lines:[]).filter(s=>{
      const key=canonical(s);
      if(!key||seen.has(key))return false;
      seen.add(key);return true;
    }).map(s=>String(s).trim());
  }
  function week(date){
    const str=String(date||'').slice(0,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(str))return 0;
    const time=Date.parse(str+'T00:00:00Z');
    if(!Number.isFinite(time))return 0;
    // 1970-01-04 was a Sunday; no device time zone or clock involved.
    return Math.floor((time-3*86400000)/604800000);
  }
  function hash(value){
    let h=2166136261;
    for(const c of String(value||''))h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;
    return h;
  }
  function select({date,playerId,personal,portrait}={}){
    let pool=distinct(personal,portrait);
    if(pool.length<2)pool=distinct([...pool,...fallback],portrait);
    const i=((hash(playerId)+week(date))%pool.length+pool.length)%pool.length;
    return pool[i]||'';
  }
  return {select,week,distinct};
});
