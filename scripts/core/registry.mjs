import {flag,combatSceneId} from "./services.mjs";

export const LEGACY_BOSS_ID="flesh-butcher";
const registry=new Map();
export function registerBoss(controller){
  if(!/^[a-z][a-z0-9-]*$/.test(controller?.id??"")||!controller.title)throw Error("Некорректный ID или имя босса");
  if(registry.has(controller.id))throw Error("Повторная регистрация босса: "+controller.id);
  for(const key of ["createArena","render","onCombat","status"])if(typeof controller[key]!=="function")throw Error("Отсутствует метод "+key+" у "+controller.id);
  registry.set(controller.id,controller);
  return controller;
}
export const allBosses=()=>[...registry.values()];
export const byId=id=>registry.get(id);
export function matchesBossDocument(doc,id){
  const tag=flag(doc,"bossId");
  return tag===id||(tag==null&&id===LEGACY_BOSS_ID);
}
export function bossForScene(scene){
  if(flag(scene,"role")!=="arena")return undefined;
  return byId(flag(scene,"bossId")??LEGACY_BOSS_ID);
}
export function sceneForBoss(id,preferred){
  if(bossForScene(preferred)?.id===id)return preferred;
  return game.scenes.find(s=>bossForScene(s)?.id===id);
}
export function sceneForCombat(combat){
  const id=combatSceneId(combat);
  // An explicit scene is authoritative, even if it is not part of this module.
  if(id)return game.scenes.find(s=>s.id===id&&bossForScene(s));
  const candidates=game.scenes.filter(s=>bossForScene(s)&&combat.combatants?.some(c=>s.tokens?.some(t=>t.id===c.tokenId&&flag(t,"role")==="boss")));
  return candidates.length===1?candidates[0]:undefined;
}
