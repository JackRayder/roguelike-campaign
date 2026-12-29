export const ID="flesh-massacre"; // Persistent Foundry namespace; do not rename.
export const PATH="modules/"+ID+"/assets/";
export const flags=(role,more={})=>({[ID]:{role,...more}});
export const flag=(d,key)=>d?.getFlag?.(ID,key);
export const gm=()=>game.user?.isGM && (!game.users.activeGM || game.users.activeGM.id===game.user.id);
export const combatSceneId=c=>typeof c?.scene==="string"?c.scene:c?.scene?.id??c?.sceneId;
export const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const hp=a=>a?.system?.attributes?.hp;
export const notify=(m,level="info")=>ui.notifications[level](m);
export const isArenaCombat=(c,s)=>!!c&&!!s&&(combatSceneId(c)?combatSceneId(c)===s.id:c.combatants?.some(x=>s.tokens?.some(t=>t.id===x.tokenId&&flag(t,"role")==="boss")));
export const getCombat=s=>game.combats.find(c=>isArenaCombat(c,s)&&c.active)??game.combats.find(c=>isArenaCombat(c,s));

export function makeGMChat(alias,bossId){
// Mechanical messages always go to GM users. No dependence on the chat's current roll mode.
function gmRecipients(){
  const recipients=game.users.filter(u=>u.isGM).map(u=>u.id);
  if(!recipients.length)throw Error("Не найден GM для приватного сообщения.");
  return recipients;
}
async function say(title,body,{narration="",hint=""}={}){
  const readAloud=narration?'<div style="border-top:1px solid #8e8477;margin-top:8px;padding-top:5px"><strong>Можно зачитать игрокам:</strong><blockquote style="margin:5px 0;padding-left:9px">'+esc(narration)+'</blockquote></div>':"";
  const gmHint=hint?'<div style="border-top:1px solid #8e8477;margin-top:5px;padding-top:5px"><strong>Подсказка GM:</strong> '+esc(hint)+'</div>':"";
  return ChatMessage.create({speaker:{alias},whisper:gmRecipients(),blind:false,flags:flags("chat",{visibility:"gm",narration:Boolean(narration),bossId}),content:'<section style="border-left:3px solid #9a5c50;padding:5px 10px"><strong>'+esc(title)+'</strong><div>'+body+'</div>'+readAloud+gmHint+'</section>'});
}
async function gmRollMessage(roll,metadata){
  // Build roll data without publishing it, then force recipients before creation.
  // Works with both legacy v13 rollMode and v14 messageMode, independent of client preferences.
  const data=await roll.toMessage(metadata,{create:false});
  return ChatMessage.create({...data,whisper:gmRecipients(),blind:false,flags:{...data.flags,[ID]:{role:"chat",visibility:"gm",bossId}}});
}
async function rolled(formula,title){const r=await new Roll(formula).evaluate();await gmRollMessage(r,{speaker:{alias},flavor:title});return r.total;}
return {say,gmRollMessage,rolled};
}
async function conditionSource(slug){
  const pack=game.packs.get("pf2e.conditionitems");
  if(!pack)return null;
  const index=await pack.getIndex({fields:["system.slug"]});
  const aliases=slug==="off-guard"?["off-guard","flat-footed"]: [slug];
  const entry=index.find(i=>aliases.includes(i.system?.slug)||aliases.includes(i.name?.toLowerCase().replace(/ /g,"-")));
  if(!entry)return null;
  return (await pack.getDocument(entry._id)).toObject();
}
export async function managedConditions(actor,desired){
  const existing=actor.items.filter(i=>flag(i,"managedCondition"));
  for(const item of existing){
    const slug=flag(item,"managedCondition");
    if(!(slug in desired))await item.delete();
    else if(desired[slug]>0 && item.system?.value?.isValued && item.system.value.value!==desired[slug])await item.update({"system.value.value":desired[slug]});
  }
  for(const [slug,value] of Object.entries(desired)){
    if(actor.items.some(i=>flag(i,"managedCondition")===slug))continue;
    const source=await conditionSource(slug);
    if(source){delete source._id;delete source._stats;source.flags={...source.flags,[ID]:{managedCondition:slug}};if(value>0&&source.system?.value?.isValued)source.system.value.value=value;await actor.createEmbeddedDocuments("Item",[source]);}
    else {
      console.warn(ID,"Condition not found:",slug);
      notify("Не найдена стандартная condition «"+slug+"»; примените её вручную по панели.","warn");
    }
  }
}
