import {ID,gm,esc,notify} from "../core/services.mjs";
import {attachPanelMotion} from "../panel-motion.mjs";
import {CATEGORIES,SKILLS,MAX_EVENTS,MAX_JSON_BYTES,clone,blankEvent,normalizeEvent,normalizeSettings,upsertEvent,removeEvent,duplicateEvent,eventChance,drawEvent,parseContent} from "./model.mjs";
import {loadContent,saveContent} from "./store.mjs";
import {checkLabel,publishEvent} from "./events.mjs";
const html=esc;
const percent=n=>n.toLocaleString("ru-RU",{maximumFractionDigits:2})+"%";
const button=(act,label,{primary=false,disabled=false,id=""}={})=>`<button type="button" class="${primary?"ce-primary":""}" data-ce-act="${act}" data-id="${html(id)}" ${disabled?"disabled":""}>${html(label)}</button>`;
const option=(key,label,value)=>`<option value="${html(key)}" ${key===value?"selected":""}>${html(label)}</option>`;
const field=(label,key,value,{type="text",min,max,maxlength,wide=false}={})=>`<label class="ce-field ${wide?"ce-wide":""}"><span>${html(label)}</span><input name="${key}" type="${type}" value="${html(Number.isNaN(value)?"":value)}" ${min!==undefined?'min="'+min+'"':""} ${max!==undefined?'max="'+max+'"':""} ${maxlength?'maxlength="'+maxlength+'"':""}></label>`;
const select=(label,key,value,options)=>`<label class="ce-field"><span>${html(label)}</span><select name="${key}">${Object.entries(options).map(([v,k])=>option(v,k,value)).join("")}</select></label>`;
const area=(label,key,value,maxlength,rows=3)=>`<label class="ce-field ce-wide"><span>${html(label)}</span><textarea name="${key}" maxlength="${maxlength}" rows="${rows}">${html(value)}</textarea></label>`;
const checkbox=(label,key,value)=>`<label class="ce-check"><input name="${key}" type="checkbox" ${value?"checked":""}> ${html(label)}</label>`;
const sample=()=>({...blankEvent(),title:"Таинственный алтарь",category:"puzzle",weight:15,description:"Герои находят древний алтарь, испускающий слабое фиолетовое свечение.",hint:"Предложи одному герою исследовать алтарь. Точные эффекты благословения или проклятия определяет GM.",skill:"religion",dc:17,success:"Получить благословение.",failure:"Получить случайное проклятие."});
export function makeEditor(){
  let root=null,motion=null,data=null,tab="events",draft=null,dirty=false,busy=false,search="",preview=null,notice="";
  let selection=null;
  const existing=()=>data?.collections.events.find(e=>e.id===selection);
  function confirmDiscard(){return !dirty||window.confirm("Есть несохранённые изменения. Отбросить их?");}
  function selectEvent(id){
    selection=id??null;const e=existing();
    draft=e?clone(e):null;dirty=false;
  }
  function selectTab(next){
    if(tab===next)return;
    if(!confirmDiscard())return;
    tab=next;dirty=false;preview=null;notice="";
    if(tab==="settings")draft=clone(data.settings);
    else selectEvent(selection);
    render();
  }
  function setNotice(message){notice=message;const n=root?.querySelector(".ce-status");if(n)n.textContent=message;}
  function markDirty(){dirty=true;setNotice("Есть несохранённые изменения.");}
  function renderList(){
    const visible=data.collections.events.filter(e=>[e.title,CATEGORIES[e.category]].join(" ").toLowerCase().includes(search.toLowerCase()));
    return visible.map(e=>`<button type="button" data-ce-act="select" data-id="${html(e.id)}" class="ce-event ${selection===e.id?"ce-selected":""}"><span class="ce-event-name">${html(e.title)}</span><span class="ce-event-meta">${html(CATEGORIES[e.category])} · ${e.enabled?"Вес "+e.weight+" · "+percent(eventChance(data,e.id)):"Отключено"}</span></button>`).join("")||'<p class="ce-empty">'+(search?"Ничего не найдено.":"Событий пока нет.")+'</p>';
  }
  function renderPreview(){
    if(!preview)return "";
    const e=preview.event;
    return `<section class="ce-preview"><div class="ce-line"><h3>${html(preview.mode)}</h3>${button("clear-preview","×")}</div><strong>${html(e.title)}</strong><p class="ce-muted">${html(CATEGORIES[e.category])} · ${html(checkLabel(e))}</p>
      ${e.description?'<p class="ce-text">'+html(e.description)+'</p>':""}
      ${e.hint?'<p class="ce-text"><b>GM:</b> '+html(e.hint)+'</p>':""}
      ${e.success?'<p class="ce-text"><b>Успех:</b> '+html(e.success)+'</p>':""}
      ${e.failure?'<p class="ce-text"><b>Провал:</b> '+html(e.failure)+'</p>':""}
      </section>`;
  }
  function eventForm(){
    if(!draft)return `<div class="ce-empty ce-empty-large"><h3>Выбери или создай событие</h3><p>Описание, проверки и последствия сохраняются внутри этого мира.</p>${button("new","Создать событие",{primary:true})}${button("example","Взять шаблон")}</div>`;
    return `<div class="ce-line"><h3>${existing()?"Редактирование события":"Новое событие"}</h3>${checkbox("Включено","enabled",draft.enabled)}</div>
      <div class="ce-form-grid">
      ${field("Название","title",draft.title,{maxlength:120,wide:true})}
      ${select("Категория","category",draft.category,CATEGORIES)}
      ${field("Вес выпадения (1–1000)","weight",draft.weight,{type:"number",min:1,max:1000})}
      ${area("Описание для игроков","description",draft.description,2500,3)}
      ${area("Скрытая подсказка GM","hint",draft.hint,2500,2)}
      ${select("Проверка","skill",draft.skill,SKILLS)}
      ${field("КС проверки","dc",draft.dc,{type:"number",min:1,max:60})}
      ${area("Последствие успеха","success",draft.success,1500,2)}
      ${area("Последствие провала","failure",draft.failure,1500,2)}
      </div>
      <p class="ce-muted">Вес — относительный шанс среди включённых событий. Проверки и последствия GM применяет вручную.</p>
      <div class="ce-actions">${button("save","Сохранить",{primary:true,disabled:!gm()})}${button("test","Предпросмотр")}${button("play-selected","Разыграть сохранённое",{disabled:!existing()||dirty||!existing()?.enabled||!gm()||!data.settings.eventsEnabled})}${button("duplicate","Дублировать",{disabled:!existing()})}${button("delete","Удалить",{disabled:!existing()||!gm()})}</div>`;
  }
  function settingsForm(){
    return `<h3>Настройки мира</h3><div class="ce-form-grid">
      ${field("Название кампании","name",draft.name,{maxlength:100,wide:true})}
      ${field("Количество героев","partySize",draft.partySize,{type:"number",min:1,max:20})}
      ${field("Уровень группы","partyLevel",draft.partyLevel,{type:"number",min:1,max:20})}
      ${checkbox("Включить случайные события","eventsEnabled",draft.eventsEnabled)}
      </div><p class="ce-muted">Количество и уровень героев — общие параметры для будущих подсистем. Они не меняют актёров, HP или баланс Мясника автоматически.</p>
      <div class="ce-actions">${button("save","Сохранить настройки",{primary:true,disabled:!gm()})}</div>`;
  }
  function render(){
    if(!root)return;
    const min=motion?.collapsed??false,enabledCount=data.collections.events.filter(e=>e.enabled).length;
    root.innerHTML=`<div class="fm-head"><h2>Редактор кампании</h2><div class="ce-window">${button("minimize",min?"▣":"−")}${button("close","×")}</div></div>
    <div class="fm-body" ${min?"hidden":""}>
      <fieldset class="ce-fieldset" ${busy?"disabled":""}>
      <div class="ce-nav"><button type="button" data-ce-act="tab-events" class="${tab==="events"?"ce-active":""}">События · ${data.collections.events.length}</button><button type="button" data-ce-act="tab-settings" class="${tab==="settings"?"ce-active":""}">Настройки</button><span class="ce-grow"></span>${button("refresh","Обновить")}${button("export","Экспорт JSON")}${button("import","Импорт JSON",{disabled:!gm()})}<input type="file" id="ce-import-file" accept=".json,application/json" hidden></div>
      ${!gm()?'<p class="ce-warning">Только просмотр: сохранение и розыгрыш доступны активному GM.</p>':""}
      ${tab==="events"?`<div class="ce-runbar"><div><b>${enabledCount} включено</b><span class="ce-muted"> · ${data.settings.eventsEnabled?"Система активна":"Система отключена"}</span></div><div class="ce-actions">${button("draw-test","Тест выпадения",{disabled:!data.settings.eventsEnabled||!enabledCount})}${button("draw-play","Разыграть случайное",{primary:true,disabled:!data.settings.eventsEnabled||!enabledCount||!gm()})}</div></div>
      <div class="ce-layout"><aside class="ce-sidebar"><div class="ce-actions">${button("new","+ Событие",{primary:true,disabled:data.collections.events.length>=MAX_EVENTS})}${button("example","Шаблон")}</div><input id="ce-search" type="search" value="${html(search)}" placeholder="Поиск событий" aria-label="Поиск событий"><div class="ce-list">${renderList()}</div></aside>
      <main class="ce-main">${renderPreview()}${eventForm()}</main></div>`:`<main class="ce-settings">${settingsForm()}</main>`}
      <div class="ce-footer"><span class="ce-status" role="status">${html(busy?"Выполняется…":notice||(dirty?"Есть несохранённые изменения.":"Все сохранённые данные находятся в мире Foundry."))}</span><span class="ce-muted">Ревизия ${data.revision}</span></div>
      </fieldset>
    </div>`;
    motion?.layout();
  }
  function close(){
    if(busy||!confirmDiscard())return;
    motion?.dispose();motion=null;root?.remove();root=null;data=null;draft=null;dirty=false;preview=null;notice="";
  }
  async function persist(next,{selected=selection,success="Сохранено в мире."}={}){
    const saved=await saveContent(next,data.revision);
    data=saved;dirty=false;notice=success;
    if(tab==="events")selectEvent(selected);else draft=clone(data.settings);
  }
  function savedEvent(id){return data.collections.events.find(e=>e.id===id);}
  function latestEvent(id){
    const fresh=loadContent();
    if(!fresh.settings.eventsEnabled)throw Error("Случайные события отключены в настройках.");
    const event=fresh.collections.events.find(e=>e.id===id);
    if(!event?.enabled)throw Error("Событие удалено или отключено.");
    return event;
  }
  function startNew(example=false){
    if(data.collections.events.length>=MAX_EVENTS)throw Error("Достигнут лимит событий.");
    if(!confirmDiscard())return;
    tab="events";selection=null;draft=example?sample():blankEvent();dirty=true;notice="Черновик: сохраните событие, чтобы добавить его в каталог.";
  }
  function download(){
    const payload=loadContent(); // Export saved state, never silently include drafts.
    const blob=new Blob([JSON.stringify(payload)],{type:"application/json;charset=utf-8"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="roguelike-campaign-content-"+new Date().toISOString().slice(0,10)+".json";
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
    notice="Экспорт сохранённых настроек и событий. Несохранённые черновики не входят в файл.";
  }
  async function importFile(file){
    if(!file)return;
    if(!gm())throw Error("Импорт доступен активному GM.");
    if(file.size>MAX_JSON_BYTES)throw Error("Файл больше 1 МБ.");
    const incoming=parseContent(await file.text());
    if(!window.confirm("Заменить настройки и события редактора содержимым файла? Событий: "+incoming.collections.events.length+". Текущие записи и несохранённый черновик будут заменены. Сцены, персонажи, боссы и победы не затрагиваются. Рекомендуется заранее экспортировать резервную копию."))return;
    await persist(incoming,{selected:null,success:"Импорт завершён. Бои и история побед не изменены."});
    if(tab==="events")selectEvent(data.collections.events[0]?.id);
    preview=null;search="";
  }
  async function action(act,id){
    switch(act){
      case "new":startNew();break;
      case "example":startNew(true);break;
      case "select":if(!confirmDiscard())return;selectEvent(id);notice="";break;
      case "duplicate":{
        if(!existing()||data.collections.events.length>=MAX_EVENTS)throw Error("Нельзя создать копию.");
        if(!confirmDiscard())return;
        draft=duplicateEvent(existing());selection=null;dirty=true;notice="Копия создана как черновик. Нажмите «Сохранить».";break;
      }
      case "delete":{
        if(!existing())return;
        if(!window.confirm("Удалить сохранённое событие «"+existing().title+"» и его несохранённые изменения?"))return;
        const next=removeEvent(data,selection);
        await persist(next,{selected:next.collections.events[0]?.id??null,success:"Событие удалено."});break;
      }
      case "save":{
        if(!draft)return;
        if(tab==="settings"){await persist({...data,settings:normalizeSettings(draft)});break;}
        const event=normalizeEvent(draft);
        await persist(upsertEvent(data,event),{selected:event.id});break;
      }
      case "refresh":{
        if(!confirmDiscard())return;
        const fresh=loadContent();data=fresh;dirty=false;preview=null;notice="Данные обновлены.";
        if(tab==="settings")draft=clone(data.settings);else selectEvent(selection);
        break;
      }
      case "export":download();break;
      case "test":{
        const event=normalizeEvent(draft);preview={event,mode:"Предпросмотр · только здесь"};notice="Тест не создаёт сообщения и не меняет состояние мира.";break;
      }
      case "draw-test":{
        const event=drawEvent(loadContent());if(!event)throw Error("Нет доступных включённых событий.");
        preview={event,mode:"Тест выпадения · без чата"};notice="Выбор сделан из сохранённых событий по весам.";break;
      }
      case "draw-play":{
        if(!gm())throw Error("Доступно только активному GM.");
        const event=drawEvent(loadContent());if(!event)throw Error("Нет доступных включённых событий.");
        await publishEvent(event);preview={event,mode:"Разыграно · сообщение GM"};notice="Событие отправлено в приватный чат GM.";break;
      }
      case "play-selected":{
        if(dirty)throw Error("Сначала сохраните изменения.");
        const event=latestEvent(selection);
        await publishEvent(event);preview={event,mode:"Разыграно · сообщение GM"};notice="Событие отправлено в приватный чат GM.";break;
      }
      case "clear-preview":preview=null;break;
    }
  }
  async function perform(fn){
    if(busy)return;
    busy=true;render();
    try{await fn();}catch(e){console.error(ID,e);notice="Ошибка: "+e.message;notify(notice,"warn");}
    finally{busy=false;render();}
  }
  function open(){
    if(!game.user?.isGM)return notify("Редактор доступен только GM.","warn");
    if(root){if(motion?.collapsed){motion.toggle();render();}return;}
    try{data=loadContent();}catch(e){return notify("Редактор: "+e.message,"error");}
    tab="events";search="";preview=null;notice="";selectEvent(data.collections.events[0]?.id??null);
    root=document.createElement("section");root.id="roguelike-campaign-editor";root.setAttribute("aria-label","Редактор кампании");document.body.appendChild(root);
    motion=attachPanelMotion(root,ID+".editor."+String(game.world?.id??"world")+"."+String(game.user.id));
    root.addEventListener("input",ev=>{
      if(busy)return;
      const el=ev.target;
      if(el.id==="ce-search"){search=el.value;const list=root.querySelector(".ce-list");if(list)list.innerHTML=renderList();return;}
      if(!draft||!Object.hasOwn(draft,el.name))return;
      draft[el.name]=el.type==="checkbox"?el.checked:el.type==="number"?(el.value===""?NaN:Number(el.value)):el.value;
      markDirty();
      // Disable the live-play button immediately instead of rebuilding the form and losing focus.
      const play=root.querySelector('[data-ce-act="play-selected"]');if(play)play.disabled=true;
    });
    root.addEventListener("change",ev=>{
      if(ev.target.id!=="ce-import-file")return;
      const file=ev.target.files?.[0];if(file)perform(()=>importFile(file));
    });
    root.addEventListener("click",ev=>{
      const btn=ev.target.closest("button[data-ce-act]");if(!btn||busy)return;
      const act=btn.dataset.ceAct;
      if(act==="close"){close();return;}
      if(act==="minimize"){motion.toggle();render();return;}
      if(act==="tab-events"||act==="tab-settings"){selectTab(act==="tab-events"?"events":"settings");return;}
      if(act==="import"){root.querySelector("#ce-import-file")?.click();return;}
      perform(()=>action(act,btn.dataset.id));
    });
    render();
  }
  return {open,close};
}
