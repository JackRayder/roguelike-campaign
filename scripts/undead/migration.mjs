import {ID,esc,gm} from "../core/services.mjs";
import {knownFingerprints} from "./fingerprints.mjs";
export const ENABLED="undeadIntegrationEnabled";
export const BACKUP="undeadMacroBackup";
const nameRoles=new Map([
  ["некроэнергия","core"],["некрономикон","bookCore"],["открыть некрономикон","book"],
  ["поглощение мозга","feed"],["похищенная власть","power"],["жатва последнего вздоха","harvest"],
  ["печать погребения","seal"],["кровавый поцелуй","kiss"],["одержимость","ghost"],
  ["совершенствование плоти","flesh"],["укрепление сущности","ward"],["корректировка разума","mind"]
]);
const normalize=s=>String(s??"").replace(/\r\n/g,"\n").trim();
export function fingerprint(value){
  const s=normalize(value);let h=2166136261;
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)>>>0;
  return s.length+":"+h.toString(16).padStart(8,"0");
}
export function macroCommand(role){
  const header='// Ролка-рогалик: undead API ('+role+')\nconst api=game.modules.get("flesh-massacre")?.api?.undead;\n';
  if(role==="core"||role==="bookCore")return header+'// Основные обработчики запускаются модулем при ready.\nreturn;\n';
  const call=role==="book"?'openBook(typeof actor !== "undefined" ? actor : null)':'run('+JSON.stringify(role)+', typeof actor !== "undefined" ? actor : null)';
  return header+'if (!api) return ui.notifications.warn("Включите модуль «Ролка-рогалик» и перезагрузите мир.");\nreturn await api.'+call+';\n';
}
const signatures={
  feed:"necroFeedRequest",power:"necroPowerRequest",harvest:"necroHarvestRequest",seal:"necroSealRequest",
  kiss:"necroKissRequest",ghost:"necroGhostRequest",flesh:"necroCorrectionRequest",ward:"necroCorrectionRequest",mind:"necroCorrectionRequest"
};
export function classify(m){
  if(m.type!=="script")return null;
  const command=normalize(m.command),name=normalize(m.name).toLowerCase();
  if(!command)return null;
  const exact=Object.keys(knownFingerprints).find(role=>knownFingerprints[role]===fingerprint(command));
  if(exact)return {role:exact,modified:false};
  const link=m.getFlag?.("world","necroBookMenuLink");
  const correction=m.getFlag?.("world","necroCorrectionKind");
  if(link&&command.includes("globalThis.openNecronomicon")&&!command.includes("necroBookHooks"))return {role:"book",modified:false};
  if(command.includes("necroCoreHooks")&&command.includes("necroFeedRequest")&&command.includes("necroGhostRequest")&&command.includes("necroBondRequest")&&!/установк|установщик|patch/i.test(command.split("\n")[0]))return {role:"core",modified:true};
  if(command.includes("necroBookHooks")&&command.includes("globalThis.openNecronomicon")&&command.includes("necroBookMenu")&&!/установк|установщик|patch/i.test(command.split("\n")[0]))return {role:"bookCore",modified:true};
  if(command.includes("globalThis.openNecronomicon")&&!command.includes("necroBookHooks")&&nameRoles.get(name)==="book")return {role:"book",modified:true};
  const role=(["flesh","ward","mind"].includes(correction)?correction:nameRoles.get(name))??null;
  if(role&&signatures[role]&&command.includes(signatures[role]))return {role,modified:true};
  // Unknown core scripts must not coexist with the new event handlers.
  if((role==="core"||role==="bookCore")&&!command.startsWith("// Ролка-рогалик: undead API ("))return {role,unknown:true};
  return null;
}
export function buildPlan(macros){
  const entries=[],unknown=[];
  for(const m of macros){
    const c=classify(m);if(!c)continue;
    if(c.unknown){unknown.push({id:m.id,name:m.name,role:c.role});continue;}
    const replacement=macroCommand(c.role);
    if(normalize(m.command)===normalize(replacement))continue;
    entries.push({id:m.id,name:m.name,role:c.role,modified:c.modified,command:m.command,replacement});
  }
  return {entries,unknown};
}
export function assertMigrationReady(plan,allowModified=false){
  if(plan.unknown.length)throw Error("Не распознаны основные макросы: "+plan.unknown.map(x=>x.name).join(", ")+". Перенос остановлен, чтобы избежать одновременного запуска двух версий.");
  if(!allowModified&&plan.entries.some(e=>e.modified))throw Error("Есть изменённые или более старые версии макросов. Нужно подтвердить замену на версии из модуля.");
}
export async function replaceCommands(entries,lookup,{reverse=false}={}){
  const old=e=>reverse?e.replacement:e.command,next=e=>reverse?e.command:e.replacement;
  const changed=[];
  try{
    // Do not overwrite any macro edited since the dialog was opened.
    for(const e of entries){
      const m=lookup(e.id);
      if(!m||m.command!==old(e))throw Error("Макрос изменён или отсутствует: "+e.name);
    }
    for(const e of entries){
      const m=lookup(e.id);
      if(m.command!==old(e))throw Error("Макрос изменён: "+e.name);
      await m.update({command:next(e)});changed.push(e);
    }
  }catch(error){
    for(const e of changed.reverse()){
      try{const m=lookup(e.id);if(m?.command===next(e))await m.update({command:old(e)});}
      catch(restoreError){console.error(ID,"Не удалось восстановить макрос",e.name,restoreError);}
    }
    throw error;
  }
}
const backupList=()=>game.journal.filter(j=>j.getFlag(ID,BACKUP)?.entries).sort((a,b)=>b.getFlag(ID,BACKUP).at-a.getFlag(ID,BACKUP).at);
const checkGM=()=>{if(!gm())throw Error("Перенос доступен только активному GM.");if(game.combats.some(c=>c.started))throw Error("Завершите активные бои перед переносом или восстановлением.");};
let busy=false;
export async function migrate(plan,allowModified=false){
  checkGM();if(busy)throw Error("Перенос уже выполняется.");
  if(game.settings.get(ID,ENABLED))throw Error("Интеграция уже включена.");
  assertMigrationReady(plan,allowModified);busy=true;
  let changed=false;
  try{
    // Backup in the world's own, private Journal; no external upload or actor modifications.
    await JournalEntry.create({name:"Резерв макросов нежити — "+new Date().toISOString(),ownership:{default:0},
      flags:{[ID]:{[BACKUP]:{at:Date.now(),version:game.modules.get(ID).version,entries:plan.entries}}}});
    await replaceCommands(plan.entries,id=>game.macros.get(id));changed=true;
    await game.settings.set(ID,ENABLED,true);
  }catch(error){
    if(changed)try{await replaceCommands(plan.entries,id=>game.macros.get(id),{reverse:true});}catch(e){console.error(ID,"Восстановление из журнала необходимо",e);}
    throw error;
  }finally{busy=false;}
}
export async function rollback(){
  checkGM();if(busy)throw Error("Другая операция выполняется.");
  if(!game.settings.get(ID,ENABLED))throw Error("Интеграция не включена.");
  const backup=backupList()[0]?.getFlag(ID,BACKUP);
  if(!backup)throw Error("Резервная копия не найдена.");
  busy=true;let restored=false;
  try{
    await replaceCommands(backup.entries,id=>game.macros.get(id),{reverse:true});restored=true;
    await game.settings.set(ID,ENABLED,false);
  }catch(error){
    if(restored)try{await replaceCommands(backup.entries,id=>game.macros.get(id));}catch(e){console.error(ID,e);}
    throw error;
  }finally{busy=false;}
}
export async function openMigration(){
  try{
    checkGM();
    const Dialog=foundry.applications.api.DialogV2,enabled=game.settings.get(ID,ENABLED);
    if(enabled){
      const choice=await Dialog.wait({window:{title:"Интеграция скриптов нежити"},content:"<p>Интеграция включена. Скрипты обновляются вместе с модулем. Если вы только что выполнили перенос, перезагрузите мир и попросите игроков переподключиться.</p><p>При восстановлении проверяется, что команды макросов с момента переноса не изменялись. Ресурсы и состояние персонажей не откатываются.</p>",buttons:[{action:"restore",label:"Восстановить старые команды"},{action:"close",label:"Закрыть",default:true}],rejectClose:false});
      if(choice==="restore"&&globalThis.confirm("Восстановить старые команды и отключить интеграцию? После этого всем нужно перезагрузить мир.")){
        await rollback();ui.notifications.info("Старые команды восстановлены. Перезагрузите мир на всех клиентах.");
      }
      return;
    }
    const plan=buildPlan(game.macros),items=plan.entries.map(e=>"<li>"+esc(e.name)+(e.modified?" — изменённая версия":"")+"</li>").join("");
    const modified=plan.entries.some(e=>e.modified);
    const unknown=plan.unknown.map(e=>esc(e.name)).join(", ");
    const content="<p>Переносит логику в модуль, сохраняя ID, иконки, права и флаги макросов. Создаёт приватный резерв команд в журнале. Персонажей и предметы не заменяет.</p>"+
      "<p>Основные версии: Некроэнергия v14.2 и Некрономикон v7. Распознано макросов: "+plan.entries.length+".</p>"+
      (items?"<ul style='max-height:240px;overflow:auto'>"+items+"</ul>":"<p>Совместимые макросы в мире не найдены; новые макросы автоматически не выдаются.</p>")+
      (unknown?"<p><b>Перенос заблокирован:</b> "+unknown+". Необходимо проверить исходный код.</p>":"")+
      (modified?"<p><b>Внимание:</b> изменённые версии будут заменены сохранёнными версиями модуля. Сравните с вашим актуальным кодом перед подтверждением.</p>":"")+
      "<p>После переноса обязательно перезагрузите мир у GM и у всех игроков. Не проводите бой до перезагрузки.</p>";
    const choice=await Dialog.wait({window:{title:"Интеграция скриптов нежити"},content,buttons:[{action:"migrate",label:modified?"Заменить с резервной копией":"Перенести и включить",disabled:!!unknown},{action:"cancel",label:"Отмена",default:true}],rejectClose:false});
    if(choice!=="migrate")return;
    if(modified&&!globalThis.confirm("Подтверждаете замену изменённых команд версиями v14.2/v7? Ваши оригиналы сохранятся в приватном журнале."))return;
    await migrate(plan,modified);ui.notifications.info("Перенос завершён. Перезагрузите мир и попросите всех игроков переподключиться.",{permanent:true});
  }catch(e){console.error(ID,e);ui.notifications.error("Интеграция нежити: "+e.message);}
}
