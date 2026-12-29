import {ID,gm} from "./services.mjs";
const KEY="campaignProgress";
export function registerProgress(){
  game.settings.register(ID,KEY,{name:"Прогресс кампании",scope:"world",config:false,type:Object,default:{version:1,bosses:{}}});
}
export function progress(){
  return game.settings?.get?.(ID,KEY)??{version:1,bosses:{}};
}
// One permanent completion marker per registered boss, independent of arena reset.
// Not a loot grant, unlock or tally of individual attempts.
export async function recordCompletion(controller,scene){
  if(!gm()||!scene||!game.settings?.set)return false;
  const completion=controller.completion?.(scene);
  if(!completion)return false;
  const p=foundry.utils.deepClone(progress());
  p.bosses??={};
  if(p.bosses[controller.id]?.completed)return false;
  p.bosses[controller.id]={...completion,completed:true,sceneId:scene.id,at:new Date().toISOString()};
  await game.settings.set(ID,KEY,p);
  return true;
}
