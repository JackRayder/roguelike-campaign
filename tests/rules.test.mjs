import test from "node:test";
import assert from "node:assert/strict";
import {PILLARS,CAGES,COLS,ROWS,BOSS,waves,rage,fresh,activeCount,effects,canActivate,activate,deactivate,expireAfterBoss,rectOverlap,cellDistance} from "../scripts/rules.mjs";
test("approved wave schedule, infinite rampage",()=>{
  assert.deepEqual(Array.from({length:20},(_,i)=>waves(i+1)),[0,0,1,0,1,1,1,1,1,1,2,2,2,2,3,3,3,4,4,4]);
  assert.equal(Array.from({length:20},(_,i)=>waves(i+1)).reduce((a,b)=>a+b),36);
  assert.equal(waves(21),5);assert.equal(waves(30),14);assert.equal(waves(100),84);
});
test("rage breakpoints",()=>{
  assert.deepEqual([1,5,6,10,11,15,16,20,21,30].map(rage),[0,0,1,1,2,2,3,3,4,4]);
  const s=fresh();s.lastRound=21;assert.equal(effects(s).actions,4);assert.equal(effects(s).reach,15);assert.equal(effects(s).pull,25);assert.equal(effects(s).damageBonus,2);
});
test("columns study, activation, cooldown, full overload",()=>{
  const s=fresh();s.lastRound=16;s.bossTurns=8;
  assert.equal(canActivate(s,0,16),false);
  assert.throws(()=>activate(s,0,16));
  for(let i=0;i<4;i++){s.columns[i].known=true;activate(s,i,16);assert.equal(activeCount(s),i+1);}
  assert.equal(effects(s).full,true);assert.equal(effects(s).actions,1);assert.equal(effects(s).weakness,3);assert.equal(effects(s).damageBonus,0);
  assert.equal(canActivate(s,0,16),false);
  expireAfterBoss(s,16);assert.equal(activeCount(s),4,"not expired before next boss turn");
  s.bossTurns++;expireAfterBoss(s,17);assert.equal(activeCount(s),0);assert.equal(effects(s).full,false);
  assert.equal(canActivate(s,0,20),false);assert.equal(canActivate(s,0,21),true);
  activate(s,0,21);deactivate(s,0,21);assert.equal(canActivate(s,0,24),false);assert.equal(canActivate(s,0,25),true);
});
test("partial conditions",()=>{
  const s=fresh();s.lastRound=10;
  for(let i=0;i<3;i++){s.columns[i].known=true;activate(s,i,10);}
  const e=effects(s);assert.equal(e.offGuard,true);assert.equal(e.enfeebled,2);assert.equal(e.slowed,1);assert.equal(e.actions,2);
});
test("arena valid zones within bounds, not pillars or boss",()=>{
  const b={x:BOSS[0],y:BOSS[1],w:3,h:3};
  for(const [x,y] of CAGES){
    const a={x,y,w:2,h:2};
    assert.ok(x>=0&&y>=0&&x+2<=COLS&&y+2<=ROWS);
    assert.ok(!rectOverlap(a,b),`cage overlaps boss ${x},${y}`);
    assert.ok(PILLARS.every(([px,py])=>!rectOverlap(a,{x:px,y:py,w:2,h:2})),`cage overlaps pillar ${x},${y}`);
  }
});
test("grid distance 5-10-5 diagonal",()=>{
  const a={x:0,y:0,w:1,h:1};
  assert.equal(cellDistance(a,{x:1,y:1,w:1,h:1}),5);
  assert.equal(cellDistance(a,{x:2,y:2,w:1,h:1}),15);
  assert.equal(cellDistance(a,{x:3,y:3,w:1,h:1}),20);
  assert.equal(cellDistance(a,{x:2,y:0,w:2,h:2}),10);
});
