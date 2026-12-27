/* Live Roi du terrain: rounds, pitch slots and reigning king (not the points leader). */
(function(root){
'use strict';
const key=v=>String(v??'');
const done=m=>!!(m?.finished_at||m?.status==='finished');
const status=m=>done(m)?'finished':m&&(m.started_at||['started','live','in_progress'].includes(key(m.status)))?'live':'scheduled';
const order=m=>Number(m?.match_order)||0;
function matchCounts(matches=[]){const counts={all:matches.length,live:0,finished:0,scheduled:0};for(const m of matches)counts[status(m)]++;return counts;}
const explicitRound=m=>Number(key(m?.round_label).match(/\btour\s*(\d+)\b/i)?.[1])||0;
const validTeam=(m,id)=>!!id&&[m.home_team_id,m.away_team_id].some(v=>key(v)===key(id));
const role=(m,scoring)=>{
 if(scoring.onKing(m))return 'king';
 // The role comes from the actual pitch allocation rather than the slot number.
 if(['middle','stream'].includes(m.rotation_role))return m.rotation_role;
 const pitch=key(m.pitch).toLocaleLowerCase('fr');
 return pitch.includes('mercedes')?'middle':pitch.includes('boulogne')?'stream':'other';
};
function create(tour,teams,matches,scoring){
 const count=Number(tour.rotation_state?.team_count)||teams.length;
 const expected=Math.min(3,Math.max(1,Number(tour.rotation_state?.matches_per_round)||Math.floor(count/2)||1));
 const pitchRoles=expected===3?['king','middle','stream']:expected===2?['king','stream']:['king'];
 const ordered=[...matches].sort((a,b)=>order(a)-order(b));
 const custom=ordered.filter(m=>m.king_custom_match);
 const official=ordered.filter(m=>!m.king_custom_match);
 const byRound=new Map();
 official.forEach((m,i)=>{
  const n=explicitRound(m)||Math.floor(i/expected)+1;
  if(!byRound.has(n))byRound.set(n,[]);
  byRound.get(n).push(m);
 });
 const rolesByMatch=new Map();
 const pitchNames=new Map();
 official.forEach(m=>{
  let r=role(m,scoring);
  if(expected===2&&r==='middle')r='stream';
  rolesByMatch.set(key(m.id),r);
  if(r!=='other'&&m.pitch)pitchNames.set(r,m.pitch);
 });
 const rounds=[...byRound].sort(([a],[b])=>a-b).map(([number,list])=>{
  const slots=pitchRoles.map(r=>({role:r,match:list.find(m=>rolesByMatch.get(key(m.id))===r)||null}));
  // Do not discard an unusual historical or manually allocated official fixture.
  const placed=new Set(slots.filter(s=>s.match).map(s=>key(s.match.id)));
  for(const m of list)if(!placed.has(key(m.id))){
   const vacant=slots.find(s=>!s.match);
   if(vacant)vacant.match=m;else slots.push({role:rolesByMatch.get(key(m.id)),match:m});
  }
  const max=Math.max(expected,list.length);
  const completed=list.filter(done).length,active=list.some(m=>status(m)==='live');
  const stage=completed===max?'finished':active||completed>0?'live':'scheduled';
  const playing=new Set(list.flatMap(m=>[key(m.home_team_id),key(m.away_team_id)]));
  const idle=teams.filter(t=>!playing.has(key(t.id)));
  const rest=count%2===1&&list.length===expected&&idle.length===1?idle[0].id:null;
  return {number,matches:list,slots,expected:max,completed,status:stage,counts:matchCounts(list),rest,kingMatch:slots.find(s=>s.role==='king'&&s.match)?.match||null};
 });
 // A draw on Carrefour keeps the previous holder; no winner is invented.
 // The server's holder is a fallback ONLY for the current round / old data, never for historical rounds.
 let holder=null;
 const currentNumber=Number(tour.rotation_state?.round)||rounds.at(-1)?.number||1;
 const serverHolder=tour.rotation_state?.king_holder_team_id;
 for(const r of rounds){
  const m=r.kingMatch;
  if(!holder&&r.number===currentNumber&&m&&validTeam(m,serverHolder)&&!done(m))holder=serverHolder;
  r.holderBefore=holder;
  if(m&&done(m)){
   const result=scoring.winner(m);
   if(validTeam(m,result))holder=result;
   else if(scoring.crown)holder=null;
   else if(validTeam(m,m.tie_break_winner_team_id))holder=m.tie_break_winner_team_id;
   else if(!scoring.isOpening(m)&&validTeam(m,holder)){} // retain existing title
   else if(r.number===currentNumber&&validTeam(m,serverHolder))holder=serverHolder;
   else holder=null;
  }
  r.holderAfter=holder;
  r.kingDecided=!!(m&&done(m)&&validTeam(m,holder));
 }
 return {rounds:rounds.reverse(),custom,expected,holder:holder||null,pitchNames,rolesByMatch,counts:matchCounts(matches)};
}
root.SWELiveKingRounds={create,status,matchCounts};
if(typeof module==='object'&&module.exports)module.exports=root.SWELiveKingRounds;
})(typeof window==='object'?window:globalThis);
