import test from "node:test";
import assert from "node:assert/strict";
import {ID} from "../scripts/core/services.mjs";
import {blankEvent,upsertEvent,defaultContent} from "../scripts/editor/model.mjs";
import {loadContent,saveContent} from "../scripts/editor/store.mjs";
import {publishEvent} from "../scripts/editor/events.mjs";
import {makeEditor} from "../scripts/editor/panel.mjs";
const clone=structuredClone;
function fixture(){
  const journal=[],messages=[],notifications=[];
  const gm={id:"gm",isGM:true},gm2={id:"gm2",isGM:true},player={id:"player",isGM:false};
  const users=[gm,gm2,player];users.activeGM=gm;
  globalThis.game={journal,users,user:gm,world:{id:"world"}};
  globalThis.JournalEntry={async create(data){
    const j={...clone(data),id:"db-"+(journal.length+1),getFlag(scope,key){return this.flags?.[scope]?.[key];},async setFlag(scope,key,value){this.flags[scope][key]=clone(value);}};
    journal.push(j);return j;
  }};
  globalThis.ChatMessage={async create(data){messages.push(data);return data;}};
  globalThis.ui={notifications:{warn:m=>notifications.push(m),info:m=>notifications.push(m),error:m=>notifications.push(m)}};
  return {journal,messages,notifications,gm,gm2,player};
}
const example=(id="one")=>({...blankEvent(id),title:"Тайное событие",description:"<img src=x onerror=alert(1)>",hint:"Скрытая подсказка",skill:"religion",success:"Успех <b>",failure:"Провал"});
test("GM-only private world journal, persistence, no overwrite on stale revision and serialized writes",async()=>{
  const f=fixture(),base=loadContent();
  assert.equal(f.journal.length,0);
  const a=await saveContent(upsertEvent(base,example()),0);
  assert.equal(f.journal.length,1);assert.deepEqual(f.journal[0].ownership,{default:0});
  assert.equal(a.revision,1);assert.deepEqual(loadContent(),a);
  const changed=upsertEvent(a,{...example(),title:"Другое"});
  const [first,second]=await Promise.allSettled([saveContent(changed,1),saveContent(a,1)]);
  assert.equal(first.status,"fulfilled");assert.equal(second.status,"rejected");
  assert.equal(loadContent().collections.events[0].title,"Другое");assert.equal(loadContent().revision,2);
  // Replacing with an imported revision does not reset local revision.
  const imported=await saveContent({...base,revision:33},2);
  assert.equal(imported.revision,3);assert.equal(f.journal.length,1);
  game.user=f.player;assert.throws(()=>loadContent(),/только GM/);
  await assert.rejects(saveContent(defaultContent(),3),/активный GM/);
  game.user=f.gm2;assert.equal(loadContent().revision,3);
  await assert.rejects(saveContent(defaultContent(),3),/активный GM/);
  game.user=f.gm;f.journal[0].ownership.player=2;
  assert.throws(()=>loadContent(),/открыта другим/);
  await assert.rejects(saveContent(defaultContent(),3),/открыта другим/);
});
test("event play whispers only to GMs, escapes authored text, preserves atmosphere and hints",async()=>{
  const f=fixture();
  await publishEvent(example());
  assert.equal(f.messages.length,1);
  const m=f.messages[0];assert.deepEqual(m.whisper,["gm","gm2"]);
  assert.equal(m.flags[ID].visibility,"gm");
  assert.ok(m.content.includes("Можно зачитать игрокам"));assert.ok(m.content.includes("Подсказка GM"));
  assert.ok(m.content.includes("КС 15"));
  assert.ok(m.content.includes("&lt;img"));assert.ok(!m.content.includes("<img"));
  assert.ok(m.content.includes("Успех &lt;b&gt;"));
  await assert.rejects(publishEvent({...example(),enabled:false}));
  game.user=f.player;await assert.rejects(publishEvent(example()));
  assert.equal(f.messages.length,1);
});
function mockDOM(){
  const listeners=new Map(),storage=new Map(),elements=new Map();let root;
  const cls=new Set();
  const host={style:{},classList:{add:k=>cls.add(k),remove:k=>cls.delete(k),contains:k=>cls.has(k),toggle(k,on){if(on)cls.add(k);else cls.delete(k);}},
    innerHTML:"",setAttribute(){},addEventListener(key,fn){listeners.set(key,fn);},removeEventListener(key){listeners.delete(key);},
    getBoundingClientRect(){return {width:cls.has("fm-collapsed")?270:830,height:cls.has("fm-collapsed")?40:720,left:40,top:66};},
    querySelector(s){if(!elements.has(s))elements.set(s,{innerHTML:"",textContent:"",hidden:false,disabled:false,click(){}});return elements.get(s);},
    remove(){root=null;}
  };
  globalThis.document={body:{appendChild(el){root=el;}},createElement(){return host;}};
  let confirmResult=true;
  globalThis.window={innerWidth:1280,innerHeight:900,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},addEventListener(){},removeEventListener(){},confirm(){return confirmResult;}};
  const settle=()=>new Promise(r=>setImmediate(r));
  return {get root(){return root;},host,confirm(v){confirmResult=v;},async click(action,id=""){listeners.get("click")?.({target:{closest(){return {dataset:{ceAct:action,id}};}}});await settle();},input(name,value,type="text"){listeners.get("input")?.({target:{name,value,type,checked:value}});},async import(data){listeners.get("change")?.({target:{id:"ce-import-file",files:[{size:JSON.stringify(data).length,text:async()=>JSON.stringify(data)}]}});await settle();}};
}
test("GM editor interaction: template, draft preview, save, reopen, duplicate, toggle, random draw, import, settings, deletion",async()=>{
  const f=fixture(),dom=mockDOM(),editor=makeEditor();
  game.user=f.player;editor.open();assert.equal(dom.root,undefined);
  game.user=f.gm;editor.open();assert.ok(dom.root.innerHTML.includes("Редактор кампании"));
  await dom.click("example");assert.ok(dom.root.innerHTML.includes("Таинственный алтарь"));
  dom.input("title","Мой алтарь");
  await dom.click("test");assert.equal(f.messages.length,0);assert.equal(f.journal.length,0);assert.ok(dom.root.innerHTML.includes("Мой алтарь"));
  await dom.click("save");assert.equal(loadContent().collections.events[0].title,"Мой алтарь");
  await dom.click("duplicate");assert.ok(dom.root.innerHTML.includes("Мой алтарь — копия"));
  await dom.click("save");assert.equal(loadContent().collections.events.length,2);
  dom.input("enabled",false,"checkbox");await dom.click("save");assert.equal(loadContent().collections.events.filter(e=>e.enabled).length,1);
  await dom.click("draw-test");assert.equal(f.messages.length,0);
  await dom.click("draw-play");assert.equal(f.messages.length,1);assert.ok(f.messages[0].content.includes("Мой алтарь"));
  await dom.click("tab-settings");dom.input("partyLevel","2","number");await dom.click("save");assert.equal(loadContent().settings.partyLevel,2);
  dom.input("eventsEnabled",false,"checkbox");await dom.click("save");
  await dom.click("tab-events");assert.match(dom.root.innerHTML,/data-ce-act="draw-play"[^>]*disabled/);assert.equal(f.messages.length,1);
  // Cancel import, then confirm and replace only editor content.
  const imported=upsertEvent(defaultContent(),example("imported"));
  dom.confirm(false);await dom.import(imported);assert.equal(loadContent().collections.events.length,2);
  dom.confirm(true);await dom.import(imported);assert.equal(loadContent().collections.events[0].id,"imported");
  await dom.click("close");assert.equal(dom.root,null);
  editor.open();assert.ok(dom.root.innerHTML.includes("Тайное событие"));assert.ok(dom.root.innerHTML.includes("&lt;img"));
  await dom.click("minimize");assert.ok(dom.root.classList.contains("fm-collapsed"));
  await dom.click("minimize");assert.ok(!dom.root.classList.contains("fm-collapsed"));
  dom.input("title","Не сохранено");dom.confirm(false);await dom.click("close");assert.ok(dom.root);
  dom.confirm(true);await dom.click("delete");assert.equal(loadContent().collections.events.length,0);
  await dom.click("close");
});
