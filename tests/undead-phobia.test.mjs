import test from "node:test";
import assert from "node:assert/strict";
import {consequence,degree,validDC,gate,rollOutcome,nextTurnRound,effectExpired,PRESETS,ICON} from "../scripts/undead/phobia.mjs";

const actor={id:"char",uuid:"Actor.char"};
const token={id:"token",uuid:"Scene.scene.Token.token",parent:{id:"scene"},actor};
const enemy={id:"e",uuid:"Scene.scene.Token.e",parent:{id:"scene"}};
const combat={id:"fight",started:true,round:3,turn:0,turns:[{token:enemy},{token}]};
const req={owner:"player",dc:20};
function roll(d="failure",mods={}){
  return {author:{id:"player"},speaker:{token:"token",scene:"scene"},rolls:[{options:{degreeOfSuccess:1}}],
    flags:{pf2e:{context:{type:"saving-throw",dc:{value:20},options:["necro:internal-save","necro:phobia:request"],outcome:d}}},
    getFlag:(scope,key)=>scope==="flesh-massacre"&&key==="phobiaRoll"?"request":undefined,...mods};
}
test("five fixed pyrophobia DCs and configurable magic DC; icon is original module asset",()=>{
  assert.deepEqual(Object.keys(PRESETS).map(Number),[10,15,20,25,30]);
  for(const n of [1,15,20,47,100])assert.ok(validDC(n));
  for(const n of [-1,0,1.5,101,NaN,"15"])assert.equal(validDC(n),false);
  assert.equal(ICON,"modules/flesh-massacre/assets/undead/pyrophobia.webp");
});
test("all reactions and critical failure outcomes, no invalid choices or forced retreat",()=>{
  assert.deepEqual(consequence(1,"retreat"),{choice:"retreat",frightened:0,slowed:0,retreat:true});
  assert.deepEqual(consequence(0,"retreat"),{choice:"retreat",frightened:1,slowed:0,retreat:true});
  assert.deepEqual(consequence(1,"control"),{choice:"control",frightened:0,slowed:1,retreat:false});
  assert.deepEqual(consequence(0,"control"),{choice:"control",frightened:1,slowed:1,retreat:false});
  assert.deepEqual(consequence(1,"suppress"),{choice:"suppress",frightened:2,slowed:0,retreat:false});
  assert.deepEqual(consequence(0,"suppress"),{choice:"suppress",frightened:3,slowed:0,retreat:false});
  assert.equal(consequence(0,"retreat",false),null);
  assert.equal(consequence(2,"suppress"),null);
  assert.equal(consequence(1,"__proto__"),null);
});
test("one check per round and critical success immune only for that encounter",()=>{
  assert.equal(gate(undefined,combat),null);
  assert.ok(gate({combat:"fight",round:3,immune:false},combat));
  assert.equal(gate({combat:"fight",round:2,immune:false},combat),null);
  assert.ok(gate({combat:"fight",round:1,immune:true},combat));
  assert.equal(gate({combat:"other",round:3,immune:true},combat),null);
  assert.equal(gate({combat:"fight",round:3,immune:true},{...combat,started:false}),null);
});
test("native PF2e degree and dice accepted only from requested player, token, DC and unique check",()=>{
  for(const [d,n] of [["criticalFailure",0],["failure",1],["success",2],["criticalSuccess",3]])assert.equal(rollOutcome(roll(d),req,"request",token,"player"),n);
  assert.equal(degree("critical-success"),3);
  assert.equal(rollOutcome(roll(),req,"request",token,"other"),null);
  assert.equal(rollOutcome(roll("failure",{author:{id:"other"}}),req,"request",token,"player"),null);
  assert.equal(rollOutcome(roll("failure",{speaker:{token:"different",scene:"scene"}}),req,"request",token,"player"),null);
  assert.equal(rollOutcome(roll(),{...req,dc:19},"request",token,"player"),null);
  assert.equal(rollOutcome(roll(),req,"other",token,"player"),null);
  const a=roll();a.flags.pf2e.context.isReroll=true;
  assert.equal(rollOutcome(a,req,"request",token,"player"),null);
  const b=roll();b.flags.pf2e.context.options=[];
  assert.equal(rollOutcome(b,req,"request",token,"player"),null);
});
test("retreat/slowed last through next own turn, including checking on own current turn or after it",()=>{
  assert.equal(nextTurnRound(combat,token),3);
  assert.equal(nextTurnRound({...combat,turn:1},token),4);
  assert.equal(nextTurnRound({...combat,turn:2},token),4);
  const st={combat:"fight",until:4};
  assert.equal(effectExpired(st,{...combat,round:3,turn:2},token),false);
  assert.equal(effectExpired(st,{...combat,round:4,turn:0},token),false);
  assert.equal(effectExpired(st,{...combat,round:4,turn:1},token),false);
  assert.equal(effectExpired(st,{...combat,round:4,turn:2},token),true);
  assert.equal(effectExpired(st,{...combat,round:5,turn:0},token),true);
  assert.equal(effectExpired(st,{...combat,started:false},token),true);
  assert.equal(effectExpired(st,null,token),true);
  assert.equal(effectExpired({combat:null},null,token),false);
});

test("GM workflow creates a private request, consumes a validated save and applies the player's single choice",async()=>{
  const {startPhobia,openPhobia}=await import("../scripts/undead/phobia.mjs");
  const collection=xs=>Object.assign(xs,{get:id=>xs.find(x=>x.id===id)});
  const gm={id:"gm",name:"GM",active:true,isGM:true},p={id:"player",name:"Player",active:true,isGM:false,character:{id:"char"}}, other={id:"other",name:"Other",isGM:false,active:true};
  const users=collection([gm,p,other]);users.activeGM=gm;
  const applied=[], errors=[], messages=collection([]), macro=collection([]), tokens=collection([]), hooks={};
  let condition=0,id=0, dc=20;
  const a={id:"char",uuid:"Actor.char",type:"character",name:"Zombie",level:1,items:collection([]),hitPoints:{value:12},getStatistic:()=>({roll:()=>{}}),
    testUserPermission:u=>["player","gm"].includes(u.id),getCondition:()=>({value:condition}),
    async increaseCondition(_,args){condition=Math.min(condition+args.value,args.max);applied.push(condition);},
    async createEmbeddedDocuments(_,ss){for(const s of ss){this.items.push({...s,id:"i"+(++id),getFlag:(scope,key)=>s.flags?.[scope]?.[key]});}return ss;},
    async deleteEmbeddedDocuments(_,ids){for(const id of ids){const i=this.items.findIndex(x=>x.id===id);if(i>=0)this.items.splice(i,1);}}
  };
  const scene={id:"scene",tokens}, t={id:"token",documentName:"Token",uuid:token.uuid,name:"Zombie",parent:scene,actor:a,flags:{},getFlag(s,k){return this.flags[s]?.[k];},async setFlag(s,k,v){(this.flags[s]??={})[k]=v;}};
  tokens.push(t);
  const c={...combat,turns:[{token:enemy},{token:t}],combatants:[{token:enemy},{token:t}]};
  const notify=msg=>errors.push(msg);
  globalThis.game={users,user:gm,macros:macro,messages,actors:collection([a]),scenes:collection([scene]),combat:c,combats:collection([c]),packs:collection([])};
  globalThis.canvas={tokens:{controlled:[{actor:a,document:t}]}};
  globalThis.fromUuid=async uuid=>uuid===t.uuid?t:null;
  globalThis.Hooks={on:(e,f)=>{(hooks[e]??=[]).push(f);}};
  globalThis.ui={notifications:{warn:notify}};
  globalThis.Macro={create:async d=>{macro.push({...d,getFlag:(s,k)=>d.flags?.[s]?.[k]});}};
  const emit=(event,...args)=>{for(const handler of hooks[event]??[])handler(...args);};
  function insert(data,author=gm){
    const m={...data,id:"m"+(++id),author,getFlag(s,k){return this.flags?.[s]?.[k];},
      async update(changes){
        for(const [k,v] of Object.entries(changes)){
          if(k==="content")this.content=v;
          else if(k==="flags.flesh-massacre.phobiaRequest")this.flags["flesh-massacre"].phobiaRequest=v;
        }
        emit("updateChatMessage",this,changes);
      }};
    messages.push(m);emit("createChatMessage",m,{},author.id);return m;
  }
  globalThis.ChatMessage={getSpeaker:()=>({token:t.id,scene:scene.id}),create:async d=>insert(d)};
  globalThis.foundry={applications:{api:{DialogV2:{wait:async()=>({preset:String(dc),custom:String(dc),owner:"player",retreat:"on"})}}}};
  const flush=()=>new Promise(r=>setTimeout(r,10));
  startPhobia();await flush();
  assert.equal(macro.length,1);assert.equal(macro[0].ownership.default,0);
  await openPhobia();
  const request=messages[0], state=()=>request.getFlag("flesh-massacre","phobiaRequest");
  assert.deepEqual(request.whisper,["gm","player"]);assert.equal(state().stage,"roll");
  const native={speaker:{token:t.id,scene:scene.id},rolls:[{options:{degreeOfSuccess:0}}],flags:{"flesh-massacre":{phobiaRoll:request.id},pf2e:{context:{type:"saving-throw",dc:{value:20},outcome:"criticalFailure",options:["necro:phobia:"+request.id]}}}};
  insert(native,other);await flush();assert.equal(state().stage,"roll");
  insert(native,p);await flush();assert.equal(state().stage,"choice");assert.equal(state().degree,0);
  assert.ok(gate(t.getFlag("flesh-massacre","phobiaRound"),c));
  const choice={flags:{"flesh-massacre":{phobiaChoice:{request:request.id,decision:"suppress"}}}};
  insert(choice,other);await flush();assert.equal(condition,0);
  insert(choice,p);insert(choice,p);await flush();
  assert.equal(state().stage,"done");assert.equal(condition,3);assert.deepEqual(applied,[3]);
  await openPhobia();assert.equal(messages.filter(x=>x.getFlag("flesh-massacre","phobiaRequest")).length,1);
  // New round: choose retreat, with its illustrated, timed status, then ensure cleanup.
  c.round=4;await openPhobia();
  const req2=messages.findLast(x=>x.getFlag("flesh-massacre","phobiaRequest"));
  const native2=structuredClone(native);native2.flags["flesh-massacre"].phobiaRoll=req2.id;native2.flags.pf2e.context.options=["necro:phobia:"+req2.id];native2.flags.pf2e.context.outcome="failure";
  insert(native2,p);await flush();
  insert({flags:{"flesh-massacre":{phobiaChoice:{request:req2.id,decision:"retreat"}}}},p);await flush();
  assert.equal(a.items.length,1);assert.equal(a.items[0].img,ICON);
  c.turn=1;emit("updateCombat",c);await flush();assert.equal(a.items.length,1);
  c.round=5;c.turn=0;emit("updateCombat",c);await flush();assert.equal(a.items.length,0);
});
