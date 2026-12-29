import {ID,esc,notify} from "./services.mjs";
import {allBosses,byId,bossForScene,sceneForBoss} from "./registry.mjs";
import {progress} from "./progression.mjs";
import {attachPanelMotion} from "../panel-motion.mjs";
const statuses={ready:"Готов",active:"В бою",defeated:"Повержен",missing:"Арена не создана"};
export function makePanel({runAction,task,openEditor,openUndead}){
  let panel=null,motion=null,selected=null;
  const current=()=>byId(selected)??allBosses()[0];
  const sceneFor=controller=>controller&&sceneForBoss(controller.id,canvas?.scene);
  const close=()=>{motion?.dispose();motion=null;panel?.remove();panel=null;};
  const btn=(act,label,opts={})=>`<button data-act="${esc(act)}" ${opts.i!==undefined?'data-i="'+esc(opts.i)+'"':""} class="${esc(opts.cls??"")}" ${opts.disabled?"disabled":""}>${esc(label)}</button>`;
  function render(){
    if(!panel)return;
    const controller=current(),s=sceneFor(controller),minimized=motion?.collapsed??false;
    const completed=progress().bosses??{};
    const list=allBosses();
    const count=list.filter(b=>completed[b.id]?.completed).length;
    const catalog=list.map(b=>{
      const bs=sceneFor(b),status=bs?b.status(bs):"missing";
      return `<option value="${esc(b.id)}" ${b.id===controller?.id?"selected":""}>${esc(b.title)} — ${esc(statuses[status]??status)}${completed[b.id]?.completed&&status!=="defeated"?" ✓":""}</option>`;
    }).join("");
    panel.innerHTML=`<div class="fm-head" title="Перетащите заголовок, чтобы переместить панель"><h2>${minimized&&controller?esc(controller.title):"Ролка-рогалик"}</h2><div class="fm-window-actions"><button data-act="minimize" class="fm-window-control" aria-label="${minimized?"Развернуть панель":"Свернуть панель"}" title="${minimized?"Развернуть":"Свернуть"}" aria-expanded="${!minimized}">${minimized?"▣":"−"}</button><button data-act="close" class="fm-window-control fm-close" title="Закрыть" aria-label="Закрыть">×</button></div></div>
      <div class="fm-body" ${minimized?"hidden":""}>
      <div class="fm-row fm-editor-link">${btn("editor","Редактор кампании",{cls:"fm-primary"})}${btn("undead","Интеграция нежити")}</div>
      <div class="fm-catalog"><label for="fm-boss-select">Босс</label><select id="fm-boss-select">${catalog}</select><div class="fm-campaign-progress">Побеждено: <b>${count}/${list.length}</b>${controller&&completed[controller.id]?.completed?" · Победа записана":""}</div></div>
      ${controller?`<h3 class="fm-arena-title">${esc(controller.arenaName??controller.title)}</h3>
      <div class="fm-row">${btn("create",s?"Проверить / открыть сцену":"Создать арену",{cls:"fm-primary"})}${s?btn("view","Открыть")+(controller.prepareCombat?btn("prepare","Внести героев в бой"):"")+btn("refresh","Синхр."):""}</div>${controller.render(s,btn)}`:"<p>Нет зарегистрированных боссов.</p>"}</div>`;
    motion?.layout();
  }
  function open(id){
    if(!game.user?.isGM)return notify("Панель доступна мастеру.","warn");
    if(id&&!byId(id))return notify("Неизвестный босс: "+id,"warn");
    if(panel&&!id){close();return;}
    selected=id??bossForScene(canvas?.scene)?.id??selected??allBosses()[0]?.id;
    if(panel){render();return;}
    panel=document.createElement("section");panel.id="flesh-massacre-panel";panel.setAttribute("aria-label","Панель мастера: Ролка-рогалик");document.body.appendChild(panel);
    motion=attachPanelMotion(panel,ID+".panel."+String(game.world?.id??"world")+"."+String(game.user.id));
    panel.addEventListener("change",ev=>{
      if(ev.target.id==="fm-boss-select"){selected=ev.target.value;render();}
      else current()?.onChange?.(ev.target.id,ev.target.value);
    });
    panel.addEventListener("click",ev=>{
      const button=ev.target.closest("button[data-act]");if(!button)return;
      const act=button.dataset.act,i=Number(button.dataset.i);
      if(act==="close"){close();return;}
      if(act==="editor"){openEditor?.();return;}
      if(act==="undead"){openUndead?.();return;}
      if(act==="minimize"){motion.toggle();render();return;}
      const controller=current(),s=sceneFor(controller);
      if(controller)task(()=>runAction(controller,act,s,i));
    });
    render();
  }
  return {open,close,render};
}
