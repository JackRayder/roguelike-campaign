import {ID,PATH,flag,flags,gm,notify,getCombat} from "./core/services.mjs";
import {registerBoss,allBosses,byId,bossForScene,sceneForBoss,sceneForCombat,LEGACY_BOSS_ID} from "./core/registry.mjs";
import {registerProgress,progress,recordCompletion} from "./core/progression.mjs";
import {makePanel} from "./core/campaign-panel.mjs";
import {registerUndead,startUndead,undead} from "./undead/index.mjs";
import {phobia,startPhobia} from "./undead/phobia.mjs";
import {music,syncMusicLibrary} from "./core/music.mjs";
import {makeEditor} from "./editor/panel.mjs";
import {controller as fleshButcher} from "../bosses/flesh-butcher/controller.mjs";

// Add each new boss here; no changes to global hooks or the shared panel are needed.
registerBoss(fleshButcher);
let queue=Promise.resolve();
function task(fn){
  queue=queue.then(async()=>{if(!gm())throw Error("Операции доступны активному GM.");await fn();})
    .catch(error=>{console.error(ID,error);notify("Ролка-рогалик: "+error.message,"error");})
    .finally(()=>panel.render());
  return queue;
}
export async function dispatchCombat(combat){
  const scene=sceneForCombat(combat),controller=bossForScene(scene);
  if(!controller)return;
  await controller.onCombat(combat,scene);
  await recordCompletion(controller,scene);
}
export async function dispatchActor(actor){
  for(const scene of game.scenes){
    const controller=bossForScene(scene);
    if(!controller||!scene.tokens?.some(t=>flag(t,"role")==="boss"&&(t.actor?.id===actor.id||t.actorId===actor.id)))continue;
    await controller.onActorUpdate?.(actor,scene);
    await recordCompletion(controller,scene);
  }
}
export async function runAction(controller,act,scene,i){
  // A queued operation uses the boss and scene selected at click time.
  if(scene&&bossForScene(scene)!==controller)throw Error("Арена не принадлежит выбранному боссу.");
  if(act==="create"){
    const created=await controller.createArena(scene);
    if(created)await recordCompletion(controller,created);
    return created;
  }
  if(!scene)return;
  if(act==="view")await scene.view();
  else if(act==="prepare")await controller.prepareCombat?.(scene);
  else if(act==="refresh"){
    const c=getCombat(scene);
    if(c)await controller.onCombat(c,scene);
  } else if(Object.hasOwn(controller.actions??{},act)){
    // Collect a completed attempt before resetting it.
    if(act==="reset")await recordCompletion(controller,scene);
    await controller.actions[act](scene,i);
  }
  await recordCompletion(controller,scene);
}
const editor=makeEditor();
const panel=makePanel({runAction,task,openEditor:editor.open,openUndead:undead.openMigration});
export const open=panel.open;
Hooks.once("init",()=>{
  registerProgress();
  registerUndead();
  game.keybindings.register(ID,"panel",{name:"Открыть панель боссов «Ролка-рогалик»",editable:[{key:"KeyM",modifiers:["Control","Shift"]}],restricted:true,onDown:()=>{open();return true;}});
});
Hooks.once("ready",()=>{
  if(game.system.id!=="pf2e")return;
  game.modules.get(ID).api={
    open,
    openEditor:editor.open,
    undead,
    music,
    phobia,
    listBosses:()=>allBosses().map(({id,title,arenaName})=>({id,title,arenaName})),
    getProgress:()=>game.user?.isGM?foundry.utils.deepClone(progress()):null,
    createArena:(id=LEGACY_BOSS_ID)=>task(async()=>{
      const controller=byId(id);if(!controller)throw Error("Неизвестный босс: "+id);
      await runAction(controller,"create",sceneForBoss(id,canvas?.scene));
    })
  };
  void startUndead();
  startPhobia();
  if(gm()){
    void syncMusicLibrary().catch(error=>{console.error(ID,error);notify("Ролка-рогалик: "+error.message,"error");});
    if(!game.macros.some(m=>flag(m,"role")==="macro"))Macro.create({name:"Рогалик — Боссы",type:"script",img:PATH+"boss.webp",command:'game.modules.get("flesh-massacre")?.api?.open();',flags:flags("macro")}).catch(console.error);
    task(async()=>{
      for(const scene of game.scenes){
        const controller=bossForScene(scene);if(!controller)continue;
        const c=getCombat(scene);
        if(c?.round)await controller.onCombat(c,scene);
        await recordCompletion(controller,scene);
      }
    });
  }
});
Hooks.on("updateCombat",(combat,changes)=>{if(gm()&&sceneForCombat(combat)&&("round" in changes||"turn" in changes))task(()=>dispatchCombat(combat));});
Hooks.on("updateActor",actor=>{
  if(!gm())return;
  if(game.scenes.some(s=>bossForScene(s)&&s.tokens?.some(t=>flag(t,"role")==="boss"&&(t.actor?.id===actor.id||t.actorId===actor.id))))task(()=>dispatchActor(actor));
});
Hooks.on("updateScene",s=>{if(bossForScene(s))panel.render();});
Hooks.on("createToken",t=>{if(bossForScene(t.parent))panel.render();});
Hooks.on("deleteToken",t=>{if(bossForScene(t.parent))panel.render();});
Hooks.on("preUpdateToken",(t,changes)=>bossForScene(t.parent)?.preUpdateToken?.(t,changes));
// Keep old JS imports working for development integrations.
export {createArena,onCombat,activateColumn,shortCircuit,inspect,reset,prepareCombat,syncBoss,stopIfDead} from "../bosses/flesh-butcher/controller.mjs";
