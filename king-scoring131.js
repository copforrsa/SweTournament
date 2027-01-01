/* SWÉ — barème Roi du terrain, source commune admin / live / archives.
   Le nouveau barème s'applique à partir du 27/12/2026, sans réécrire les anciennes éditions. */
(function(root){
'use strict';
const FOUR_POINTS_FROM='2026-10-24',OPENING_THREE_FROM='2026-12-27',CROWN_OPENING_THREE_FROM='2027-01-01';
const key=v=>String(v??'');
const isCrown=t=>t?.format==='swe_crown';
const isKing=t=>isCrown(t)||t?.format==='king_of_pitch'||t?.rotation_mode==='king_of_pitch';
const date=t=>key(t?.tournament_date||t?.date).slice(0,10);
const current=t=>isKing(t)&&!isCrown(t)&&date(t)>=OPENING_THREE_FROM;
const crownOpeningThree=t=>isCrown(t)&&(!date(t)||date(t)>=CROWN_OPENING_THREE_FROM);
const royal=(t,m)=>isKing(t)&&!m?.king_custom_match&&(m?.rotation_role==='king'||
 (t?.king_pitch_id&&m?.pitch_id&&key(m.pitch_id)===key(t.king_pitch_id))||
 key(m?.pitch).trim().toLocaleLowerCase('fr')==='carrefour');
const order=m=>Number(m?.match_order)>0?Number(m.match_order):Infinity;
const round=m=>Number(key(m?.round_label).match(/\btour\s*(\d+)\b/i)?.[1])||0;
function create(t,matches=[],{legacyTieBreak=true}={}){
 const crown=isCrown(t),king=isKing(t),modern=current(t),four=king&&date(t)>=FOUR_POINTS_FROM;
 const onKing=m=>royal(t,m);
 const all=(matches||[]).filter(m=>!t?.id||!m?.tournament_id||key(m.tournament_id)===key(t.id));
 const first=all.filter(onKing).map((m,i)=>({m,i})).sort((a,b)=>order(a.m)-order(b.m)||a.i-b.i)[0]?.m;
 const isOpening=m=>{
  if(!onKing(m))return false;
  const r=round(m);if(r)return r===1;
  const perRound=Number(t?.rotation_state?.matches_per_round)||(crown?3:0);
  if(perRound>0&&Number.isFinite(order(m)))return order(m)<=perRound;
  return !!first&&(m===first||(m?.id!=null&&key(m.id)===key(first.id)));
 };
 const standardVictoryPoints=m=>crown?(onKing(m)&&!(crownOpeningThree(t)&&isOpening(m))?4:3):four&&onKing(m)&&!(modern&&isOpening(m))?4:3;
 // Explicit decisions by the organizer for a replay/manual allocation. Stored on
 // this tournament only, and ignored if the winning team or score changes.
 const pointDecision=m=>{
  const decision=modern?t?.rotation_state?.king_points_overrides?.[key(m?.id)]:null;
  if(!decision||m?.status!=='finished'||!decision.winner_team_id||winner(m)!==decision.winner_team_id)return null;
  const points=Number(decision.points);
  return Number.isInteger(points)&&points>=3&&points<=4?{points,reason:key(decision.reason)}:null;
 };
 const victoryPoints=m=>pointDecision(m)?.points??standardVictoryPoints(m);
 // La conservation du trône en cas de nul n'est pas une victoire. Le premier TAB,
 // ainsi que les autres départages de rotation, désignent réellement un vainqueur.
 const winner=m=>{
  const h=Number(m?.home_score||0),a=Number(m?.away_score||0);
  if(h>a)return m.home_team_id;if(a>h)return m.away_team_id;
  if(crown||!king||(!modern&&!legacyTieBreak))return null;
  if(modern&&(m?.tie_break_method_used==='king_retains'||(onKing(m)&&!isOpening(m))))return null;
  return [m?.home_team_id,m?.away_team_id].some(id=>id!=null&&key(id)===key(m?.tie_break_winner_team_id))?m.tie_break_winner_team_id:null;
 };
 const regularLegend=crown?(crownOpeningThree(t)?'Carrefour : 3 pts au premier match, 4 pts par victoire ensuite · Mercedes ou Boulogne : 3 pts par victoire · nul : 1 pt · défaite : 0 pt. Aucun départage.':'Roi du terrain : victoire Carrefour 4 pts · victoire Mercedes ou Boulogne 3 pts · nul 1 pt · défaite 0 pt. Aucun départage.'):modern?'Carrefour : 3 pts au premier match, 4 pts par victoire ensuite · autres terrains et matchs personnalisés : 3 pts · nul : 1 pt · défaite : 0 pt.':four?'Carrefour : 4 pts par victoire officielle · autres terrains et matchs personnalisés : 3 pts · nul : 1 pt · défaite : 0 pt.':'Victoire : 3 pts · nul : 1 pt · défaite : 0 pt.';
 const legend=regularLegend+(modern&&Object.keys(t?.rotation_state?.king_points_overrides||{}).length?' · Bonus exceptionnel attribué par l’organisateur, précisé sur la feuille du match.':'');
 return {king,crown,modern,four,onKing,isOpening,victoryPoints,pointDecision,winner,legend};
}
root.SWEKingScoring={create,isKing,isCrown,current,crownOpeningThree};
if(typeof module==='object'&&module.exports)module.exports=root.SWEKingScoring;
})(typeof window==='object'?window:globalThis);
