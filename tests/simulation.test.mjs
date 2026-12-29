import test from "node:test";
import assert from "node:assert/strict";
import {ID,fresh,waves} from "../scripts/rules.mjs";
const clone=structuredClone;
let seq=0, messages=[];
const col=arr=>Object.assign(arr,{get(id){return this.find(x=>x.id===id);}});
function setPath(obj,key,value){const path=key.split(".");let o=obj;for(const p of path.slice(0,-1)){o[p]??={};o=o[p];}o[path.at(-1)]=clone(value);}
function doc(data,collection){
 const d={...clone(data),id:data._id??"id"+(++seq),getFlag(scope,key){return this.flags?.[scope]?.[key];},async setFlag(scope,key,value){this.flags??={};this.flags[scope]??={};this.flags[scope][key]=clone(value);},async update(update){for(const [k,v] of Object.entries(update))setPath(this,k,v);this._source={system:clone(this.system??{})};return this;},toObject(){return clone(data);},async delete(){if(collection){const i=collection.indexOf(this);if(i>=0)collection.splice(i,1);}}};
 d._source={system:clone(d.system??{})};return d;
}
function makeActor(data){
 const a=doc(data);a.items=col((data.items??[]).map(i=>doc(i)));a.items.forEach(i=>i.delete=async()=>a.items.splice(a.items.indexOf(i),1));
 a.createEmbeddedDocuments=async(name,items)=>items.map(data=>{const i=doc(data,a.items);a.items.push(i);return i;});
 a.updateEmbeddedDocuments=async(name,updates)=>{for(const {_id,...update} of updates)await a.items.get(_id).update(update);};
 a.getTokenDocument=async(config)=>({toObject:()=>({actorId:a.id,name:a.name,texture:{src:a.img},...clone(config)})});
 return a;
}
const actors=col([]),scenes=col([]),combats=col([]);
globalThis.game={system:{id:"pf2e"},actors,scenes,combats,user:{id:"gm1",isGM:true},users:[{id:"gm1",isGM:true},{id:"gm2",isGM:true},{id:"p1",isGM:false},{id:"p2",isGM:false}],packs:new Map(),macros:[],modules:new Map(),keybindings:{register(){}}};
const conditionSlugs=["off-guard","enfeebled","slowed","stunned"];
game.packs.set("pf2e.conditionitems",{
 async getIndex(){return conditionSlugs.map(slug=>({_id:slug,name:slug,system:{slug}}));},
 async getDocument(slug){return {toObject:()=>({name:slug,type:"condition",system:{slug,value:{isValued:slug!=="off-guard",value:1}}})};}
});
globalThis.foundry={utils:{deepClone:clone}};
globalThis.canvas={scene:null};
globalThis.ui={notifications:{error(){},warn(){},info(){}}};
globalThis.Hooks={on(){},once(){}};
globalThis.Actor={async create(data){const a=makeActor(data);actors.push(a);return a;}};
globalThis.Scene={async create(data){const s=doc(data);s.tokens=col([]);s.tiles=col([]);s.walls=col([]);s.view=async()=>{canvas.scene=s;};
 s.createEmbeddedDocuments=async(type,arr)=>arr.map(data=>{const collection=({Tile:s.tiles,Token:s.tokens,Wall:s.walls})[type];const d=doc(data,collection);if(type==="Token"){d.parent=s;d.actor=data.actorLink?actors.get(data.actorId):makeActor(actors.get(data.actorId).toObject());}collection.push(d);return d;});
 s.deleteEmbeddedDocuments=async(type,ids)=>{const a=({Tile:s.tiles,Token:s.tokens,Wall:s.walls})[type];for(const id of ids)await a.get(id)?.delete();};
 scenes.push(s);return s;}};
globalThis.ChatMessage={async create(data){messages.push(data);}};
globalThis.Roll=class {constructor(formula){this.formula=formula;}async evaluate(){this.total=4;return this;}async toMessage(data,options){assert.equal(options?.create,false,"roll must not publish before whisper applied");return {...data,whisper:[],blind:false,rolls:[this.formula]};}};
const values=new Map();
game.settings={register(id,key,opts){values.set(key,clone(opts.default));},get(id,key){return values.get(key);},async set(id,key,value){values.set(key,clone(value));}};
const {registerProgress,progress}=await import("../scripts/core/progression.mjs");
registerProgress();
const {registerBoss,bossForScene,sceneForCombat,byId,allBosses}=await import("../scripts/core/registry.mjs");
const {createArena,onCombat,dispatchCombat,dispatchActor,runAction,activateColumn,inspect}=await import("../scripts/main.mjs");
test("installer, real round handler, duplicate prevention, all 20 waves and boss defeat on mock Foundry documents",async()=>{
 // Using mocked Foundry data operations; not a substitute for real PF2e runtime tests.
 await createArena();
 // Simulate an existing 1.x world (no bossId labels), customized map and walls.
 const old=scenes[0];
 for(const d of [old,...old.tokens,...actors])delete d.flags[ID].bossId;
 old.background.src="worlds/test/custom-battlemap.webp";
 const oldState=clone(old.getFlag(ID,"state")),oldWalls=old.walls.map(w=>w.id);
 await createArena();
 assert.equal(old.background.src,"worlds/test/custom-battlemap.webp");
 assert.deepEqual(old.getFlag(ID,"state"),oldState);
 assert.deepEqual(old.walls.map(w=>w.id),oldWalls);
 assert.equal(bossForScene(old).id,"flesh-butcher");
 assert.equal(allBosses().length,1);
 assert.equal(scenes.length,1);assert.equal(actors.length,2);
 const s=scenes[0];assert.equal(s.tokens.length,1);assert.equal(s.walls.length,20);
 const boss=s.tokens[0];
 const c={id:"combat1",scene:s,round:1,active:true,combatants:col([{id:"cb",tokenId:boss.id,initiative:15}]),combatant:{id:"cb",tokenId:boss.id},async createEmbeddedDocuments(type,items){for(const i of items)this.combatants.push({...i,id:"c"+(++seq)});}};
 combats.push(c);
 for(let round=1;round<=20;round++){
   c.round=round;
   await dispatchCombat(c);
   const count=s.tokens.filter(t=>t.getFlag(ID,"role")==="zombie").length;
   const expected=Array.from({length:round},(_,i)=>waves(i+1)).reduce((a,b)=>a+b,0);
   assert.equal(count,expected);
   await dispatchCombat(c);
   assert.equal(s.tokens.filter(t=>t.getFlag(ID,"role")==="zombie").length,count,"no duplicated wave");
   assert.equal(s.getFlag(ID,"state").lastRound,round);
 }
 assert.equal(s.tokens.length,37);
 assert.ok(s.tiles.some(t=>t.getFlag(ID,"role")==="warning"));
 // Four heroes at the correct pillars, real controller activations and native condition sources.
 c.started=true;
 
 for(let i=0;i<4;i++){
   const a=makeActor({name:"Hero "+i,type:"character",system:{attributes:{hp:{value:20,max:20}}}});actors.push(a);
   const p=[[400,200],[1500,200],[400,1100],[1500,1100]][i];
   const [t]=await s.createEmbeddedDocuments("Token",[{actorId:a.id,actorLink:true,x:p[0],y:p[1],width:1,height:1,name:a.name}]);
   canvas.tokens={controlled:[{document:t,actor:a}]};
   a.skills={crafting:{mod:0}};
   await inspect(i,false);
   assert.equal(s.getFlag(ID,"state").columns[i].known,false);
   await inspect(i,true);
   await activateColumn(i);
 }
 assert.equal(s.getFlag(ID,"state").columns.filter(c=>c.activeUntil).length,4);
 assert.equal(s.tiles.filter(t=>t.getFlag(ID,"role")==="liveChain").length,4);
 assert.ok(boss.actor.items.some(i=>i.getFlag(ID,"managedCondition")==="stunned"));
 assert.equal(boss.actor.system.attributes.hp.value,384);
 await boss.actor.update({"system.attributes.hp.value":0});
 await dispatchActor(boss.actor);
 assert.equal(progress().bosses["flesh-butcher"].completed,true);
 const completion=clone(progress());
 await dispatchActor(boss.actor);
 assert.deepEqual(progress(),completion,"defeat should be recorded once");
 assert.equal(s.getFlag(ID,"state").defeated,true);
 assert.ok(!s.tiles.some(t=>t.getFlag(ID,"role")==="warning"));
 c.round=21;await dispatchCombat(c);
 assert.equal(s.tokens.length,41);
 // Every message is exclusively for the two GMs; zero public messages.
 assert.ok(messages.length>0);
 for(const m of messages){
   assert.deepEqual(m.whisper,["gm1","gm2"]);
   assert.equal(m.flags[ID].visibility,"gm");
 }
 assert.equal(messages.filter(m=>m.whisper.length===0).length,0);
 for(const fragment of ["Предстоящая волна","Ход Мясника","Раунд 1","Исследование не удалось","Оковы под напряжением","Скованный Мясник повержен"]){
   assert.ok(messages.some(m=>m.content?.includes(fragment)),"missing private message: "+fragment);
 }
 assert.ok(messages.some(m=>m.flavor?.includes("Исследование колонны")&&m.rolls?.length));
 assert.ok(messages.some(m=>m.flavor?.includes("Падение клетки")&&m.rolls?.length));
 for(const fragment of ["Предстоящая волна","Раунд 1","Исследование не удалось","Оковы под напряжением","Скованный Мясник повержен"]){
   assert.ok(messages.some(m=>m.content?.includes(fragment)&&m.content.includes("Можно зачитать игрокам:")&&m.flags[ID].narration),"missing optional narration: "+fragment);
 }
 assert.ok(messages.some(m=>m.content?.includes("Подсказка GM:")));
 assert.ok(!messages.some(m=>m.whisper.length===0));
 // The replay reset clears this arena only, not the world-level victory marker.
 globalThis.window={confirm:()=>true};
 c.delete=async()=>{combats.splice(combats.indexOf(c),1);};
 await runAction(byId("flesh-butcher"),"reset",s);
 assert.equal(s.getFlag(ID,"state").defeated,false);
 assert.equal(s.tokens.length,5);
 assert.equal(boss.actor.system.attributes.hp.value,400);
 assert.deepEqual(progress(),completion);


});


test("registered boss isolation: combats route to their actual scene, not the open arena",async()=>{
 const calls=[];
 const fixture={id:"test-second",title:"Test fixture ONLY",arenaName:"Test fixture",render(){return "";},async createArena(){},async onCombat(c,s){calls.push([c.id,s.id]);},status(){return "ready";}};
 registerBoss(fixture);
 assert.throws(()=>registerBoss(fixture),/Повторная/);
 const second=await Scene.create({name:"Test",flags:{[ID]:{role:"arena",bossId:fixture.id}}});
 const unrelated=await Scene.create({name:"Outside",flags:{}});
 const first=scenes[0];canvas.scene=first;
 const otherCombat={id:"cb2",scene:second,round:2,combatants:[]};
 await dispatchCombat(otherCombat);
 assert.deepEqual(calls,[[otherCombat.id,second.id]]);
 const unrelatedCombat={id:"cb3",scene:unrelated,round:3,combatants:[{tokenId:first.tokens[0].id}]};
 assert.equal(sceneForCombat(unrelatedCombat),undefined,"explicit unrelated scene wins over stale combatant");
 await dispatchCombat(unrelatedCombat);
 assert.equal(calls.length,1);
 assert.equal(first.getFlag(ID,"state").lastRound,0);
 assert.equal(bossForScene(second),fixture);
 const unknown=await Scene.create({name:"Unknown",flags:{[ID]:{role:"arena",bossId:"unregistered"}}});
 assert.equal(bossForScene(unknown),undefined,"unknown IDs must never fall back to the butcher");
 assert.equal(sceneForCombat({scene:unknown,combatants:[]}),undefined);
});
