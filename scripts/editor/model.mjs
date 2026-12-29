// Versioned, plain-data campaign content. No Foundry globals in this file.
export const SCHEMA_VERSION=1;
export const MAX_EVENTS=250;
export const MAX_JSON_BYTES=1024*1024;
export const CATEGORIES={encounter:"Встреча",hazard:"Ловушка",puzzle:"Загадка",curse:"Проклятие",reward:"Сокровище",rest:"Передышка",other:"Прочее"};
export const SKILLS={none:"Без проверки",acrobatics:"Акробатика",arcana:"Аркана",athletics:"Атлетика",crafting:"Ремесло",deception:"Обман",diplomacy:"Дипломатия",intimidation:"Запугивание",medicine:"Медицина",nature:"Природа",occultism:"Оккультизм",performance:"Выступление",religion:"Религия",society:"Общество",stealth:"Скрытность",survival:"Выживание",thievery:"Воровство",perception:"Восприятие",fortitude:"Стойкость",reflex:"Рефлекс",will:"Воля"};
export const defaultSettings=()=>({name:"Ролка-рогалик",partySize:7,partyLevel:1,eventsEnabled:true});
export const defaultContent=()=>({schemaVersion:SCHEMA_VERSION,revision:0,settings:defaultSettings(),collections:{events:[]}});
export const clone=value=>JSON.parse(JSON.stringify(value));
function requireObject(value,label){if(!value||typeof value!=="object"||Array.isArray(value))throw Error(label+": ожидается объект.");return value;}
function string(value,label,max,{required=false}={}){
  if(typeof value!=="string")throw Error(label+": ожидается текст.");
  const s=value.trim();if(required&&!s)throw Error(label+": обязательное поле.");
  if(s.length>max)throw Error(label+": не более "+max+" символов.");return s;
}
function int(value,label,min,max){
  if(!Number.isInteger(value)||value<min||value>max)throw Error(label+": целое число от "+min+" до "+max+".");return value;
}
function bool(value,label){if(typeof value!=="boolean")throw Error(label+": ожидается переключатель.");return value;}
function choice(value,opts,label){if(typeof value!=="string"||!Object.hasOwn(opts,value))throw Error(label+": неизвестное значение.");return value;}
export function normalizeSettings(raw){
  const s=requireObject(raw,"Настройки");
  return {name:string(s.name,"Название кампании",100,{required:true}),partySize:int(s.partySize,"Число героев",1,20),partyLevel:int(s.partyLevel,"Уровень группы",1,20),eventsEnabled:bool(s.eventsEnabled,"Случайные события")};
}
export function eventId(){
  // Modern Chromium supports crypto.randomUUID; fallback for local/non-secure origins.
  if(globalThis.crypto?.randomUUID)return crypto.randomUUID();
  return "e-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,12);
}
export function blankEvent(id=eventId()){
  return {id,title:"",category:"other",enabled:true,weight:10,description:"",hint:"",skill:"none",dc:15,success:"",failure:""};
}
export function normalizeEvent(raw){
  const e=requireObject(raw,"Событие");
  const id=string(e.id,"ID события",80,{required:true});
  if(!/^[a-zA-Z0-9_-]+$/.test(id))throw Error("Некорректный ID события.");
  const skill=choice(e.skill,SKILLS,"Навык");
  return {id,title:string(e.title,"Название события",120,{required:true}),category:choice(e.category,CATEGORIES,"Категория"),enabled:bool(e.enabled,"Включено"),weight:int(e.weight,"Вес",1,1000),
    description:string(e.description,"Описание",2500),hint:string(e.hint,"Заметка GM",2500),skill,dc:int(e.dc,"КС",1,60),success:string(e.success,"Успех",1500),failure:string(e.failure,"Провал",1500)};
}
export function normalizeContent(raw){
  const d=requireObject(raw,"Данные кампании");
  if(d.schemaVersion!==SCHEMA_VERSION)throw Error("Версия формата редактора не поддерживается: "+String(d.schemaVersion)+".");
  const collections=requireObject(d.collections,"Коллекции");
  if(Object.keys(collections).some(k=>k!=="events"))throw Error("В файле есть коллекции, которых эта версия редактора не поддерживает.");
  if(!Array.isArray(collections.events)||collections.events.length>MAX_EVENTS)throw Error("Список событий: максимум "+MAX_EVENTS+" записей.");
  const events=collections.events.map(normalizeEvent);
  if(new Set(events.map(e=>e.id)).size!==events.length)throw Error("В списке событий повторяются ID.");
  const result={schemaVersion:SCHEMA_VERSION,revision:int(d.revision,"Ревизия",0,Number.MAX_SAFE_INTEGER-1),settings:normalizeSettings(d.settings),collections:{events}};
  if(new TextEncoder().encode(JSON.stringify(result)).length>MAX_JSON_BYTES)throw Error("Данные редактора превышают 1 МБ.");
  return result;
}
export function parseContent(json){
  if(typeof json!=="string"||new TextEncoder().encode(json).length>MAX_JSON_BYTES)throw Error("Файл должен быть JSON не больше 1 МБ.");
  let data;try{data=JSON.parse(json);}catch{throw Error("Не удалось прочитать JSON.");}
  return normalizeContent(data);
}
export function upsertEvent(content,event){
  const d=clone(content),e=normalizeEvent(event),i=d.collections.events.findIndex(x=>x.id===e.id);
  if(i<0)d.collections.events.push(e);else d.collections.events[i]=e;
  return normalizeContent(d);
}
export function removeEvent(content,id){
  const d=clone(content);d.collections.events=d.collections.events.filter(e=>e.id!==id);return normalizeContent(d);
}
export function duplicateEvent(event,id=eventId()){
  const copy=clone(event);copy.id=id;copy.title=(copy.title.slice(0,110)+" — копия").slice(0,120);return copy;
}
export function eligibleEvents(content){return content.settings.eventsEnabled?content.collections.events.filter(e=>e.enabled):[];}
export function eventChance(content,id){
  const eligible=eligibleEvents(content),e=eligible.find(e=>e.id===id);
  return e?100*e.weight/eligible.reduce((n,x)=>n+x.weight,0):0;
}
export function drawEvent(content,rng=Math.random){
  const pool=eligibleEvents(content);if(!pool.length)return null;
  let x=rng()*pool.reduce((n,e)=>n+e.weight,0);
  for(const e of pool){x-=e.weight;if(x<0)return clone(e);}
  return clone(pool.at(-1));
}
