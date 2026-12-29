(()=>{
'use strict';
if(window.__SWE_SIMPLE_PAGE_4351)return;window.__SWE_SIMPLE_PAGE_4351=true;
const E=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]));
const state=()=>{try{return typeof S!=='undefined'?S:null}catch(_){return null}};
const api=()=>{try{return typeof sb!=='undefined'?sb:null}catch(_){return null}};
let venues={complexes:[],venues:[]},mine={created:[],participations:[]},thirdIncluded=false,visibility='public',capacity=10,loading=false,staged=[],organizerTools={allowed:false,catalog:[],members:[]};
const DRAFT_KEY='swe-simple-draft-v4351';
function money(c){return (Number(c||0)/100).toLocaleString('fr-FR',{minimumFractionDigits:0,maximumFractionDigits:2})+' €'}
function toastMsg(t){try{if(typeof toast==='function')return toast(t)}catch(_){ }const x=E('toast');if(x){x.textContent=t;x.style.display='block';setTimeout(()=>x.style.display='none',3000)}}
function tomorrow(){const d=new Date();d.setDate(d.getDate()+1);return d.toISOString().slice(0,10)}
function workspaceId(){return state()?.workspace?.id||null}
function avatarHtml(x,cls=''){const url=x?.avatar_url||'';return url?'<img class="swe4351-avatar '+cls+'" src="'+esc(url)+'" alt="">':'<span class="swe4351-avatar '+cls+'">'+esc((x?.display_name||'?').slice(0,1).toUpperCase())+'</span>'}
function css(){if(E('swe4351Css'))return;const s=document.createElement('style');s.id='swe4351Css';s.textContent=`
html[data-simple-swe-premium="1"] body{background:#eef4fb!important}html[data-simple-swe-premium="1"] .tabs,html[data-simple-swe-premium="1"] .top{display:none!important}html[data-simple-swe-premium="1"] .app{max-width:none!important;padding:0 0 80px!important;margin:0!important}html[data-simple-swe-premium="1"] #view-simple-swe{display:block!important}
#simpleSweTab{display:flex!important}#simpleSweTab:before{content:'⚽'!important}
#view-simple-swe{max-width:none!important;margin:0!important;padding:0!important;color:#0b2347}.swe4351-sitebar{height:68px;background:#071f45;color:#fff;display:flex;align-items:center;gap:26px;padding:0 max(22px,calc((100vw - 1320px)/2));position:sticky;top:0;z-index:60;box-shadow:0 6px 24px rgba(3,19,47,.18)}.swe4351-brand{display:flex;align-items:center;gap:10px;font-weight:950;letter-spacing:.02em;white-space:nowrap}.swe4351-brand img{width:38px;height:38px;border-radius:50%;object-fit:cover}.swe4351-brand span{line-height:1.05}.swe4351-nav{display:flex;gap:8px;align-items:center;flex:1}.swe4351-nav button{background:transparent!important;border:0!important;color:#dce9f9!important;min-height:38px!important;padding:8px 11px!important;font-size:13px!important}.swe4351-nav button:hover{background:rgba(255,255,255,.08)!important}.swe4351-nav .grow{margin-left:auto}.swe4351-account{display:flex;align-items:center;gap:8px;color:#fff;font-weight:800;font-size:13px}
.swe4351-hero{position:relative;overflow:hidden;background:radial-gradient(circle at 72% 24%,rgba(255,214,88,.28),transparent 20%),radial-gradient(circle at 66% 8%,rgba(255,255,255,.22),transparent 18%),linear-gradient(115deg,#061b3c 0%,#0d356f 48%,#123e75 100%);color:#fff;padding:30px max(22px,calc((100vw - 1320px)/2)) 34px;min-height:310px}.swe4351-hero:before{content:'';position:absolute;inset:0;background:repeating-radial-gradient(ellipse at 70% 130%,rgba(255,255,255,.055) 0 1px,transparent 1px 28px);opacity:.7;pointer-events:none}.swe4351-hero:after{content:'10';position:absolute;right:max(5vw,90px);bottom:-64px;font-size:285px;line-height:1;font-weight:1000;color:rgba(255,255,255,.06);letter-spacing:-.08em;transform:skewX(-7deg)}.swe4351-breadcrumb{font-size:12px;color:#bdd0e9;margin-bottom:14px;position:relative;z-index:2}.swe4351-free{display:inline-flex;border:1px solid #f4c84e;background:rgba(7,31,69,.45);color:#fff6cc;border-radius:999px;padding:5px 10px;font-size:11px;font-weight:950;letter-spacing:.05em}.swe4351-hero h1{font-size:45px;line-height:1.02;margin:10px 0 8px;max-width:770px;letter-spacing:-.035em;position:relative;z-index:2}.swe4351-gold{color:#f0bd35}.swe4351-hero p{max-width:760px;margin:0;color:#dbe8f7;font-size:16px;line-height:1.55;position:relative;z-index:2}.swe4351-visibility{display:grid;grid-template-columns:1fr 1fr;gap:12px;max-width:820px;margin-top:18px;position:relative;z-index:2}.swe4351-choice{position:relative;text-align:left;display:grid;grid-template-columns:48px 1fr;gap:12px;align-items:center;background:rgba(255,255,255,.96)!important;color:#102b55!important;border:2px solid transparent!important;border-radius:17px!important;padding:13px 15px!important;box-shadow:0 10px 26px rgba(0,0,0,.16);min-height:86px!important}.swe4351-choice .ico{width:42px;height:42px;border-radius:12px;background:#edf4ff;display:grid;place-items:center;font-size:22px}.swe4351-choice b{display:block;font-size:15px}.swe4351-choice small{display:block;color:#657b96;font-weight:650;margin-top:3px;line-height:1.35}.swe4351-choice.active{border-color:#147df3!important;box-shadow:0 0 0 4px rgba(20,125,243,.14),0 14px 30px rgba(0,0,0,.18)}.swe4351-choice.active:after{content:'✓';position:absolute;right:12px;top:12px;width:23px;height:23px;border-radius:50%;background:#147df3;color:#fff;display:grid;place-items:center;font-weight:950}
.swe4351-wrap{max-width:1320px;margin:-14px auto 0;padding:0 22px 50px;position:relative;z-index:5}.swe4351-columns{display:grid;grid-template-columns:minmax(0,1.95fr) minmax(310px,.85fr);gap:18px;align-items:start}.swe4351-card{background:#fff;border:1px solid #d9e5f3;border-radius:20px;box-shadow:0 10px 32px rgba(11,43,84,.08);padding:20px;margin-bottom:14px}.swe4351-section-title{display:flex;align-items:center;gap:10px;margin:0;font-size:18px;color:#0b2b54;letter-spacing:-.01em}.swe4351-stepnum{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:#e9f3ff;color:#0d71d9;font-weight:950}.swe4351-section-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px}.swe4351-muted{font-size:12px;color:#71839a}.swe4351-grid3{display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:11px}.swe4351-grid4{display:grid;grid-template-columns:1.2fr 1fr .8fr 1fr;gap:11px;margin-top:11px}.swe4351-card label{display:block;font-size:12px;color:#60758e;font-weight:800}.swe4351-card input,.swe4351-card select{margin-top:6px;min-height:46px;border-radius:11px;border:1px solid #d6e2ee;background:#fff;color:#17314f;padding:10px 12px;box-shadow:none}.swe4351-card input:focus,.swe4351-card select:focus{outline:3px solid rgba(29,116,224,.12);border-color:#6fa9ef}.swe4351-caprow{display:flex;gap:8px;margin-top:10px}.swe4351-cap{min-width:64px!important;min-height:38px!important;border-radius:999px!important;background:#f4f8fc!important;border:1px solid #d8e5f1!important;color:#23405f!important;padding:6px 14px!important}.swe4351-cap.active{background:#0e72df!important;border-color:#0e72df!important;color:#fff!important}.swe4351-info-grid{display:grid;grid-template-columns:1fr 1fr;gap:11px;margin-top:12px}.swe4351-infobox{border-radius:14px;padding:13px;background:#f4f8fd;border:1px solid #e1eaf4}.swe4351-infobox.gold{background:#fff8e5;border-color:#efd98f}.swe4351-infobox.blue{background:#eef7ff;border-color:#cfe6fb}.swe4351-infobox b{color:#0c3e78}.swe4351-tariff strong{font-size:16px;color:#7e5700}.swe4351-invitebar{display:grid;grid-template-columns:1fr auto;gap:9px}.swe4351-invitebar button{min-height:46px!important;background:#0e72df!important;color:#fff!important}.swe4351-chipbox{display:flex;gap:8px;flex-wrap:wrap;margin-top:11px}.swe4351-chip{display:inline-flex;align-items:center;gap:7px;background:#f4f8fc;border:1px solid #d9e5ef;border-radius:999px;padding:6px 9px;font-size:12px;font-weight:800;color:#24415f}.swe4351-chip button{background:transparent!important;border:0!important;min-height:22px!important;padding:0 2px!important;color:#6d7c8d!important}.swe4351-note{margin-top:10px;border-radius:11px;background:#eaf5ff;color:#0d5ca7;border:1px solid #cae6ff;padding:10px 12px;font-size:12px;font-weight:800}.swe4351-avatar{width:30px;height:30px;border-radius:50%;object-fit:cover;background:#0b2b54;color:#fff;display:inline-grid;place-items:center;font-weight:950;flex:0 0 auto}.swe4351-tools-tag{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:5px 9px;background:#fff3c9;color:#7d5700;font-size:10px;font-weight:950;margin-left:4px}.swe4351-search{display:grid;grid-template-columns:1fr auto;gap:8px;margin-bottom:10px}.swe4351-publicgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}.swe4351-playercard{display:grid;grid-template-columns:auto 1fr auto;gap:9px;align-items:center;border:1px solid #dde7f1;border-radius:14px;padding:10px;background:#fff}.swe4351-playercard .name{font-weight:900;color:#12345e;font-size:12px}.swe4351-playercard .meta{font-size:10px;color:#728296;margin-top:2px;line-height:1.45}.swe4351-playercard button{min-height:34px!important;padding:6px 9px!important;border-radius:9px!important;background:#087be5!important;color:#fff!important;font-size:11px!important}.swe4351-groupgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.swe4351-member{border:1px solid #dde7f1;border-radius:13px;padding:9px;display:flex;align-items:center;gap:8px;background:#fff}.swe4351-member .grow{flex:1;min-width:0}.swe4351-member .name{font-size:11px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.swe4351-member button{min-height:32px!important;padding:5px 7px!important;font-size:10px!important;background:#edf6ff!important;color:#0c67bd!important;border:1px solid #c7e2fb!important}.swe4351-locked{padding:16px;border-radius:15px;background:linear-gradient(135deg,#fff7db,#fffdf5);border:1px solid #edd485;color:#684d0d}.swe4351-locked b{color:#6c4d00}.swe4351-summary{position:sticky;top:82px}.swe4351-summary-list{background:#f7fafe;border-radius:14px;padding:5px 13px;margin:12px 0}.swe4351-summary-row{display:grid;grid-template-columns:1fr 1.15fr;gap:10px;padding:10px 0;border-bottom:1px solid #e5edf6;font-size:12px}.swe4351-summary-row:last-child{border-bottom:0}.swe4351-summary-row span{color:#71839a}.swe4351-summary-row b{color:#183657}.swe4351-autonote{padding:12px;border-radius:13px;background:#eaf5ff;border:1px solid #bfe0ff;color:#0b63bb;font-size:12px;font-weight:900;line-height:1.5}.swe4351-team-panel{margin-top:12px;border-top:1px solid #dde9f8;padding-top:10px}.swe4351-team-panel>button{min-height:42px!important;background:#edf5ff!important;color:#125cab!important;font-weight:800}.swe4351-team-lists{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.swe4351-team{padding:10px;background:#f5f9ff;border:1px solid #d9e7fa;border-radius:12px;min-width:0}.swe4351-team ol{margin:7px 0 0;padding-left:20px;font-size:12px;overflow-wrap:anywhere}.swe4351-team li{margin:3px 0}.swe4351-team small{color:#58718d}@media(max-width:420px){.swe4351-team-lists{grid-template-columns:1fr}}@media(max-width:900px){html[data-simple-swe-premium="1"] #swe4351CreatePrimary{position:static!important;width:100%!important;white-space:normal!important;height:auto!important}html[data-simple-swe-premium="1"] .swe4351-wrap{padding-bottom:calc(30px + env(safe-area-inset-bottom))!important}}.swe4351-share-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.swe4351-share-actions button{flex:1 1 145px;min-height:44px!important;display:flex;align-items:center;justify-content:center;gap:8px}.swe4351-share-actions .swe-share-icon{flex:0 0 21px;width:21px;height:21px}.swe4351-share-actions .swe-share-whatsapp{background:#087744!important;color:#fff!important}.swe4351-share-actions .swe-share-telegram{background:#0876a7!important;color:#fff!important}.swe4351-share-actions .swe-share-signal{background:#315ecb!important;color:#fff!important}.swe4351-share-actions .swe-share-copy{background:#f1f7f4!important;color:#005f43!important;border:1px solid #cddfd6!important}.swe4351-create{width:100%;min-height:52px!important;margin-top:12px;background:linear-gradient(135deg,#efc44d,#dea71e)!important;color:#172a43!important;border:1px solid #d5a52b!important;font-size:16px!important;font-weight:950!important;box-shadow:0 9px 22px rgba(214,165,34,.25)}.swe4351-draft{width:100%;margin-top:8px;background:#f7fafc!important;color:#183657!important;border:1px solid #d7e3ee!important}.swe4351-third{padding:14px;border-radius:15px;margin-top:10px;border:1px solid #cfe3d7;background:#effaf3}.swe4351-third.upsell{background:linear-gradient(135deg,#eff7ff,#fff);border-color:#d5e6f6}.swe4351-third-price{font-size:18px;font-weight:950;color:#0b67be}.swe4351-third ul{padding-left:18px;margin:8px 0 0;font-size:12px;color:#566e83;line-height:1.6}.swe4351-slogan{font-family:Georgia,serif;font-style:italic;text-align:center;color:#0b2b54;font-size:20px;margin:16px 0 5px}.swe4351-history{max-width:1320px;margin:0 auto;padding:0 22px 40px}.swe4351-matches{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.swe4351-match{border:1px solid #d9e5ef;border-radius:16px;padding:13px;background:#fff}.swe4351-match.finished{opacity:.65;background:#f6f8fa}.swe4351-match h3{font-size:14px;margin:0;color:#173758}.swe4351-match .meta{font-size:11px;color:#6b7d91;line-height:1.65;margin-top:7px}.swe4351-badge{display:inline-flex;padding:4px 7px;border-radius:999px;font-size:9px;font-weight:950;margin-top:6px}.swe4351-badge.public{background:#dcfce7;color:#166534}.swe4351-badge.private{background:#eaf2ff;color:#1d4ed8}.swe4351-match-actions{display:flex;gap:6px;margin-top:9px}.swe4351-match-actions button{min-height:34px!important;padding:6px 8px!important;font-size:10px!important}.swe4351-empty{padding:22px;border:1px dashed #ccd9e6;border-radius:14px;text-align:center;color:#71839a;grid-column:1/-1}
@media(max-width:1050px){.swe4351-columns{grid-template-columns:1fr}.swe4351-summary{position:static}.swe4351-publicgrid{grid-template-columns:1fr 1fr}.swe4351-groupgrid{grid-template-columns:1fr 1fr}.swe4351-hero h1{font-size:38px}}@media(max-width:760px){.swe4351-sitebar{padding:0 14px;height:60px}.swe4351-nav button:not(.mobilekeep){display:none!important}.swe4351-brand span{font-size:13px}.swe4351-hero{padding:24px 14px 28px;min-height:auto}.swe4351-hero h1{font-size:31px}.swe4351-visibility{grid-template-columns:1fr}.swe4351-wrap,.swe4351-history{padding-left:12px;padding-right:12px}.swe4351-grid3,.swe4351-grid4,.swe4351-info-grid,.swe4351-publicgrid,.swe4351-groupgrid,.swe4351-matches{grid-template-columns:1fr}.swe4351-columns{gap:0}.swe4351-card{padding:15px}.swe4351-section-head{align-items:flex-start;flex-direction:column}.swe4351-invitebar,.swe4351-search{grid-template-columns:1fr}.swe4351-hero:after{font-size:160px;right:-20px}}
html[data-simple-swe-premium="1"] body{background:#f4f7f7!important}
#view-simple-swe [hidden]{display:none!important}
#view-simple-swe :is(.swe4351-sitebar,.swe4351-hero,.swe4351-wrap){width:min(1220px,94%);box-sizing:border-box;margin:0 auto 18px;max-width:none}
#view-simple-swe .swe4351-sitebar{background:#f4f7f7;color:#005f43;box-shadow:none;padding:0;justify-content:space-between;margin-bottom:0}
#view-simple-swe .swe4351-brand{font-size:21px;font-style:italic;letter-spacing:-.04em}
#view-simple-swe .mobilekeep{background:white!important;color:#005f43!important;border:1px solid #d5e4de!important}
#view-simple-swe .swe4351-hero{background:linear-gradient(90deg,#02191ff7,#001815a8 55%,#00181526),url('/assets/simple/field-0.webp') center 40%/cover;border-radius:20px;min-height:0;padding:clamp(18px,3vw,40px)}
#view-simple-swe .swe4351-hero:before,#view-simple-swe .swe4351-hero:after{display:none}
#view-simple-swe .swe4351-wrap{padding:0 0 50px}
#view-simple-swe .swe4351-visibility{max-width:760px}
#view-simple-swe .swe4351-choice.active{border-color:#26bb87;background:#effff8;box-shadow:0 0 0 2px #26bb87}
#view-simple-swe .swe4351-choice.active:after,#view-simple-swe .swe4351-cap.active,#view-simple-swe .placeAction{background:#005f43;color:white;border-color:#005f43}
#view-simple-swe .swe4351-card{border:1px solid #dfe8e4;box-shadow:0 4px 12px #07221b05;min-width:0}
#view-simple-swe .swe4351-section-title{color:#081c20}
#view-simple-swe .swe4351-stepnum{background:#e2f5ee;color:#005f43}
#view-simple-swe .swe4351-create{background:#ffcf19!important;color:#07191c!important;box-shadow:none}
#view-simple-swe .swe4351-caprow{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}
#view-simple-swe .swe4351-cap{width:auto;border-radius:10px;flex:auto;padding:12px 9px}
#simplePlaces{margin:14px 0;padding:14px;border:1px solid #d9e8e1;border-radius:14px;background:#f6faf8}
#simplePlaces summary,#simplePlaces a,#simpleMap{color:#005f43;cursor:pointer;font-weight:800}
#simplePlaces button{padding:10px 12px;border-radius:9px;margin:8px 0}
#simplePlaces input[type=checkbox]{width:auto;height:auto}
#simplePlaces label{margin:8px 0;min-width:0}
#simplePlaces p{overflow-wrap:anywhere}
#view-simple-swe :is(input,select){min-width:0;max-width:100%;accent-color:#005f43}
@media(max-width:760px){#view-simple-swe .swe4351-hero{background-position:72% center}#view-simple-swe .swe4351-card{padding:14px}#view-simple-swe .swe4351-grid4{grid-template-columns:1fr}}


#view-simple-swe .venue16{container-type:inline-size;margin-top:18px;padding:16px;background:#f1faf5;border:1px solid #c5e1d3;border-radius:17px;color:#082c25;min-width:0}
#view-simple-swe .venue16 h3{display:flex;align-items:center;gap:8px;font-size:19px;color:#005d43;margin:0 0 12px;font-weight:850}
#view-simple-swe .venue16 label{display:block;min-width:0;margin:0;font-size:14px;font-weight:750;color:#25453c}
#view-simple-swe .venue16 :is(input,select){display:block;width:100%;min-width:0;box-sizing:border-box;min-height:48px;margin:6px 0 0;border-radius:11px;border:1px solid #bad6ca;background:white;color:#08241e;padding:10px;font-size:16px;font-weight:650}
#view-simple-swe .venue16 :is(input,select):focus-visible{outline:3px solid #00825766}
#view-simple-swe #venuePoint16{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:12px;overflow-wrap:anywhere}
#view-simple-swe #venueName16{display:block;font-size:16px}
#view-simple-swe #venueAddress16{font-size:14px;color:#385c51}
#view-simple-swe #simpleMap{flex:none;text-align:center;padding:12px 16px;border-radius:12px;background:#006348;color:white!important;text-decoration:none;font-size:15px;box-sizing:border-box}
#view-simple-swe #simpleMap:hover{background:#004733}
#view-simple-swe #venueFields16{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) minmax(0,1.1fr);gap:12px;margin-top:16px;border-top:1px solid #bad6ca;padding-top:14px}
#view-simple-swe .venue16 #swe4351Fee{background:#fff1b7;color:#423206;border-color:#ecd780;font-weight:850;text-align:center}
#view-simple-swe .venue16 [hidden]{display:none!important}
@container(max-width:610px){
 #view-simple-swe #venueFields16{grid-template-columns:repeat(2,minmax(0,1fr))}
 #venueFields16 label:first-child{grid-column:1/-1}
}
@container(max-width:420px){
 #view-simple-swe #venuePoint16{flex-direction:column;align-items:stretch}
 #view-simple-swe #venueFields16{grid-template-columns:minmax(0,1fr)}
}
html[data-swe-theme=dark] #view-simple-swe .venue16{background:#0b302a!important;border-color:#285c4d}
html[data-swe-theme=dark] #view-simple-swe .venue16 :is(h3,label,strong,span){color:#e1fff2!important}
html[data-swe-theme=dark] #view-simple-swe .venue16 :is(input,select){background:#112822!important;color:white!important}
`;document.head.appendChild(s)}
function mount(){css();const main=E('main'),nav=main?.querySelector('nav.tabs');if(!main||!nav)return;let tab=E('simpleSweTab');if(!tab){tab=document.createElement('button');tab.type='button';tab.className='tab';tab.id='simpleSweTab';tab.dataset.view='simple-swe';tab.textContent='Créer un SWÉ';const my=nav.querySelector('[data-view="myplayer"]');my?.insertAdjacentElement('afterend',tab);tab.onclick=()=>show('public')}
 let view=E('view-simple-swe');if(!view){view=document.createElement('div');view.id='view-simple-swe';view.className='view';view.innerHTML=pageHtml();main.appendChild(view);wire();defaults()}}
function pageHtml(){return `
<div class="swe4351-sitebar">
  <div class="swe4351-brand">SWÉ Simple</div>
  <div class="swe4351-nav"><button type="button" class="mobilekeep" data-swe-go="myplayer">← Mon espace</button></div>
</div>
<div id="venueTabs35"><button type="button" aria-pressed="true">Créer mon SWÉ</button><button type="button" data-inbox38="simple" aria-haspopup="dialog">Les invitations</button><button type="button" aria-pressed="false">Mes lieux</button></div>
<div id="venuePane35" hidden></div>
<section class="swe4351-hero">

  <strong style="letter-spacing:.14em;color:#ffcf19;font-size:12px">SWÉ SIMPLE</strong>
  <h1>Créer un <span class="swe4351-gold">SWÉ</span></h1>
  <p>Choisis ton terrain, fixe l’heure et invite tes joueurs.</p>
  <div class="access78" role="group" aria-label="Qui peut rejoindre ton SWÉ ?">${access78.cards()}</div><div id="hint78" aria-live="polite"></div>
</section>
<div class="swe4351-wrap"><div class="swe4351-columns"><div class="swe4351-form-col">
  <section class="swe4351-card">
    <div class="swe4351-section-head"><h2 class="swe4351-section-title"><span class="swe4351-stepnum">1</span>Configurer le match</h2><span class="swe4351-muted">Renseigne les informations principales de ton match.</span></div>
    <div class="swe4351-grid3"><label>Nom du SWÉ *<input id="swe4351Title" maxlength="80" placeholder="Ex. SWÉ du dimanche"></label><label>Date *<input id="swe4351Date" type="date"></label><label>Heure *<input id="swe4351Time" type="time" value="09:00"></label></div>
    <section class="venue16" aria-labelledby="venueTitle16">
      <h3 id="venueTitle16"><svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>Lieu du match</h3>
      <label>Complexe ou lieu *<select id="swe4351Venue"><option value="">Chargement…</option></select></label>
      <div id="venuePoint16" hidden><div aria-live="polite"><strong id="venueName16"></strong><span id="venueAddress16"></span></div>
        <a id="simpleMap" hidden target="_blank" rel="noopener noreferrer">Voir sur la carte <svg width="16" height="16" style="vertical-align:middle" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 18 18 6M6 6h12v12"/></svg></a>
      </div>
      <div id="venueFields16" hidden>
        <label>Terrain *<select id="swe4351Terrain"><option value="">Choisir un terrain</option></select></label>
        <label>Tarif par joueur<input id="swe4351Fee" value="0 €" readonly></label>
        <label>N° de réservation<input id="swe4351Reservation" maxlength="120" placeholder="Ex. 12345"></label>
      </div>
    </section>
    <details id="simplePlaces" hidden><summary>Mes lieux · Ajouter un lieu</summary>
      <div id="simpleSaved"></div>
      <label>Nom du lieu<input id="placeName" maxlength="100" placeholder="Ex. Terrain du quartier"></label>
      <label>Adresse et commune<input id="placeAddress" maxlength="250"></label>
      <div id="placeLocationPicker"></div><div id="venueDetails"></div>
      <label><input id="placeShare" type="checkbox"> <span id="placeShareLabel">Proposer ce lieu au catalogue après validation du super admin</span></label>
      <p class="swe4351-muted">Le super admin voit tous les lieux. Si tu organises un match public, son adresse sera visible sur sa fiche.</p>
      <button class="placeAction" type="button" id="placeSave">Enregistrer le lieu</button>
      <div role="status" id="placeStatus"></div>
    </details>
    <div style="margin-top:16px"><strong>Format du match</strong><div class="swe4351-caprow">
      <button type="button" class="swe4351-cap" data-simple-cap="10">5V5</button>
      <button type="button" class="swe4351-cap" data-simple-cap="22">11V11</button>
      <button type="button" class="swe4351-cap" data-simple-cap="custom">Personnaliser</button>
    </div><label hidden>Nombre de participants, toi compris (2 à 35)<input type="number" id="customPlayers" min="2" max="35" step="1" value="12" required></label>
    <div id="simpleCount" class="swe4351-muted"></div></div>
    <div class="swe4351-info-grid"><div id="swe4351Tariffs" class="swe4351-infobox gold"><b>💶 Tarifs du complexe</b><div class="swe4351-muted" style="margin-top:5px">Choisis un complexe pour afficher les tarifs renseignés par le super-admin.</div></div><div class="swe4351-infobox blue" id="payHint"></div></div>
    <label style="margin-top:14px">Lien de paiement (facultatif)
      <input id="simplePayUrl" type="url" maxlength="2048" placeholder="https://…" autocomplete="off" inputmode="url">
    </label>
    <small class="swe4351-muted">Utilise un lien HTTPS partageable. Il sera visible sur l’invitation. Sans lien, le paiement se fait sur place.</small>
  </section>
  <section class="swe4351-card">
    <div class="swe4351-section-head"><h2 class="swe4351-section-title"><span class="swe4351-stepnum">2</span>Inviter mes joueurs avant de créer le SWÉ</h2><span class="swe4351-muted">E-mail, téléphone ou ID SWÉ.</span></div>
    <label id="callSlotWrap" hidden style="display:none;align-items:center;gap:12px;padding:16px;background:#e6f6ed;color:#063e32;border-radius:12px;margin-bottom:12px"><input type="checkbox" id="callSlot" style="width:22px;flex:none"><span><strong>Inviter tous les joueurs disponibles</strong><br>Une alerte sera envoyée aux joueurs libres sur ce créneau, sans inscription automatique.</span></label>
    <div class="swe4351-invitebar"><input id="swe4351InviteQuery" placeholder="Téléphone, e-mail ou ID SWÉ"><button type="button" id="swe4351InviteAdd">Ajouter</button></div>
    <div id="swe4351InviteChips" class="swe4351-chipbox"></div>
    <div class="swe4351-note">Les invitations seront envoyées automatiquement lorsque tu cliqueras sur « Créer le SWÉ ».</div>
  </section>
  <section id="swe4351OrganizerSection" class="swe4351-card"><div id="swe4351OrganizerBody" class="swe4351-muted">Vérification de ton accès organisateur…</div></section>
  <section id="swe4351ActionStep" class="swe4351-card"><div class="swe4351-section-head"><h2 class="swe4351-section-title"><span class="swe4351-stepnum">4</span>Créer et partager mon SWÉ</h2></div><p class="swe4351-muted">Crée ton match maintenant. Tu obtiendras un lien à partager sur WhatsApp, même si tu n’as pas encore tous les joueurs.</p><button type="button" id="swe4351CreatePrimary" class="swe4351-create">⚽ Créer mon SWÉ et obtenir le lien →</button><div id="swe4351ShareResultPrimary" aria-live="polite"></div></section>
  <section class="swe4351-card"><div class="swe4351-section-head"><h2 class="swe4351-section-title"><span class="swe4351-stepnum">5</span>Mes SWÉ simples</h2><span class="swe4351-muted">Tes matchs restent séparés des tournois.</span></div><div id="swe4351Mine" class="swe4351-matches"><div class="swe4351-empty">Chargement…</div></div></section>
</div><div class="swe4351-summary swe4351-summary-col">
  <section class="swe4351-card"><h2 class="swe4351-section-title">Résumé avant création</h2><div class="swe4351-muted" style="margin-top:4px">Vérifie les informations de ton match.</div><div class="swe4351-summary-list" id="swe4351Summary"></div><div id="swe4351ShareResult" aria-live="polite"></div><div class="swe4351-autonote">Les invitations partiront automatiquement après la création.</div><button type="button" id="swe4351Create" class="swe4351-create">Créer le SWÉ →</button><button type="button" id="swe4351Draft" class="swe4351-draft">Enregistrer en brouillon</button></section>
  <section class="swe4351-card"><h2 class="swe4351-section-title">🍴 La 3e mi-temps</h2><div class="swe4351-muted">Prolonge le plaisir après le match.</div><div id="swe4351Third"></div><div class="swe4351-slogan">Le foot continue<br>même après le match.</div></section>
</div></div></div>`}
function defaults(){if(E('swe4351Date')&&!E('swe4351Date').value)E('swe4351Date').value=tomorrow();setVisibility(visibility);setCapacity(10);restoreDraft();renderPrice();renderInvites();renderSummary()}
function paymentUrl(){
 const raw=E('simplePayUrl').value.trim();
 if(!raw)return null;
 try{
  const url=new URL(raw);
  if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&url.hostname.includes('.')&&!/[\\\s]/.test(raw))return url.href;
 }catch(_){}
 return false;
}
function venuePanel(on){
 const view=E('view-simple-swe'),pane=E('venuePane35'),sel=E('swe4351Venue');
 view.classList.toggle('showPlaces35',on);
 E('venueTabs35').firstChild.setAttribute('aria-pressed',String(!on));
 E('venueTabs35').lastChild.setAttribute('aria-pressed',String(on));
 pane.hidden=!on;
 if(!on)return;
 if(sel.dataset.failed){
  pane.innerHTML='<button type="button">Réessayer de charger les lieux</button>';
  pane.firstChild.onclick=()=>{ensurePlaces(true);venuePanel(true)};
 }else if(!sel.dataset.loaded)pane.textContent='Chargement de tes lieux…';
 else if(venues.can_create){pane.hidden=true;E('simplePlaces').open=true}
 else window.sweVenueOffer(pane);
}
function wire(){
 E('venueTabs35').firstChild.onclick=()=>venuePanel(false);
 E('venueTabs35').lastChild.onclick=()=>{ensurePlaces();venuePanel(true)};
 for(const event of ['simple:places-ready','simple:places-error'])document.addEventListener(event,()=>{
  if(E('view-simple-swe').classList.contains('showPlaces35'))venuePanel(true);
 });
 E('simplePayUrl').oninput=()=>{E('simplePayUrl').setCustomValidity('');renderPrice();renderSummary()};
 ['swe4351Title','swe4351Date','swe4351Time','swe4351Venue','swe4351Terrain','swe4351Reservation'].forEach(id=>E(id)?.addEventListener('input',()=>{if(id==='swe4351Venue'||id==='swe4351Date'||id==='swe4351Time')renderPrice();renderSummary()}));E('swe4351Venue')?.addEventListener('change',()=>{renderTerrainOptions();renderPrice();renderSummary()});E('swe4351Create')?.addEventListener('click',createSwe);E('swe4351CreatePrimary')?.addEventListener('click',createSwe);E('swe4351Draft')?.addEventListener('click',saveDraft);E('swe4351InviteAdd')?.addEventListener('click',resolveInvite);E('swe4351InviteQuery')?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();resolveInvite()}});document.querySelectorAll('[data-simple-vis]').forEach(b=>b.onclick=()=>setVisibility(b.dataset.simpleVis));document.querySelectorAll('[data-simple-cap]').forEach(b=>b.onclick=()=>setCapacity(b.dataset.simpleCap));wirePlaces();document.addEventListener('click',actionClick,true)}
function refreshAvailableInvite(){const el=E('callSlotWrap');if(!el)return;const allowed=mine.can_invite_available===true&&lastCreatorUser===state()?.session?.user?.id&&visibility==='public';el.hidden=!allowed;el.style.display=allowed?'flex':'none';if(!allowed)E('callSlot').checked=false}
function setVisibility(v){visibility=Object.hasOwn(access78.modes,v)?v:'private';E('hint78').textContent=access78.hint(visibility);refreshAvailableInvite();document.querySelectorAll('[data-simple-vis]').forEach(b=>{const on=b.dataset.simpleVis===visibility;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on))});renderSummary()}
function setCapacity(n){
 const input=E('customPlayers'), preset=['10','22'].includes(String(n));
 if(!preset&&n!=='custom')input.value=n;
 input.parentElement.hidden=preset;
 document.querySelectorAll('[data-simple-cap]').forEach(b=>{
   const active=b.dataset.simpleCap===(preset?String(n):'custom');
   b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
 });
 E('simpleCount').textContent=preset?n+' joueurs, toi compris':'';
 if(!preset&&!input.validity.valid)return;
 capacity=preset?Number(n):input.valueAsNumber;
 renderSummary()
}
function placeLink(x){const lat=x?.latitude,lon=x?.longitude;const gps=lat!=null&&lon!=null&&String(lat).trim()!==''&&String(lon).trim()!==''&&Number.isFinite(Number(lat))&&Number.isFinite(Number(lon))&&Math.abs(Number(lat))<=90&&Math.abs(Number(lon))<=180;const query=gps?Number(lat)+','+Number(lon):[x?.name,x?.address||x?.city,'Martinique'].filter(Boolean).join(', ');return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(query)}
function wirePlaces(){
 const input=E('customPlayers'),status=E('placeStatus');
 input.oninput=()=>setCapacity('custom');
 const sheet=window.VenueSheet?.mount(E("venueDetails"),api());
 const picker=window.SWELocationPicker?.mount(E('placeLocationPicker'),{address:E('placeAddress'),onChange:point=>{E('placeSave').disabled=!point}});
 E('placeSave').disabled=true;
 if(!picker)status.textContent='Module de localisation indisponible. Actualise la page.';
 E('placeSave').onclick=async e=>{
   const btn=e.currentTarget,point=picker?.get(),shared=E('placeShare').checked;
   if(!point){status.textContent='Sélectionne le point sur la carte ou utilise la recherche.';return}
   const lat=point.lat,lon=point.lon;
   if(!E('placeName').value.trim()||!E('placeAddress').value.trim()){status.textContent='Indique le nom et l’adresse ou la commune du lieu.';return}
   btn.disabled=true;status.textContent='Enregistrement…';
   try{
     if(!sheet)throw Error("Actualise la page pour charger la fiche du terrain.");
     const r=await sheet.save({p_name:E('placeName').value.trim(),p_address:point.address||E('placeAddress').value.trim(),p_latitude:lat,p_longitude:lon,p_photo_url:null,p_share_on_swe:shared});
     if(r.error)throw r.error;
     for(const id of ['placeName','placeAddress'])E(id).value='';picker.reset();
     E('placeShare').checked=false;
     status.textContent=shared&&!venues.is_super?'Lieu enregistré · Publication en attente de validation.':'Lieu enregistré.';
     const v=await api().rpc('get_community_swe_venues');
     if(v.error){status.textContent+=' Recharge la page pour le sélectionner.';return}
     venues=v.data;renderVenueOptions();
     E('swe4351Venue').value='community:'+r.data;
     E('swe4351Venue').dispatchEvent(new Event('change'));
   }catch(err){status.textContent=err.message||'Enregistrement impossible.'}finally{btn.disabled=!picker?.get()}
 };
}
function selectedVenue(){const val=E('swe4351Venue')?.value||'';if(!val)return null;const [kind,id]=val.split(':');const rows=kind==='complex'?venues.complexes:venues.venues;const item=rows.find(x=>String(x.id)===String(id));return item?{kind,id,item}:null}
function renderVenueOptions(){const sel=E('swe4351Venue');if(!sel)return;const old=sel.value;let html='<option value="">Choisir le complexe / lieu</option>';if(venues.complexes.length)html+='<optgroup label="Complexes partenaires">'+venues.complexes.map(x=>'<option value="complex:'+esc(x.id)+'">'+esc(x.name)+(x.city?' • '+esc(x.city):'')+'</option>').join('')+'</optgroup>';
 const own=venues.venues.filter(x=>x.mine&&venues.can_create);
 for(const [label,list] of [['Mes lieux',own],['Lieux validés',venues.venues.filter(x=>!own.includes(x))]]){
   if(list.length)html+='<optgroup label="'+label+'">'+list.map(x=>'<option value="community:'+esc(x.id)+'">'+esc(x.name)+'</option>').join('')+'</optgroup>';
 }
 E('simplePlaces').hidden=!venues.can_create;
 E('placeShareLabel').textContent=venues.is_super?'Publier dans le catalogue':'Proposer ce lieu au catalogue après validation du super admin';
 E('simpleSaved').innerHTML=own.map(x=>'<p><a target="_blank" rel="noopener noreferrer" href="'+placeLink(x)+'">'+esc(x.name)+' ↗</a> · '+(!x.shared?'Privé':x.status==='active'?'Publié':'En attente')+'<br>'+esc(x.address)+'</p>').join('');
 if(window.VenueSheet)Array.from(E('simpleSaved').children).forEach((el,i)=>el.append(window.VenueSheet.card(own[i],api())));
 sel.innerHTML=html;if([...sel.options].some(o=>o.value===old))sel.value=old
}
function renderTerrainOptions(){
 const sel=E('swe4351Terrain'),v=selectedVenue();if(!sel)return;
 const previous=sel.dataset.restoreValue||sel.value;
 const pitches=v?.kind==='complex'?(v.item.pitches||[]):[];
 sel.replaceChildren(new Option(v?.kind==='community'?'Pas de terrain enregistré':'Choisir un terrain',''));
 pitches.forEach(p=>sel.add(new Option(p.name,p.name)));
 sel.disabled=!pitches.length;
 if([...sel.options].some(o=>o.value===previous))sel.value=previous;
 delete sel.dataset.restoreValue;
}
function simpleFeeCents(){if(selectedVenue()?.kind!=='complex')return 0;
 const date=E('swe4351Date')?.value||'',time=E('swe4351Time')?.value||'';
 if(!date||!time)return 0;
 const dow=new Date(date+'T12:00:00').getDay();
 return dow===0||dow===6?500:time>='21:30'?700:1000;
}
function renderPrice(){
 const box=E('swe4351Tariffs'),fee=E('swe4351Fee');if(!box||!fee)return;
 const v=selectedVenue(),complex=v?.kind==='complex',map=E('simpleMap');
 E('selectedGround')?.remove();
 if(window.VenueSheet&&v?.kind==='community'){const card=window.VenueSheet.card(v.item,api());card.id='selectedGround';E('venuePoint16').after(card)}
 E('venuePoint16').hidden=map.hidden=!v?.item;
 E('venueFields16').hidden=!complex;
 if(v?.item){
  const {name,address,city}=v.item;
  E('venueName16').textContent=name||'Point de rendez-vous';
  E('venueAddress16').textContent=[address,city&&!String(address||'').toLowerCase().includes(city.toLowerCase())?city:null].filter(Boolean).join(' · ');
  map.href=placeLink(v.item);
 }else map.removeAttribute('href');
 for(const el of [fee,box,E('swe4351Terrain'),E('swe4351Reservation')])el.parentElement.hidden=!complex;

 E('payHint').textContent=paymentUrl()?'Paiement en ligne via le lien de l’organisateur.':'Paiement sur place le jour du match.';
 if(!complex){fee.value='';box.innerHTML='';return}
 const cents=simpleFeeCents();fee.value=cents?money(cents):'À confirmer';
 box.innerHTML='<b>💶 Tarif par participant</b><div class="swe4351-tariff" style="margin-top:6px">Samedi et dimanche : <strong>5 €</strong> • Du lundi au vendredi avant 21h30 : <strong>10 €</strong> • À partir de 21h30 : <strong>7 €</strong></div><div class="swe4351-muted" style="margin-top:5px">Pour ce créneau : <b>'+(cents?money(cents):'À confirmer')+'</b></div>';
}
function renderThird(){const box=E('swe4351Third');if(!box)return;if(thirdIncluded){box.innerHTML='<div class="swe4351-third"><div style="display:flex;justify-content:space-between;gap:8px"><b>👑 Inclus avec l’abonnement organisateur</b><span class="swe4351-tools-tag">INCLUS</span></div><label style="display:flex;gap:8px;align-items:center;margin-top:9px"><input id="swe4351ThirdToggle" type="checkbox" style="width:auto;margin:0"><span>Activer pour ce SWÉ</span></label><ul><li>Gestion des présences</li><li>Communication 3e mi-temps</li><li>Organisation simplifiée</li></ul></div>'}else{box.innerHTML='<div class="swe4351-third upsell"><div style="display:flex;justify-content:space-between;gap:10px"><b>🛒 Option ponctuelle</b><span class="swe4351-third-price">1,50 €</span></div><p>Une seule fois pour ce match, sans abonnement. Gère les participants et fixe la contribution à la glacière.</p><label style="display:flex;align-items:center;gap:10px"><input type="checkbox" id="coolerWanted" style="width:20px;flex:none">Configurer après la création</label><p>Disponible aussi dans Mes SWÉ pendant les inscriptions.</p></div>'}}
function renderInvites(){const box=E('swe4351InviteChips');if(!box)return;box.innerHTML=staged.length?staged.map(x=>'<span class="swe4351-chip">'+avatarHtml(x)+'<span>'+esc(x.display_name||x.public_player_id)+'</span><small>'+esc(x.public_player_id)+'</small><button type="button" data-remove-invite="'+esc(x.public_player_id)+'">×</button></span>').join(''):'<span class="swe4351-muted">Aucun joueur ajouté pour le moment.</span>';renderSummary();renderOrganizerTools()}
function addInvite(x){if(!x?.public_player_id)return;if(staged.some(i=>i.public_player_id===x.public_player_id))return toastMsg('Ce joueur est déjà dans la liste.');staged.push({public_player_id:x.public_player_id,display_name:x.display_name||x.public_player_id,avatar_url:x.avatar_url||'',source:x.source||'manual'});renderInvites();toastMsg('Joueur ajouté à la liste d’invitation ✅')}
async function resolveInvite(){const c=api(),q=(E('swe4351InviteQuery')?.value||'').trim(),btn=E('swe4351InviteAdd');if(!c||!q||!btn)return toastMsg('Saisis un e-mail, un téléphone ou un ID SWÉ.');btn.disabled=true;btn.textContent='Recherche…';try{const {data,error}=await c.rpc('resolve_community_swe_invitee_v1',{p_query:q});if(error)throw error;if(!data?.found)return toastMsg('Aucun ID SWÉ confirmé trouvé pour cette information.');addInvite({...data,source:'manual'});E('swe4351InviteQuery').value=''}catch(err){toastMsg(err?.message||'Recherche impossible.')}finally{btn.disabled=false;btn.textContent='Ajouter'}}
async function loadOrganizerTools(query=''){const c=api(),wid=workspaceId();if(!c||!wid){organizerTools={allowed:false,catalog:[],members:[]};renderOrganizerTools();return}try{const {data,error}=await c.rpc('get_simple_swe_organizer_invites_v1',{p_workspace_id:wid,p_query:query||null,p_limit:12});if(error)throw error;organizerTools=data||{allowed:false,catalog:[],members:[]}}catch(_){organizerTools={allowed:false,catalog:[],members:[]}}renderOrganizerTools()}
function renderOrganizerTools(){const body=E('swe4351OrganizerBody');if(!body)return;if(!organizerTools.allowed){body.innerHTML='<div class="swe4351-section-head"><h2 class="swe4351-section-title"><span class="swe4351-stepnum">3</span>Invitations organisateur <span class="swe4351-tools-tag">👑 ABONNEMENT</span></h2></div><div class="swe4351-locked"><b>Débloque les invitations avancées</b><div class="swe4351-muted" style="margin-top:5px;color:#775f26">Avec un abonnement organisateur, tu peux parcourir les profils publics et inviter directement les membres de ton groupe disposant d’un ID SWÉ confirmé.</div><button type="button" class="swe4351-subscribe" id="swe4351Subscribe">👑 S’abonner comme organisateur →</button></div>';E('swe4351Subscribe')?.addEventListener('click',()=>{const tab=document.querySelector('.tabs button[data-view="myplayer"]');if(!tab||tab.disabled||typeof window.SWEPlayerHome?.openOffers!=='function'){toastMsg('Les offres sont disponibles depuis Mon espace.');return}saveDraft();closePremium();tab.click();window.SWEPlayerHome.openOffers()});return}const catalog=organizerTools.catalog||[],members=organizerTools.members||[];body.innerHTML='<div class="swe4351-section-head"><h2 class="swe4351-section-title"><span class="swe4351-stepnum">3</span>Catalogue des joueurs publics <span class="swe4351-tools-tag">👑 ORGANISATEUR</span></h2><span class="swe4351-muted">Ajoute-les avant de créer le SWÉ.</span></div><div class="swe4351-search"><input id="swe4351CatalogQuery" placeholder="Rechercher un joueur (nom, ville, ID SWÉ)"><button type="button" id="swe4351CatalogSearch">Rechercher</button></div><div class="swe4351-publicgrid">'+(catalog.length?catalog.map(x=>'<div class="swe4351-playercard">'+avatarHtml(x)+'<div><div class="name">'+esc(x.display_name||'Joueur SWÉ')+'</div><div class="meta">✅ ID SWÉ confirmé'+(x.rating!=null?' • ⭐ '+(Number(x.rating)*2).toFixed(1)+'/10':'')+' • '+Number(x.matches_count||0)+' matchs</div></div><button type="button" data-stage-public="'+esc(x.public_player_id)+'">'+(staged.some(i=>i.public_player_id===x.public_player_id)?'Ajouté':'Inviter')+'</button></div>').join(''):'<div class="swe4351-empty">Aucun profil public trouvé.</div>')+'</div><div class="swe4351-section-head" style="margin-top:16px;margin-bottom:9px"><h3 class="swe4351-section-title" style="font-size:15px">👥 Membres de mon groupe avec ID SWÉ confirmé</h3><button type="button" data-all81>Tout le groupe</button></div><div class="swe4351-groupgrid">'+(members.length?members.map(x=>'<div class="swe4351-member">'+avatarHtml(x)+'<div class="grow"><div class="name">'+esc(x.display_name||'Membre')+'</div><div class="swe4351-muted">✅ '+esc(x.public_player_id||'ID confirmé')+'</div></div><button type="button" aria-pressed="'+staged.some(i=>i.public_player_id===x.public_player_id)+'" data-stage-member="'+esc(x.public_player_id)+'">'+(staged.some(i=>i.public_player_id===x.public_player_id)?'Ajouté':'Ajouter')+'</button></div>').join(''):'<div class="swe4351-muted">Aucun membre avec ID SWÉ confirmé.</div>')+'</div>';E('swe4351CatalogSearch')?.addEventListener('click',()=>loadOrganizerTools((E('swe4351CatalogQuery')?.value||'').trim()));E('swe4351CatalogQuery')?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();loadOrganizerTools(e.target.value.trim())}})}
function renderSummary(){const box=E('swe4351Summary');if(!box)return;const v=selectedVenue(),date=E('swe4351Date')?.value||'—',time=E('swe4351Time')?.value||'—',terrain=(E('swe4351Terrain')?.value||'').trim(),place=v?(v.item.name+(terrain?' • '+terrain:'')):'—';box.innerHTML='<div class="swe4351-summary-row"><span>Type de SWÉ</span><b>'+access78.label(visibility)+'</b></div><div class="swe4351-summary-row"><span>Date et heure</span><b>'+esc(date.split('-').reverse().join('/'))+' à '+esc(time)+'</b></div><div class="swe4351-summary-row"><span>Lieu</span><b>'+esc(place)+'</b></div><div class="swe4351-summary-row"><span>Participants</span><b>'+capacity+' joueurs</b></div><div class="swe4351-summary-row"><span>Joueurs invités</span><b>'+staged.length+' joueur'+(staged.length>1?'s':'')+'</b></div>'+'<div class="swe4351-summary-row"><span>Paiement</span><b>'+(paymentUrl()===false?'Lien invalide':paymentUrl()?'En ligne':'Sur place')+'</b></div>'}
function saveDraft(){const v=selectedVenue();const draft={visibility,capacity,payment:paymentUrl()||null,title:E('swe4351Title')?.value||'',date:E('swe4351Date')?.value||'',time:E('swe4351Time')?.value||'',venue:v?E('swe4351Venue').value:'',terrain:E('swe4351Terrain')?.value||'',reservation:E('swe4351Reservation')?.value||'',staged};localStorage.setItem(DRAFT_KEY,JSON.stringify(draft));toastMsg('Brouillon enregistré sur cet appareil ✅')}
function restoreDraft(){try{const d=JSON.parse(localStorage.getItem(DRAFT_KEY)||'null');if(!d)return;if(d.payment)E('simplePayUrl').value=d.payment;if(d.title)E('swe4351Title').value=d.title;if(d.date)E('swe4351Date').value=d.date;if(d.time)E('swe4351Time').value=d.time;if(d.terrain)E('swe4351Terrain').dataset.restoreValue=d.terrain;if(d.reservation)E('swe4351Reservation').value=d.reservation;if(Array.isArray(d.staged))staged=d.staged.slice(0,34);if(d.visibility)setVisibility(d.visibility);if(d.capacity)setCapacity(d.capacity);E('swe4351Venue').dataset.restoreValue=d.venue||''}catch(_){}}
let lastCreatorLoad=0,lastCreatorUser='';
let placesTask,placesUser,placesAt=0;
function timedRpc(c,name){
 let id;
 return Promise.race([c.rpc(name),new Promise((_,reject)=>{id=setTimeout(()=>reject(Error(name+' timeout')),12000)})]).finally(()=>clearTimeout(id));
}
function ensurePlaces(force=false){
 const c=api(),user=state()?.session?.user?.id,sel=E('swe4351Venue');
 if(!sel||!c||!user)return;
 if(user===placesUser&&(placesTask||(!force&&Date.now()-placesAt<30000&&sel.dataset.loaded)))return placesTask;
 if(user!==placesUser){
  E('simplePlaces').hidden=true;E('simpleSaved').replaceChildren();sel.replaceChildren(new Option('Chargement…',''));
  delete sel.dataset.loaded;placesAt=0;placesUser=user;
 }
 E('retryGrounds')?.remove();delete sel.dataset.failed;
 const current=()=>user===state()?.session?.user?.id&&sel===E('swe4351Venue')&&placesTask===task;
 const task=timedRpc(c,'get_community_swe_venues').then(({data,error})=>{
  if(!current())return;
  if(error||!data)throw error||Error('Catalogue vide');
  venues={...data,complexes:data.complexes||[],venues:data.venues||[]};
  renderVenueOptions();
  sel.dataset.loaded='1';placesAt=Date.now();
  document.dispatchEvent(new Event('simple:places-ready'));
  const saved=sel.dataset.restoreValue;
  if(saved&&[...sel.options].some(o=>o.value===saved)){sel.value=saved;delete sel.dataset.restoreValue}
  renderTerrainOptions();renderPrice();renderSummary();
 }).catch(err=>{
  console.warn('Catalogue des lieux',err);
  if(!current()||sel.dataset.loaded)return;
  sel.dataset.failed='1';sel.replaceChildren(new Option('Lieux indisponibles',''));
  const retry=document.createElement('button');retry.type='button';retry.id='retryGrounds';retry.textContent='Réessayer';
  retry.onclick=()=>ensurePlaces(true);sel.parentElement.after(retry);
  document.dispatchEvent(new Event('simple:places-error'));
 }).finally(()=>{if(task===placesTask)placesTask=null});
 placesTask=task;return task;
}
document.addEventListener('simple:request-places',()=>ensurePlaces());
document.addEventListener('swe:page-view',()=>{if(E('view-simple-swe')?.classList.contains('active'))ensurePlaces()});
async function loadData(force=false){const c=api(),user=state()?.session?.user?.id;
 ensurePlaces(force);
 if(!c||!user||loading||(!force&&user===lastCreatorUser&&Date.now()-lastCreatorLoad<30000))return;
 loading=true;
 try{
  const [m,e]=await Promise.all([timedRpc(c,'get_my_community_swes_v2'),timedRpc(c,'community_swe_third_half_entitlement_v1').catch(error=>({error}))]);
  if(user!==state()?.session?.user?.id)return;
  if(m.error)throw m.error;
  mine=m.data||{created:[],participations:[]};thirdIncluded=!e.error&&e.data===true;
  renderThird();renderMine();renderSummary();lastCreatorLoad=Date.now();lastCreatorUser=user;refreshAvailableInvite();
  loadOrganizerTools().catch(console.warn);
 }catch(err){console.warn('simple swe load',err);const out=E('swe4351Mine');if(out)out.innerHTML='<div class="swe4351-empty">Impossible de charger tes SWÉ pour le moment.</div>'}finally{loading=false}}
function fmtDate(v){if(!v)return 'Date à préciser';try{return new Date(v).toLocaleString('fr-FR',{timeZone:'America/Martinique',weekday:'short',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}catch(_){return String(v)}}
function renderSimpleTeams(x){
 const full=Number(x.confirmed||0)===Number(x.max_players||10);
 const teams=x.generated_teams;
 const hasTeams=teams&&Array.isArray(teams.a)&&Array.isArray(teams.b);
 const published=hasTeams&&!!teams.published_at;
 if(x.status!=='open'&&!hasTeams)return '';
 const lists=hasTeams?'<div class="swe4351-team-lists">'+[['Équipe A',teams.a],['Équipe B',teams.b],...(Array.isArray(teams.substitutes)&&teams.substitutes.length?[['Remplaçants',teams.substitutes]]:[])].map(([title,players])=>'<div class="swe4351-team"><b>⚽ '+title+'</b><ol>'+players.map(p=>'<li>'+esc(p.name)+(p.type==='guest'?' <small>(invité)</small>':'')+'</li>').join('')+'</ol></div>').join('')+'</div>':'';
 const control=x.status==='open'?(full?'<button type="button" data-simple-generate="'+esc(x.id)+'">'+(hasTeams?'🔄 Régénérer les équipes':'⚽ Générer les équipes')+'</button>':'<p class="swe4351-muted">Équipes disponibles lorsque les '+Number(x.max_players||10)+' places sont confirmées.</p>'):'';
 const state=hasTeams?'<p class="swe4351-muted"><strong>'+(published?'✅ Équipes validées · visibles par les joueurs inscrits':'⏳ Tirage à valider · invisible aux joueurs')+'</strong></p>':'';
 const publish=hasTeams&&!published&&full&&x.status==='open'?'<button type="button" class="primary" data-simple-publish="'+esc(x.id)+'">✅ Valider et publier les équipes</button>':'';
 return '<div class="swe4351-team-panel">'+state+lists+publish+control+(published?'<button type="button" data-simple-team-whatsapp="'+esc(x.id)+'">📲 Partager les équipes sur WhatsApp</button>':'')+'</div>';
}
function format63(x){
 const n=Number(x.max_players);
 return n===10?'5V5':n===22?'11V11':n?'Personnalisé · '+n+' joueurs':'SWÉ';
}
function sent63(x){
 const rows=x.invitees||[];
 if(!rows.length)return '';
 const labels={invited:'En attente',confirmed:'Acceptée',declined:'Refusée',withdrawn:'Désistement',cancelled:'Annulée',expired:'Expirée',waiting:'Liste d’attente',requested:'Demandée'};
 return '<div class="sent63"><b>Invitations envoyées · '+rows.length+'</b>'+rows.map(r=>'<div><span>'+esc(r.name)+'</span><small class="'+(r.status==='invited'?'pending':r.status==='confirmed'?'accepted':'other')+'">'+esc(labels[r.status]||'À vérifier')+'</small></div>').join('')+'</div>';
}
document.addEventListener('refresh81',()=>{if(E('swe4351Mine'))loadData(true)});
function renderMine(){const box=E('swe4351Mine');if(!box)return;const rows=Array.isArray(mine.created)?mine.created:[];box.innerHTML=rows.length?rows.map(x=>'<div class="swe4351-match '+(x.status==='finished'?'finished':'')+'"><div style="display:flex;justify-content:space-between;gap:8px"><div><span class="format63">'+format63(x)+'</span><h3>'+esc(x.title||'SWÉ simple')+'</h3><span class="swe4351-badge '+esc(x.visibility)+'">'+access78.label(access78.mode(x))+'</span></div><b>'+Number(x.confirmed||0)+'/'+Number(x.max_players||10)+'</b></div><div class="meta">📅 '+esc(fmtDate(x.start_at))+'<br>📍 '+esc(x.venue_name||'Lieu à confirmer')+(x.terrain_label?' • '+esc(x.terrain_label):'')+(Number(x.onsite_entry_fee_cents)>0?'<br>💶 '+money(x.onsite_entry_fee_cents):'')+(Array.isArray(x.guest_names)&&x.guest_names.length?'<br>👥 Invités sans compte : '+x.guest_names.map(esc).join(', '):'')+(!x.invitees?.length&&Number(x.invited||0)?'<br>'+Number(x.invited)+' invitation(s) en attente':'')+(x.third_half_active?'<br>🍴 3e mi-temps activée':'')+'</div>'+events81.buttons(x)+sent63(x)+(x.status==='expired'?'':access78.manage(x)+renderSimpleTeams(x)+(x.status==='open'&&new Date(x.start_at)>new Date()?'<div class="swe4351-match-actions"><button type="button" class="coolerBtn" data-manage-cooler="'+esc(x.id)+'">Gérer la 3ᵉ mitan</button>'+(x.visibility==='public'?'<button type="button" data-simple-whatsapp="'+esc(x.id)+'">📲 WhatsApp</button><button type="button" data-simple-copy="'+esc(x.id)+'">Copier le lien</button>':'')+'<button type="button" data-simple-invite="'+esc(x.id)+'">Inviter par ID SWÉ</button></div>':'')+(x.status==='finished'?'<strong>Match terminé · '+esc(x.score81||'')+'</strong>':x.status==='open'&&x.generated_teams?.published_at&&Number(x.confirmed)===Number(x.max_players)?'<button type="button" class="primary" data-result81="'+esc(x.id)+'">Saisir le score et terminer</button>':x.status==='open'&&x.generated_teams&&!x.generated_teams.published_at?'<p class="swe4351-muted">Valide et publie les équipes avant de saisir le score final.</p>':''))+'</div>').join(''):'<div class="swe4351-empty">Tu n’as pas encore créé de SWÉ simple.</div>'}
async function createSwe(){const c=api(),btn=E('swe4351Create'),primary=E('swe4351CreatePrimary');if(!c||!btn||btn.disabled)return;
 const payment=paymentUrl(),input=E('simplePayUrl');
 if(payment===false){input.setCustomValidity('Utilise un lien HTTPS valide, sans identifiant ni mot de passe.');input.reportValidity();return}
 const date=E('swe4351Date')?.value,time=E('swe4351Time')?.value,venue=selectedVenue();if(!E('customPlayers').parentElement.hidden&&!E('customPlayers').reportValidity())return;if(!date||!time)return toastMsg('Choisis la date et l’heure du match.');if(!venue)return toastMsg('Choisis un complexe ou un lieu.');if(venue.kind==='complex'&&!E('swe4351Terrain')?.value)return toastMsg('Choisis un terrain enregistré pour ce complexe.');const start=new Date(date+'T'+time+':00-04:00');if(!Number.isFinite(start.getTime())||start.getTime()<=Date.now())return toastMsg('Choisis une date et une heure futures.');const title=(E('swe4351Title')?.value||'').trim()||('SWÉ du '+date.split('-').reverse().join('/')),ref=venue.kind!=='complex'?null:(E('swe4351Reservation')?.value||'').trim()||null,terrain=(E('swe4351Terrain')?.value||'').trim()||null,third=!!E('swe4351ThirdToggle')?.checked;btn.disabled=true;if(primary)primary.disabled=true;btn.textContent='Création et envoi des invitations…';if(primary)primary.textContent='Création en cours…';const callSlot=mine.can_invite_available===true&&lastCreatorUser===state()?.session?.user?.id&&visibility==='public'&&E('callSlot')?.checked;try{const {data,error}=await c.rpc('create_community_swe_v4',{p_payment_url:payment,p_title:title,p_visibility:visibility,p_venue_kind:venue.kind,p_venue_id:venue.id,p_start_at:start.toISOString(),p_max_players:capacity,p_reservation_reference:ref,p_third_half_requested:third,p_invite_public_ids:staged.map(x=>x.public_player_id),p_terrain_label:terrain});if(error)throw error;const sent=Number(data?.invite_count||0);showCreatedLink(data?.id,visibility,data?.key78);if(data?.id&&(third||E('coolerWanted')?.checked)){window.sweCooler?.(data.id,c);if(E('coolerWanted'))E('coolerWanted').checked=false}document.dispatchEvent(new Event('swe:simple-match-created'));if(callSlot&&data?.id){
 E('callSlot').checked=false;
 const notice=document.createElement('p');notice.setAttribute('role','status');notice.textContent='Recherche de joueurs disponibles…';
 (E('swe4351ShareResultPrimary')||E('swe4351ShareResult'))?.append(notice);
 window.sweCallSlot(data.id,notice);
 }toastMsg('✅ SWÉ créé'+(sent?' • '+sent+' invitation'+(sent>1?'s':'')+' envoyée'+(sent>1?'s':''):''));staged=[];renderInvites();localStorage.removeItem(DRAFT_KEY);E('simplePayUrl').value='';renderPrice();renderSummary();E('swe4351Title').value='';E('swe4351Reservation').value='';E('swe4351Terrain').value='';const m=await c.rpc('get_my_community_swes_v2');if(!m.error){mine=m.data||mine;renderMine()}(E('swe4351ShareResultPrimary')||E('swe4351ShareResult'))?.scrollIntoView({behavior:'smooth',block:'center'})}catch(err){toastMsg(err?.message||'Impossible de créer ce SWÉ.')}finally{btn.disabled=false;btn.textContent='Créer le SWÉ →';if(primary){primary.disabled=false;primary.textContent='⚽ Créer mon SWÉ et obtenir le lien →'}}}
let created78={};
function swePublicLink(id){return access78.url(id,(mine.created||[]).find(x=>x.id===id)?.key78||(created78.id===id?created78.key:null))}
function showCreatedLink(id,type,key){created78={id,key};
 const targets=[E('swe4351ShareResultPrimary'),E('swe4351ShareResult')].filter(Boolean);
 if(type==='private'||!id){targets.forEach(result=>result.textContent='SWÉ sur invitation créé. Tu peux inviter d’autres joueurs par ID SWÉ.');return}
 const link=swePublicLink(id),url=esc(link),code=esc(id);
 const html='<div class="swe4351-note" style="margin-top:12px"><b>✅ Ton SWÉ est créé !</b><p>'+access78.hint(type)+'</p><input type="url" readonly aria-label="Lien du SWÉ" value="'+url+'" style="width:100%;min-width:0;box-sizing:border-box"><div class="swe4351-share-actions"><button type="button" class="swe-share-whatsapp" data-simple-whatsapp="'+code+'"><svg class="swe-share-icon" viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2a9.9 9.9 0 0 0-8.5 15L2 22l5.2-1.4A10 10 0 1 0 12 2Zm0 18.1c-1.5 0-2.9-.4-4.1-1.1l-.4-.2-3 .8.8-2.9-.2-.4A8.1 8.1 0 1 1 12 20.1Zm4.5-6.1c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.6.1l-.8.9c-.1.2-.3.2-.6.1-1.7-.7-2.7-1.7-3.5-3.1-.2-.3 0-.4.1-.6l.6-.7c.1-.2.2-.4.1-.6l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.4-.3.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 2 .8 2.6.7 3.2.6.7-.1 1.4-.6 1.6-1.1.2-.6.2-1 .1-1.1-.1-.2-.3-.3-.5-.4Z"/></svg><span>WhatsApp</span></button><button type="button" class="swe-share-telegram" data-simple-telegram="'+code+'"><svg class="swe-share-icon" viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" focusable="false"><path fill="currentColor" d="m21.6 3.2-19 7.3c-1.3.5-1.3 1.2-.2 1.5l4.8 1.5 1.9 5.9c.2.6.4.7.8.7.4 0 .6-.2.9-.5l2.4-2.3 4.9 3.6c.9.5 1.6.2 1.8-.9L23 4.6c.3-1.4-.5-1.8-1.4-1.4ZM9.1 13.2l9.8-6.1c.5-.3.9-.1.5.2l-8.1 7.3-.3 3.3-1.9-4.7Z"/></svg><span>Telegram</span></button><button type="button" class="swe-share-signal" data-simple-signal="'+code+'"><svg class="swe-share-icon" viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" focusable="false"><path d="M4.6 18.2 3 21l4-.8a9.5 9.5 0 1 0-2.4-2Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.4 1.7" stroke-linecap="round"/><path fill="currentColor" d="M12 5a7 7 0 0 0-5.8 11l-1 2 2.4-.5A7 7 0 1 0 12 5Z"/></svg><span>Signal</span></button><button type="button" class="swe-share-copy" data-simple-copy="'+code+'"><svg class="swe-share-icon" viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M10 13a4 4 0 0 0 6 .5l4-4a4 4 0 0 0-5.7-5.7l-2.2 2.3m1.9 4.9a4 4 0 0 0-6-.5l-4 4a4 4 0 0 0 5.7 5.7l2.2-2.3"/></svg><span>Copier le lien</span></button></div></div>';
 targets.forEach(result=>result.innerHTML=html+'<button type="button" class="coolerBtn" data-manage-cooler="'+code+'">Gérer la 3ᵉ mitan</button>');
}
async function actionClick(e){
 if(e.target.closest('[data-all81]')){
  for(const x of organizerTools.members||[])if(x.public_player_id&&!staged.some(i=>i.public_player_id===x.public_player_id))staged.push({...x,source:'group'});
  renderInvites();return;
 }
 const sendTeams=e.target?.closest?.('[data-simple-team-whatsapp]');
 if(sendTeams){
   const match=(mine.created||[]).find(x=>String(x.id)===sendTeams.dataset.simpleTeamWhatsapp);
   const teams=match?.generated_teams;
   if(!teams)return;
   const lines=['⚽ '+(match.title||'SWÉ'),...[['Équipe A',teams.a],['Équipe B',teams.b],['Remplaçants',teams.substitutes]].filter(([,list])=>Array.isArray(list)&&list.length).map(([title,list])=>title+' : '+list.map(p=>p.name).join(', '))];
   if(match.visibility==='public')lines.push('Inscriptions : '+swePublicLink(match.id));
   window.open('https://wa.me/?text='+encodeURIComponent(lines.join('\n')),'_blank','noopener,noreferrer');
   return;
 }
 const publish=e.target?.closest?.('[data-simple-publish]');
 if(publish){
   const c=api(),match=(mine.created||[]).find(x=>x.id===publish.dataset.simplePublish);
   if(!c||!match?.generated_teams?.generated_at)return toastMsg('Actualise le tirage avant de valider.');
   publish.disabled=true;publish.textContent='Publication…';
   try{
     const {error}=await c.rpc('publish_community_swe_teams_v1',{p_swe_id:match.id,p_generated_at:String(match.generated_teams.generated_at)});
     if(error)throw error;
     const {data:updated,error:refreshError}=await c.rpc('get_my_community_swes_v2');
     if(refreshError)throw refreshError;
     mine=updated||mine;renderMine();toastMsg('Équipes publiées : les joueurs peuvent les consulter ✅');
   }catch(err){toastMsg(err?.message||'Publication impossible. Actualise le match.');publish.disabled=false;publish.textContent='✅ Valider et publier les équipes'}
   return;
 }
 const generate=e.target?.closest?.('[data-simple-generate]');
 if(generate){
   const c=api();if(!c)return;const match=(mine.created||[]).find(x=>x.id===generate.dataset.simpleGenerate);if(match?.generated_teams?.published_at&&!confirm('Le nouveau tirage masquera les équipes aux joueurs jusqu’à la prochaine validation. Continuer ?'))return;generate.disabled=true;generate.textContent='Génération…';
   try{
     const {error}=await c.rpc('generate_community_swe_teams_v1',{p_swe_id:generate.dataset.simpleGenerate});
     if(error)throw error;
     const {data:updated,error:refreshError}=await c.rpc('get_my_community_swes_v2');
     if(refreshError)throw refreshError;
     mine=updated||mine;renderMine();toastMsg('Équipes générées. Valide-les pour les publier.');
   }catch(err){toastMsg(err?.message||'Impossible de générer les équipes.');generate.disabled=false;generate.textContent='⚽ Générer les équipes'}
   return;
 }
 const whatsapp=e.target?.closest?.('[data-simple-whatsapp]');if(whatsapp){const url=swePublicLink(whatsapp.dataset.simpleWhatsapp);window.open('https://wa.me/?text='+encodeURIComponent('⚽ Rejoins mon SWÉ ! Inscris-toi ici : '+url),'_blank','noopener,noreferrer');return}const telegram=e.target?.closest?.('[data-simple-telegram]');if(telegram){const url=swePublicLink(telegram.dataset.simpleTelegram);window.open('https://t.me/share/url?url='+encodeURIComponent(url)+'&text='+encodeURIComponent('⚽ Rejoins mon SWÉ !'),'_blank','noopener,noreferrer');return}const signal=e.target?.closest?.('[data-simple-signal]');if(signal){const url=swePublicLink(signal.dataset.simpleSignal);if(navigator.share){try{await navigator.share({title:'Rejoins mon SWÉ',url});return}catch(err){if(err?.name==='AbortError')return}}try{await navigator.clipboard.writeText(url);toastMsg('Lien copié. Colle-le dans Signal.')}catch(_){prompt('Copie ce lien pour Signal :',url)}return}const copy=e.target?.closest?.('[data-simple-copy]');if(copy){try{await navigator.clipboard.writeText(swePublicLink(copy.dataset.simpleCopy));toastMsg('Lien copié ✅')}catch(_){prompt('Copie ce lien :',swePublicLink(copy.dataset.simpleCopy))}return}const share=e.target?.closest?.('[data-simple-share]');if(share){const url=swePublicLink(share.dataset.simpleShare);if(navigator.share){try{await navigator.share({title:'Rejoins mon SWÉ',url})}catch(_){}}else{window.open('https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(url),'_blank','noopener,noreferrer')}return}const go=e.target?.closest?.('[data-swe-go]');if(go){e.preventDefault();closePremium();document.querySelector('.tabs button[data-view="'+go.dataset.sweGo+'"]')?.click();return}const rem=e.target?.closest?.('[data-remove-invite]');if(rem){staged=staged.filter(x=>x.public_player_id!==rem.dataset.removeInvite);renderInvites();return}const p=e.target?.closest?.('[data-stage-public]');if(p){const x=(organizerTools.catalog||[]).find(v=>v.public_player_id===p.dataset.stagePublic);if(x)addInvite({...x,source:'catalog'});return}const m=e.target?.closest?.('[data-stage-member]');if(m){const x=(organizerTools.members||[]).find(v=>v.public_player_id===m.dataset.stageMember);if(x)addInvite({...x,source:'group'});return}const invite=e.target?.closest?.('[data-simple-invite]');if(invite){const code=prompt('Entre l’ID SWÉ du joueur à inviter :');if(!code)return;const c=api();invite.disabled=true;try{const {error}=await c.rpc('invite_player_to_community_swe',{p_swe_id:invite.dataset.simpleInvite,p_public_player_id:code.trim()});if(error)throw error;toastMsg('Invitation envoyée ✅')}catch(err){toastMsg(err?.message||'Invitation impossible.')}finally{invite.disabled=false}return}}
function closePremium(){delete document.documentElement.dataset.simpleSwePremium}
function show(type){mount();venuePanel(false);document.documentElement.dataset.simpleSwePremium='1';if(type)setVisibility(type);document.querySelectorAll('#main .view').forEach(v=>v.classList.remove('active'));document.querySelectorAll('#main .tabs .tab').forEach(t=>t.classList.remove('active'));E('view-simple-swe')?.classList.add('active');E('simpleSweTab')?.classList.add('active');try{if(typeof S!=='undefined')S.lastView='simple-swe'}catch(_){ }document.dispatchEvent(new Event('swe:page-view'));window.scrollTo({top:0,behavior:'smooth'});loadData(true)}
window.openSimpleSweCreator=show;
document.addEventListener('click',e=>{const direct=e.target?.closest?.('#swe4348SimpleBtn');if(direct){e.preventDefault();e.stopImmediatePropagation();show('public');return}const b=e.target?.closest?.('#swe4348StartSimple');if(!b)return;const m=E('swe4348SimpleInfo'),type=m?.dataset.sweType||'public';e.preventDefault();e.stopImmediatePropagation();m?.classList.add('hidden');show(type)},true);
document.addEventListener('click',e=>{const tab=e.target?.closest?.('.tabs button:not(#simpleSweTab)');if(tab)closePremium()},true);
function soon(){mount();if(E('view-simple-swe')?.classList.contains('active')){document.documentElement.dataset.simpleSwePremium='1';loadData()}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',soon,{once:true});else soon();document.addEventListener('swe:rendered',soon);document.addEventListener('swe:player-profile-updated',soon);window.addEventListener('pageshow',()=>setTimeout(soon,80));setTimeout(soon,500);
})();
