import test from "node:test";
import assert from "node:assert/strict";
import {defaultContent,blankEvent,normalizeContent,normalizeEvent,parseContent,upsertEvent,removeEvent,duplicateEvent,eventChance,drawEvent,MAX_JSON_BYTES} from "../scripts/editor/model.mjs";
const event=(id,weight=10,enabled=true)=>({...blankEvent(id),title:"Событие "+id,weight,enabled});
test("event CRUD, duplication, persistent content format and export/import roundtrip",()=>{
  const base=defaultContent(),a=event("a");
  assert.equal(base.settings.partySize,7);
  let d=upsertEvent(base,a);
  assert.equal(base.collections.events.length,0);
  d=upsertEvent(d,{...a,title:"Изменено",description:"Текст"});
  assert.equal(d.collections.events.length,1);
  assert.equal(d.collections.events[0].title,"Изменено");
  const duplicate=duplicateEvent(d.collections.events[0],"b");
  d=upsertEvent(d,duplicate);
  assert.equal(d.collections.events.length,2);
  assert.notEqual(d.collections.events[0].id,d.collections.events[1].id);
  assert.deepEqual(parseContent(JSON.stringify(d)),d);
  assert.equal(removeEvent(d,"a").collections.events[0].id,"b");
});
test("relative weighted selection handles boundaries, disabled events and global disable",()=>{
  let d=defaultContent();
  for(const e of [event("a",10),event("b",30),event("c",100,false)])d=upsertEvent(d,e);
  assert.equal(eventChance(d,"a"),25);assert.equal(eventChance(d,"b"),75);assert.equal(eventChance(d,"c"),0);
  assert.equal(drawEvent(d,()=>0).id,"a");assert.equal(drawEvent(d,()=>.249).id,"a");
  assert.equal(drawEvent(d,()=>.25).id,"b");assert.equal(drawEvent(d,()=>.99999).id,"b");
  assert.equal(drawEvent({...d,settings:{...d.settings,eventsEnabled:false}}),null);
  assert.equal(drawEvent(defaultContent()),null);
});
test("reject malformed inputs, unknown versions and collections, invalid checks, duplicate IDs, oversized JSON",()=>{
  const e=event("a");const d=upsertEvent(defaultContent(),e);
  for(const patch of [{title:" "},{weight:0},{weight:1.5},{weight:"10"},{dc:0},{skill:"__proto__"},{category:"not-real"},{enabled:"true"},{id:"bad id"}])
    assert.throws(()=>normalizeEvent({...e,...patch}));
  assert.throws(()=>normalizeContent({...d,schemaVersion:9}));
  assert.throws(()=>normalizeContent({...d,collections:{...d.collections,unknown:[]}}));
  assert.throws(()=>normalizeContent({...d,collections:{events:[e,e]}}));
  assert.throws(()=>normalizeContent({...d,settings:{...d.settings,partyLevel:0}}));
  assert.throws(()=>parseContent("invalid"));
  assert.throws(()=>parseContent(" ".repeat(MAX_JSON_BYTES+1)));
  const safe=normalizeEvent({...e,title:"<script>alert(1)</script>"});
  assert.equal(safe.title,"<script>alert(1)</script>"); // text is escaped at every render site
});
