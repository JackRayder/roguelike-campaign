import test from "node:test";
import assert from "node:assert/strict";
import {VOWS,VOW_COST,activeVow,vowEffect,vowLive,matchDamage,hasSneakDamage,attackFormula,startVows,installVows,migrateVowIcons} from "../scripts/undead/vows.mjs";

const collection=(list=[])=>Object.assign(list,{get(id){return this.find(x=>x.id===id);}});
const makeActor=(name,type,alliance)=>({
  name,id:name,uuid:"Actor."+name,type,alliance,level:1,items:collection(),ne:100,
  hitPoints:{value:20},system:{attributes:{hp:{temp:0,tempSource:null}}},
  testUserPermission(u,p){return u.isGM||u.id==="p"&&this.type==="character";},
  getResource(){return {value:this.ne};},getFlag(){return undefined;},
  async update(changes){for(const [k,v] of Object.entries(changes))if(k==="system.attributes.hp.temp")this.system.attributes.hp.temp=v;},
  async deleteEmbeddedDocuments(_,ids){for(const id of ids){const i=this.items.get(id);if(i)await i.delete();}},
  async updateEmbeddedDocuments(_,updates){for(const {_id,...rest} of updates)await this.items.get(_id).update(rest);},
  async createEmbeddedDocuments(_,sources){
    return sources.map(data=>{
      const a=this, i={...structuredClone(data),id:"i"+(++serial),uuid:this.uuid+".Item.i"+serial,
        getFlag(scope,key){return this.flags?.[scope]?.[key];},
        async update(changes){
          for(const [k,v] of Object.entries(changes)){if(k==="name")this.name=v;
            else if(k==="img")this.img=v;
            else if(k==="system.badge.value")this.system.badge.value=v;
            else if(k==="flags.world.necroPilgrimVow")this.flags.world.necroPilgrimVow=v;}
        },
        async delete(){
          const hp=a.system.attributes.hp;
          if(hp.tempSource===this.id){hp.temp=0;hp.tempSource=null;}
          a.items.splice(a.items.indexOf(this),1);
        }};
      a.items.push(i);
      const rule=i.system?.rules?.find(r=>r.key==="TempHP");
      if(rule&&rule.value>a.system.attributes.hp.temp){a.system.attributes.hp.temp=rule.value;a.system.attributes.hp.tempSource=i.id;}
      return i;
    });
  }
});
let serial=0;
function setup(){
  const p={id:"p",isGM:false}, gm={id:"gm",isGM:true}, outsider={id:"other",isGM:false};
  const a=makeActor("rogue","character","party"), b=makeActor("enemy","npc","opposition"), ally=makeActor("ally","character","party");
  for(const [kind,v] of Object.entries(VOWS))a.items.push({id:kind,name:v.name,type:"action",img:v.img,getFlag:()=>null});
  a.items.push({id:"sneak",uuid:a.uuid+".Item.sneak",slug:"sneak-attack",name:"Скрытая атака",type:"feat",getFlag:()=>null});
  const scene={id:"scene",tokens:collection()};
  for(const actor of [a,b,ally]){
    const t={id:actor.id,uuid:"Scene.scene.Token."+actor.id,documentName:"Token",name:actor.name,actor,parent:scene};
    scene.tokens.push(t);
  }
  const [s,t,friend]=scene.tokens;
  const c={id:"fight",round:1,turn:0,started:true,scene,combatants:collection(scene.tokens.map(x=>({id:x.id,token:x})))};
  c.combatant=c.combatants[0];
  const users=collection([gm,p,outsider]);users.activeGM=gm;
  const hooks={},messages=[],damages=[],shown=[];
  let queue=Promise.resolve();
  globalThis.game={users,user:gm,actors:collection([a,b,ally]),scenes:collection([scene]),combat:c,combats:collection([c]),settings:{get:()=> "doubledamage"}};
  globalThis.fromUuid=async uuid=>scene.tokens.find(x=>x.uuid===uuid);
  globalThis.ChatMessage={getSpeaker:()=>({}),create:async m=>{messages.push(m);return m;}};
  globalThis.Roll=class {constructor(formula){this.formula=formula;} async evaluate(){this.total=8;return this;}};
  const env={on:(e,fn)=>{(hooks[e]??=[]).push(fn);},enqueue:(fn,fail)=>queue=queue.then(fn).catch(fail),
    active:()=>true,energy:x=>({value:x.ne}),setEnergy:async(x,n)=>{x.ne=n;},canSpend:(x,n)=>x.ne>=n,dead:x=>x.hitPoints.value<=0,
    damageRoll:async formula=>({formula,total:formula.includes("2 *")?14:7}),damage:async(t,r)=>{damages.push([t.uuid,r.formula]);},
    show:async(r,a,flavor)=>{shown.push(flavor);}};
  startVows(env);
  const event=async(e,...args)=>{for(const fn of hooks[e]??[])fn(...args);await queue;};
  const msg=(from,to,ctx,extra={})=>({id:"m"+(++serial),speaker:{scene:scene.id,token:from.id},token:from,rolls:[{options:{}}],
    flags:{pf2e:{context:{target:{token:to.uuid},...ctx},origin:{uuid:from.actor.uuid+".Item.weapon"},...extra}},getFlag:()=>null});
  const req=async(kind,user="p")=>event("createChatMessage",{id:"req"+(++serial),getFlag:(scope,key)=>key==="necroVowRequest"?{kind,caster:s.uuid}:null},{},user);
  const check=(from,to,outcome="success",type="attack-roll")=>msg(from,to,{type,action:"strike",outcome});
  const hitDamage=(from,to,outcome="success",dice=[{category:"precision",source:a.uuid+".Item.sneak",diceNumber:1,enabled:true,ignored:false}])=>
    msg(from,to,{type:"damage-roll",sourceType:"attack",outcome},{strike:{damaging:true},dice});
  const emit=m=>event("createChatMessage",m,{},"p");
  const st=()=>vowEffect(a)?.getFlag("world","necroPilgrimVow");
  return {a,b,ally,s,t,friend,c,event,req,check,hitDamage,emit,st,messages,damages,shown};
}
test("attack vow costs 20, requires proven sneak damage on distinct matching successful Strikes; crit doubles automatically",async()=>{
  const x=setup();
  await x.req("vowAttack");
  assert.equal(x.a.ne,100-VOW_COST);assert.equal(x.st().progress,0);assert.ok(activeVow(x.a));
  await x.req("vowGuard");assert.equal(x.a.ne,80);
  await x.emit(x.hitDamage(x.s,x.t));assert.equal(x.st().progress,0,"old damage without check is not counted");
  await x.emit(x.check(x.s,x.t,"failure"));await x.emit(x.hitDamage(x.s,x.t));assert.equal(x.st().progress,0);
  await x.emit(x.check(x.s,x.t));
  await x.emit(x.hitDamage(x.s,x.t,"success",[{category:"precision",slug:"other-precision",diceNumber:1,enabled:true}]));
  assert.equal(x.st().progress,0);
  await x.emit(x.hitDamage(x.s,x.t));assert.equal(x.st().progress,1);
  await x.emit(x.hitDamage(x.s,x.t));assert.equal(x.st().progress,1,"duplicate damage click");
  await x.emit(x.check(x.s,x.t,"criticalSuccess"));
  await x.emit(x.hitDamage(x.s,x.t,"criticalSuccess"));
  assert.equal(x.st(),undefined);assert.equal(x.a.ne,80);
  assert.deepEqual(x.damages,[[x.t.uuid,attackFormula(true)]]);
  await x.emit(x.hitDamage(x.s,x.t,"criticalSuccess"));assert.equal(x.damages.length,1);
});
test("guard counts only hostile missed attacks, repeated messages count once; temporary HP uses a native source",async()=>{
  const x=setup();await x.req("vowGuard");
  await x.emit(x.check(x.friend,x.s,"failure"));assert.equal(x.st().progress,0);
  await x.emit(x.check(x.t,x.s,"success"));assert.equal(x.st().progress,0);
  const fail=x.check(x.t,x.s,"failure");await x.emit(fail);await x.emit(fail);assert.equal(x.st().progress,1);
  await x.emit(x.check(x.t,x.s,"criticalFailure","spell-attack-roll"));
  assert.equal(x.st(),undefined);assert.equal(x.a.system.attributes.hp.temp,8);
  assert.equal(x.a.items.find(i=>i.getFlag("world","necroPilgrimReward")).system.rules[0].key,"TempHP");
  x.c.started=false;await x.event("updateCombat",x.c);
  assert.equal(x.a.system.attributes.hp.temp,0);assert.equal(x.a.items.some(i=>i.getFlag("world","necroPilgrimReward")),false);
});
test("existing higher temporary HP is not replaced or erased",async()=>{
  const x=setup();x.a.system.attributes.hp.temp=12;x.a.system.attributes.hp.tempSource="other";
  await x.req("vowGuard");await x.emit(x.check(x.t,x.s,"failure"));await x.emit(x.check(x.t,x.s,"failure"));
  assert.equal(x.a.system.attributes.hp.temp,12);x.c.started=false;await x.event("updateCombat",x.c);assert.equal(x.a.system.attributes.hp.temp,12);
});
test("expiration, ownership, insufficient energy and wrong turn",async()=>{
  const x=setup();await x.req("vowAttack","other");assert.equal(x.st(),undefined);
  x.a.ne=19;await x.req("vowAttack");assert.equal(x.a.ne,19);assert.equal(x.st(),undefined);
  x.a.ne=100;x.c.combatant=x.c.combatants[1];await x.req("vowAttack");assert.equal(x.st(),undefined);
  x.c.combatant=x.c.combatants[0];await x.req("vowAttack");
  x.c.round=3;await x.event("updateCombat",x.c);assert.ok(activeVow(x.a));
  x.c.round=4;await x.event("updateCombat",x.c);assert.equal(x.st(),undefined);assert.equal(x.a.ne,80);
});
test("helpers reject the wrong damage degree and ignored precision; crit supports both PF2e settings",()=>{
  assert.equal(matchDamage({pending:{id:"a",target:"t",item:"w",degree:3},seen:[]},{target:"t",item:"w",degree:2}),null);
  assert.equal(hasSneakDamage({flags:{pf2e:{dice:[{slug:"sneak-attack",category:"precision",diceNumber:1,enabled:true,ignored:true}]}}},{items:[]}),false);
  assert.equal(attackFormula(false),"{2d6[spirit]}");assert.equal(attackFormula(true,true),"{4d6[spirit]}");
});
test("GM grant only creates two items on selected actor, grants owner observer macro permissions, is idempotent",async()=>{
  const x=setup();x.a.items.splice(0,2);
  globalThis.game.macros=collection();globalThis.ui={notifications:{warn:()=>{},info:()=>{}}};
  globalThis.Macro={create:async data=>{
    const m={...data,id:"macro"+(++serial),uuid:"Macro."+serial,getFlag(scope,key){return this.flags?.[scope]?.[key];},async update(changes){Object.assign(this,changes);}};
    game.macros.push(m);return m;}};
  await installVows(x.a);await installVows(x.a);
  assert.equal(game.macros.length,2);assert.equal(x.a.items.filter(i=>i.type==="action").length,2);
  assert.equal(x.ally.items.length,0);assert.ok(game.macros.every(m=>m.ownership.p===2&&m.ownership.default===0));
  assert.ok(game.macros.every(m=>m.command.includes("api.run(")));
  const attack=x.a.items.find(i=>i.name===VOWS.vowAttack.name);
  const guard=x.a.items.find(i=>i.name===VOWS.vowGuard.name);
  const attackMacro=game.macros.find(m=>m.name===attack.name), guardMacro=game.macros.find(m=>m.name===guard.name);
  assert.equal(attack.img,VOWS.vowAttack.img);assert.equal(guard.img,VOWS.vowGuard.img);
  attack.img=VOWS.vowAttack.previousImg;attackMacro.img=VOWS.vowAttack.previousImg;
  guard.img="custom/guard.webp";guardMacro.img="custom/guard-macro.webp";
  await installVows(x.a);
  assert.equal(attack.img,VOWS.vowAttack.img);assert.equal(attackMacro.img,VOWS.vowAttack.img);
  assert.equal(guard.img,"custom/guard.webp");assert.equal(guardMacro.img,"custom/guard-macro.webp");
  assert.equal(game.macros.length,2);assert.equal(x.a.items.filter(i=>i.type==="action").length,2);
});
test("guard completes even if PF2e's native TempHP update is delayed past effect creation",async()=>{
  const x=setup();
  const create=x.a.createEmbeddedDocuments.bind(x.a);
  let deferred, grants=0;
  x.a.createEmbeddedDocuments=async (type,sources)=>{
    const old={...x.a.system.attributes.hp}, items=await create(type,sources);
    if(sources.some(s=>s.flags?.world?.necroPilgrimReward)){
      grants++;
      deferred={...x.a.system.attributes.hp};
      Object.assign(x.a.system.attributes.hp,old);
    }
    return items;
  };
  await x.req("vowGuard");
  await x.emit(x.check(x.t,x.s,"failure"));
  const fail=x.check(x.t,x.s,"failure");
  await x.emit(fail);
  assert.equal(grants,1);
  assert.equal(x.a.system.attributes.hp.temp,0,"synthetic actor HP is temporarily stale");
  assert.equal(x.st(),undefined,"the finished oath is removed despite stale HP");
  assert.equal(x.messages.some(m=>m.content?.includes("Обет: ошибка")),false);
  Object.assign(x.a.system.attributes.hp,deferred);
  await x.event("updateActor",x.a);
  await x.emit(fail);
  assert.equal(grants,1);
  assert.equal(x.a.system.attributes.hp.temp,8);
});
test("a previously completed but stuck vow is recovered without reapplying its blessing",async()=>{
  const x=setup();await x.req("vowGuard");
  const vow=vowEffect(x.a);
  await vow.update({"flags.world.necroPilgrimVow":{...x.st(),progress:2},name:"Обет стойкости 2/2"});
  await x.a.createEmbeddedDocuments("Item",[{name:"Обет стойкости — благословение",type:"effect",
    system:{rules:[{key:"TempHP",value:8}]},flags:{world:{necroPilgrimReward:{combat:x.c.id,token:x.s.uuid}}}}]);
  assert.equal(activeVow(x.a),null,"a completed vow no longer blocks abilities");
  await x.event("canvasReady");
  assert.equal(x.st(),undefined);assert.equal(x.a.system.attributes.hp.temp,8);
  assert.equal(x.a.items.filter(i=>i.getFlag("world","necroPilgrimReward")).length,1);
  assert.equal(x.a.ne,80);
});
test("a later larger blessing can replace the prior source without erasing its temporary HP",async()=>{
  const x=setup();await x.req("vowGuard");
  await x.emit(x.check(x.t,x.s,"failure"));await x.emit(x.check(x.t,x.s,"failure"));
  assert.equal(x.a.system.attributes.hp.temp,8);
  globalThis.Roll=class {async evaluate(){this.total=11;return this;}};
  await x.req("vowGuard");
  await x.emit(x.check(x.t,x.s,"failure"));await x.emit(x.check(x.t,x.s,"failure"));
  await x.event("updateActor",x.a);
  assert.equal(x.a.system.attributes.hp.temp,11);
  assert.equal(x.a.items.filter(i=>i.getFlag("world","necroPilgrimReward")).length,1);
  x.c.started=false;await x.event("updateCombat",x.c);
  assert.equal(x.a.system.attributes.hp.temp,0);
});
test("a delayed second blessing is not removed while the actor still reports the previous source",async()=>{
  const x=setup();await x.req("vowGuard");
  await x.emit(x.check(x.t,x.s,"failure"));await x.emit(x.check(x.t,x.s,"failure"));
  globalThis.Roll=class {async evaluate(){this.total=11;return this;}};
  const create=x.a.createEmbeddedDocuments.bind(x.a);
  let deferred;
  x.a.createEmbeddedDocuments=async (type,sources)=>{
    const old={...x.a.system.attributes.hp}, items=await create(type,sources);
    if(sources.some(s=>s.flags?.world?.necroPilgrimReward)){
      deferred={...x.a.system.attributes.hp};
      Object.assign(x.a.system.attributes.hp,old);
    }
    return items;
  };
  await x.req("vowGuard");
  await x.emit(x.check(x.t,x.s,"failure"));await x.emit(x.check(x.t,x.s,"failure"));
  await x.event("updateActor",x.a);
  assert.equal(x.a.items.filter(i=>i.getFlag("world","necroPilgrimReward")).length,2,"new grant must survive stale old source");
  assert.equal(x.a.system.attributes.hp.temp,8);
  Object.assign(x.a.system.attributes.hp,deferred);
  await x.event("updateActor",x.a);
  assert.equal(x.a.system.attributes.hp.temp,11);
  assert.equal(x.a.items.filter(i=>i.getFlag("world","necroPilgrimReward")).length,1);
});

test("icon migration updates only module-managed defaults, preserves state and custom art",async()=>{
  const x=setup();
  await x.req("vowGuard");
  const vow=vowEffect(x.a);
  assert.equal(vow.img,VOWS.vowGuard.img);
  const st=structuredClone(x.st());
  vow.img=VOWS.vowGuard.oldImg;
  const [attack,guard,unrelated,blessing]=await x.ally.createEmbeddedDocuments("Item",[
    {name:VOWS.vowAttack.name,type:"action",img:VOWS.vowAttack.previousImg,flags:{"flesh-massacre":{vowAbility:"vowAttack"}}},
    {name:VOWS.vowGuard.name,type:"feat",img:"custom/guard.webp",flags:{"flesh-massacre":{vowAbility:"vowGuard"}}},
    {name:"Unrelated",type:"action",img:VOWS.vowAttack.oldImg},
    {name:"Обет стойкости — благословение",type:"effect",img:VOWS.vowGuard.oldImg,system:{rules:[{key:"TempHP",value:8}]},flags:{world:{necroPilgrimReward:{combat:x.c.id}}}}
  ]);
  const oldMacro={img:VOWS.vowAttack.previousImg,getFlag:()=>"vowAttack",async update(d){Object.assign(this,d);}};
  const customMacro={img:"custom/macro.webp",getFlag:()=>"vowGuard",async update(d){Object.assign(this,d);}};
  await migrateVowIcons([x.a,x.ally],[oldMacro,customMacro]);
  await migrateVowIcons([x.a,x.ally],[oldMacro,customMacro]);
  assert.equal(vow.img,VOWS.vowGuard.img);assert.deepEqual(x.st(),st);assert.equal(x.a.ne,80);
  assert.equal(attack.img,VOWS.vowAttack.img);assert.equal(guard.img,"custom/guard.webp");
  assert.equal(unrelated.img,VOWS.vowAttack.oldImg);assert.equal(blessing.img,VOWS.vowGuard.img);
  assert.equal(x.ally.items.length,4);assert.equal(x.ally.system.attributes.hp.temp,8);
  assert.equal(oldMacro.img,VOWS.vowAttack.img);assert.equal(customMacro.img,"custom/macro.webp");
});
test("active vows and blessings use the new icon even before old ability art is migrated",async()=>{
  const x=setup();
  x.a.items.find(i=>i.name===VOWS.vowGuard.name).img=VOWS.vowGuard.oldImg;
  await x.req("vowGuard");assert.equal(vowEffect(x.a).img,VOWS.vowGuard.img);
  await x.emit(x.check(x.t,x.s,"failure"));await x.emit(x.check(x.t,x.s,"failure"));
  assert.equal(x.a.items.find(i=>i.getFlag("world","necroPilgrimReward")).img,VOWS.vowGuard.img);
});

test("v2.3.2 artwork is upgraded to the most recent holy dagger on active vows",async()=>{
  const x=setup();
  x.a.items.find(i=>i.name===VOWS.vowAttack.name).img=VOWS.vowAttack.previousImg;
  await x.req("vowAttack");
  const vow=vowEffect(x.a);
  assert.equal(vow.img,VOWS.vowAttack.img);
  vow.img=VOWS.vowAttack.previousImg;
  const st=structuredClone(x.st());
  await migrateVowIcons([x.a],[]);
  assert.equal(vow.img,VOWS.vowAttack.img);
  assert.deepEqual(x.st(),st);assert.equal(x.a.ne,80);
});
