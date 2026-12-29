export const ID = "flesh-massacre";
export const GRID = 100;
export const COLS = 21;
export const ROWS = 17;
export const PILLARS = [[4,3],[15,3],[4,12],[15,12]];
export const BOSS = [9,7];
export const CAGES = [[1,1],[7,1],[11,1],[18,1],[1,5],[7,4],[12,4],[18,5],[1,9],[5,7],[14,7],[18,9],[1,14],[7,12],[12,12],[18,14],[9,1],[9,12],[3,7],[16,7]];
export const hpDefault = 400;
export function waves(round) {
  if (round < 6) return [3,5].includes(round) ? 1 : 0;
  if (round <= 10) return 1;
  if (round <= 14) return 2;
  if (round <= 17) return 3;
  if (round <= 20) return 4;
  return round - 16;
}
export function rage(round) { return Math.min(4, Math.max(0, Math.floor((round-1)/5))); }
export function fresh() {
  return {version:1, combatId:null, lastRound:0, turnKey:null, wasBoss:false, bossTurns:0, overloadUntil:0, columns:PILLARS.map(()=>({known:false,activeUntil:0,readyRound:0})), pending:[], defeated:false, signature:null, acted:false};
}
export function activeCount(state) {return state.columns.filter(c=>c.activeUntil>0).length;}
export function effects(state) {
  const count=activeCount(state), full=state.overloadUntil>0;
  const r=full?0:rage(state.lastRound);
  return {count,full,r,offGuard:count>=1,enfeebled:count>=2?2:0,slowed:count>=3&&!full?1:0,stunned:full?2:0,weakness:full?3:0,actions:3+(r>=4?1:0)-(full?2:count>=3?1:0),reach:r>=2?15:10,pull:20+(r>=1?5:0),criticalPull:30+(r>=1?5:0),damageBonus:r>=3?2:0};
}
export function canActivate(s,i,round) {
  const c=s.columns[i]; return Boolean(c&&c.known&&!c.activeUntil&&round>=c.readyRound&&!s.defeated);
}
export function activate(s,i,round) {
  if(!canActivate(s,i,round)) throw new Error("Механизм неизвестен, активен или на перезарядке.");
  s.columns[i].activeUntil=s.bossTurns+1;
  if(activeCount(s)===4&&!s.overloadUntil) s.overloadUntil=s.bossTurns+1;
}
export function deactivate(s,i,round) {
  const c=s.columns[i]; if(!c?.activeUntil)return;
  c.activeUntil=0;c.readyRound=round+4;
}
export function expireAfterBoss(s,round) {
  if(s.overloadUntil&&s.bossTurns>=s.overloadUntil){
    s.columns.forEach((c,i)=>deactivate(s,i,round));s.overloadUntil=0;
  } else s.columns.forEach((c,i)=>{if(c.activeUntil&&c.activeUntil<=s.bossTurns)deactivate(s,i,round);});
}
export function rectOverlap(a,b){return a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;}
export function cellDistance(a,b) {
  const dx=Math.max(0,b.x-(a.x+a.w-1),a.x-(b.x+b.w-1)),dy=Math.max(0,b.y-(a.y+a.h-1),a.y-(b.y+b.h-1));
  return (Math.max(dx,dy)+Math.floor(Math.min(dx,dy)/2))*5;
}
