import {ID} from "../core/services.mjs";
import {startCore} from "./core.mjs";
import {startBook} from "./book.mjs";
import {actions} from "./player-actions.mjs";
import {installVows} from "./vows.mjs";
import {ENABLED,openMigration,macroCommand} from "./migration.mjs";
let started=false,starting=null;
const enabled=()=>game.settings.get(ID,ENABLED);
export function registerUndead(){
  game.settings.register(ID,ENABLED,{scope:"world",config:false,type:Boolean,default:false});
}
function cleanup(){
  for(const key of ["necroCoreHooks","necroBookHooks"]){
    for(const [event,handle] of globalThis[key]??[])Hooks.off(event,handle);
    globalThis[key]=[];
  }
  for(const p of globalThis.necroBookPatches??[])if(p.proto[p.key]===p.wrapper)p.proto[p.key]=p.original;
  globalThis.necroBookPatches=[];
  delete globalThis.openNecronomicon;
}
export async function startUndead(){
  if(!enabled()||started)return;
  if(starting)return starting;
  starting=(async()=>{
    try{
      await startCore();
      await startBook();
      started=true;
      console.info(ID,"Автоматизация нежити подключена.");
    }catch(error){
      cleanup();console.error(ID,error);
      ui.notifications.error("Ролка-рогалик: не удалось запустить автоматизацию нежити. Проверьте F12 → Console.");
    }finally{starting=null;}
  })();
  return starting;
}
function ready(){
  if(!enabled()||!started){
    ui.notifications.warn("Интеграция нежити не запущена. GM: включите её в панели кампании и перезагрузите мир.");
    return false;
  }
  return true;
}
export const undead=Object.freeze({
  enabled,openMigration,macroCommand,
  status:()=>({enabled:enabled(),started}),
  async run(kind,actorHint){
    if(!ready())return;
    if(!Object.hasOwn(actions,kind))return ui.notifications.warn("Неизвестная способность: "+kind);
    return actions[kind](actorHint);
  },
  async installVows(actorHint){
    if(!ready())return;
    return installVows(actorHint);
  },
  async openBook(actorHint){
    if(!ready())return;
    return globalThis.openNecronomicon?.(actorHint);
  }
});
