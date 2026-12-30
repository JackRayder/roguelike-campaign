import test from "node:test";
import assert from "node:assert/strict";
import {fingerprint,classify,buildPlan,macroCommand,replaceCommands,assertMigrationReady} from "../scripts/undead/migration.mjs";
import {knownFingerprints} from "../scripts/undead/fingerprints.mjs";
import {actions} from "../scripts/undead/player-actions.mjs";
function macro(id,name,command,flags={}){
  return {id,name,command,type:"script",img:"custom.webp",ownership:{p:3},updates:[],
    getFlag:(scope,key)=>flags[key],
    async update(changes){this.updates.push(changes);Object.assign(this,changes);}};
}
test("FNV fingerprint normalizes macro line endings and whitespace",()=>{
  assert.equal(fingerprint("  abc\r\n123  "),fingerprint("abc\n123"));
  assert.notEqual(fingerprint("abc"),fingerprint("abd"));
  assert.equal(Object.keys(knownFingerprints).length,11);
});
test("migration detects core, book and requests, not unrelated scripts",()=>{
  const core=macro("1","Некроэнергия","// Некроэнергия v14.3\nconst necroCoreHooks=1,necroFeedRequest=2,necroGhostRequest=3,necroBondRequest=4;");
  const book=macro("2","Открыть Некрономикон",'await globalThis.openNecronomicon();',{necroBookMenuLink:true});
  const player=macro("3","Печать погребения","await send(necroSealRequest);");
  const other=macro("4","Others","console.log('hello');");
  const plan=buildPlan([core,book,player,other]);
  assert.deepEqual(plan.entries.map(e=>e.role),["core","book","seal"]);
  assert.throws(()=>assertMigrationReady(plan),/изменённые/);
  assert.doesNotThrow(()=>assertMigrationReady(plan,true));
  assert.equal(classify(other),null);
  assert.match(macroCommand("core"),/return;/);
  assert.match(macroCommand("seal"),/api.run\("seal"/);
  assert.equal(buildPlan([macro("5","Некроэнергия",macroCommand("core"))]).entries.length,0);
});
test("unrecognized core blocks migration even with confirmation",()=>{
  const plan=buildPlan([macro("1","Некроэнергия","someCustomCode()")]);
  assert.equal(plan.unknown.length,1);
  assert.throws(()=>assertMigrationReady(plan,true),/Не распознаны/);
});
test("commands only are changed; original ID, icon, ownership and backup remain",async()=>{
  const m=macro("1","Поглощение мозга","await send(necroFeedRequest);");
  const plan=buildPlan([m]);const original=m.command;
  await replaceCommands(plan.entries,()=>m);
  assert.deepEqual(m.updates,[{command:macroCommand("feed")}]);
  assert.equal(m.id,"1");assert.equal(m.img,"custom.webp");assert.deepEqual(m.ownership,{p:3});
  await replaceCommands(plan.entries,()=>m,{reverse:true});
  assert.equal(m.command,original);
});
test("modified commands not overwritten; failed partial migration rolls back",async()=>{
  const a=macro("1","Поглощение мозга","await send(necroFeedRequest);");
  const b=macro("2","Печать погребения","await send(necroSealRequest);");
  const lookup=id=>id==="1"?a:b;
  const {entries}=buildPlan([a,b]);
  b.command="edited";
  await assert.rejects(replaceCommands(entries,lookup),/изменён/);
  assert.equal(a.updates.length,0);
  b.command=entries[1].command;b.update=async()=>{throw new Error("test failure");};
  await assert.rejects(replaceCommands(entries,lookup),/test failure/);
  assert.equal(a.command,entries[0].command);
});
test("all player actions are exported as module code",()=>{
  assert.deepEqual(Object.keys(actions).sort(),["feed","power","harvest","seal","kiss","ghost","flesh","ward","mind","vowAttack","vowGuard"].sort());
  assert.ok(Object.values(actions).every(fn=>typeof fn==="function"));
});
