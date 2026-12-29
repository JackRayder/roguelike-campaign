import test from "node:test";
import assert from "node:assert/strict";
import {attachPanelMotion} from "../scripts/panel-motion.mjs";
function eventTarget(){
  const handlers=new Map();
  return {handlers,addEventListener(key,fn){const list=handlers.get(key)??[];list.push(fn);handlers.set(key,list);},removeEventListener(key,fn){handlers.set(key,(handlers.get(key)??[]).filter(f=>f!==fn));},emit(key,event={}){for(const fn of handlers.get(key)??[])fn(event);}};
}
function fakePanel(win){
  const events=eventTarget(),body={hidden:false},classes=new Set(),captured=new Set();
  return Object.assign(events,{
    style:{},
    classList:{toggle(name,on){if(on)classes.add(name);else classes.delete(name);},add(name){classes.add(name);},remove(name){classes.delete(name);},contains(name){return classes.has(name);}},
    querySelector(selector){return selector===".fm-body"?body:null;},
    getBoundingClientRect(){
      const collapsed=classes.has("fm-collapsed"),width=collapsed?270:470,height=collapsed?42:Math.min(610,win.innerHeight-16);
      return {width,height,left:this.style.left?parseFloat(this.style.left):win.innerWidth-315-width,top:this.style.top?parseFloat(this.style.top):82};
    },
    setPointerCapture(id){captured.add(id);},hasPointerCapture(id){return captured.has(id);},releasePointerCapture(id){captured.delete(id);},body
  });
}
function pointer(x,y,{button=0,control=false,header=true,id=1}={}){
  return {button,clientX:x,clientY:y,pointerId:id,preventDefault(){},target:{closest(selector){if(selector===".fm-head")return header?{}:null;return control?{}:null;}}};
}
test("GM floating panel drag/minimize events, storage persistence, resize and disposal",()=>{
  const storage=new Map(),win=Object.assign(eventTarget(),{innerWidth:1440,innerHeight:960,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}});
  globalThis.window=win;
  const panel=fakePanel(win),motion=attachPanelMotion(panel,"gm1-test");
  motion.layout();
  assert.equal(panel.style.left,"655px");assert.equal(panel.style.top,"82px");
  panel.emit("pointerdown",pointer(675,95,{control:true}));panel.emit("pointermove",pointer(40,40));panel.emit("pointerup",pointer(40,40));assert.equal(panel.style.left,"655px");
  panel.emit("pointerdown",pointer(675,95));panel.emit("pointermove",pointer(56,83));panel.emit("pointerup",pointer(56,83));
  assert.equal(panel.style.left,"36px");assert.equal(panel.style.top,"70px");
  assert.equal(motion.toggle(),true);assert.equal(panel.body.hidden,true);assert.ok(panel.classList.contains("fm-collapsed"));
  assert.equal(panel.getBoundingClientRect().width,270);
  panel.emit("pointerdown",pointer(50,80));panel.emit("pointermove",pointer(900,600));panel.emit("pointerup",pointer(900,600));
  assert.equal(panel.style.left,"886px");assert.equal(panel.style.top,"590px");
  motion.dispose();assert.equal(win.handlers.get("resize").length,0);
  const reopened=fakePanel(win),again=attachPanelMotion(reopened,"gm1-test");again.layout();
  assert.equal(reopened.style.left,"886px");assert.equal(reopened.style.top,"590px");assert.equal(reopened.body.hidden,true);
  again.toggle();assert.equal(reopened.body.hidden,false);
  win.innerWidth=800;win.innerHeight=600;win.emit("resize");
  const rect=reopened.getBoundingClientRect();assert.ok(rect.left+rect.width<=800&&rect.top+rect.height<=600);
  again.dispose();
  const another=fakePanel(win),other=attachPanelMotion(another,"gm2-test");other.layout();
  assert.equal(other.collapsed,false);other.dispose();
  delete globalThis.window;
});
