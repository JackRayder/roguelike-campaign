import {ID,esc} from "../core/services.mjs";
import {gmRecipients} from "./privacy.mjs";
import {macroCommand} from "./migration.mjs";

// A vow is a timed PF2e effect; progress lives in its flag, not its editable badge.
export const VOW_COST=20, VOW_ROUNDS=3, VOW_GOAL=2;
export const VOWS=Object.freeze({
  vowAttack:{name:"Обет воздаяния",img:`modules/${ID}/assets/undead/vow-attack-holy.webp`,oldImg:"icons/svg/sword.svg",previousImg:`modules/${ID}/assets/undead/vow-attack.webp`,
    rules:"Две успешные скрытые атаки за три раунда. Вторая наносит дополнительно 2d6 духовного урона; при критическом попадании этот урон удваивается."},
  vowGuard:{name:"Обет стойкости",img:`modules/${ID}/assets/undead/vow-guard.webp`,oldImg:"icons/svg/shield.svg",
    rules:"Два промаха (включая критические) атак противников по вам за три раунда. Награда: 2d6 + уровень временных ОЗ до окончания боя."}
});
const KEY="necroPilgrimVow", REWARD="necroPilgrimReward";
const stateOf=i=>i?.getFlag?.("world",KEY);
const rewardOf=i=>i?.getFlag?.("world",REWARD);
// Preserve custom art; upgrade only missing icons and previous module defaults.
const vowIcon=(kind,img)=>!img||img===VOWS[kind].oldImg||img===VOWS[kind].previousImg?VOWS[kind].img:img;
function managedVowKind(i){
  if(i.type==="effect"){
    if(rewardOf(i))return "vowGuard";
    return stateOf(i)?.kind;
  }
  if(["action","feat"].includes(i.type))return i.getFlag?.(ID,"vowAbility");
}
export async function migrateVowIcons(actors,macros=game.macros??[]){
  for(const m of macros){
    const kind=m.getFlag?.(ID,"vowMacro");
    if(Object.hasOwn(VOWS,kind)){
      const img=vowIcon(kind,m.img);
      if(img!==m.img)await m.update({img});
    }
  }
  for(const a of actors){
    const updates=[];
    for(const i of a.items??[]){
      const kind=managedVowKind(i);
      if(Object.hasOwn(VOWS,kind)){
        const img=vowIcon(kind,i.img);
        if(img!==i.img)updates.push({_id:i.id,img});
      }
    }
    if(updates.length)await a.updateEmbeddedDocuments("Item",updates);
  }
}
export const vowEffect=a=>a?.items?.find(i=>i.type==="effect"&&stateOf(i));
const actorLevel=a=>Math.max(0,Number(a.level??a.system?.details?.level?.value)||0);
const ownAbility=(a,kind)=>a?.items?.find(i=>["action","feat"].includes(i.type)&&i.name.trim()===VOWS[kind]?.name);
const energyValue=a=>{
  const r=a?.getResource?.("necro-energy");
  return r?Number(r.value)+Math.min(0,Number(a.getFlag("world","necroEnergyDebt"))||0):NaN;
};
const id=x=>typeof x==="string"?x:x?.id;
export function sameToken(b,t){
  if(!b||!t)return false;
  if(b.token?.uuid)return b.token.uuid===t.uuid;
  const scene=id(b.sceneId)??b._source?.sceneId??id(b.parent?.scene);
  return (id(b.tokenId)??b._source?.tokenId)===t.id&&(!scene||scene===t.parent?.id);
}
export const combatant=c=>c?.combatant??c?.turns?.[c.turn]??c?.combatants?.get?.(c?.current?.combatantId);
const contains=(c,t)=>!!c?.combatants?.some(b=>sameToken(b,t));
const combatFor=t=>[game.combat,...game.combats].find(c=>c?.started&&contains(c,t));
const combatById=x=>game.combats.get(x);
export function vowLive(st,c){
  return !!st&&!!c?.started&&c.id===st.combat&&c.round>=st.round&&c.round<=st.until&&
    c.combatants.some(b=>b.token?.uuid===st.token||
      (id(b.tokenId)??b._source?.tokenId)===st.tokenId&&
      (id(b.sceneId)??b._source?.sceneId??id(b.parent?.scene)??st.scene)===st.scene);
}
export function activeVow(a){
  const i=vowEffect(a), st=stateOf(i);
  return st&&st.progress<VOW_GOAL&&vowLive(st,combatById(st.combat))?i:null;
}
export function degreeOf(x){
  const d=String(x).replace(/[-_ ]/g,"").toLowerCase();
  return {"0":0,"1":1,"2":2,"3":3,criticalfailure:0,failure:1,success:2,criticalsuccess:3}[d];
}
const ctx=m=>m?.flags?.pf2e?.context??{};
export const outcome=m=>degreeOf(ctx(m).outcome)??degreeOf(m?.rolls?.[0]?.options?.degreeOfSuccess);
const f=m=>m?.flags?.pf2e??{};
const isCheck=m=>["attack-roll","spell-attack-roll"].includes(ctx(m).type)&&m.rolls?.length>0;
const isStrike=m=>ctx(m).type==="attack-roll"&&(ctx(m).action==="strike"||ctx(m).options?.includes("action:strike"));
const itemKey=m=>f(m).origin?.uuid??ctx(m).identifier?.split(".")[0]??m.item?.uuid??null;
const isStrikeDamage=m=>ctx(m).type==="damage-roll"&&ctx(m).sourceType==="attack"&&
  (f(m).strike?.damaging===true||ctx(m).domains?.includes("strike-damage"))&&m.rolls?.length>0;
const source=s=>s?.actor;
const normalized=s=>String(s??"").toLowerCase().trim().replace(/[\s_]+/g,"-");
export function hasSneakDamage(msg,a){
  const features=a?.items?.filter(i=>i.slug==="sneak-attack"||i.system?.slug==="sneak-attack"||
    normalized(i.name)==="sneak-attack"||normalized(i.name)==="скрытая-атака")??[];
  const dice=f(msg).dice??msg?.rolls?.[0]?.options?.damage?.modifiers??[];
  return Array.isArray(dice)&&dice.some(d=>d.category==="precision"&&d.enabled===true&&!d.ignored&&Number(d.diceNumber)>0&&d.critical!==true&&
    (normalized(d.slug)==="sneak-attack"||features.some(i=>d.source===i.uuid||normalized(d.label)===normalized(i.name)||normalized(d.slug)===normalized(i.name))));
}
const tokenBySpeaker=m=>game.scenes.get(m.speaker?.scene)?.tokens.get(m.speaker?.token);
async function resolveToken(ref){
  if(!ref)return null;
  if(ref.documentName==="Token")return ref;
  if(ref.document?.documentName==="Token")return ref.document;
  if(typeof ref==="string")try{const d=await fromUuid(ref);return d?.documentName==="Token"?d:null;}catch{return null;}
  return null;
}
const sourceToken=async m=>await resolveToken(m.token)??tokenBySpeaker(m)??await resolveToken(ctx(m).origin?.token);
const targetToken=async m=>await resolveToken(ctx(m).target?.token??f(m).target?.token)??await resolveToken(m.target?.token);
function hostile(a,b){
  if(!a||!b||a.uuid===b.uuid)return false;
  if(typeof a.isEnemyOf==="function")return a.isEnemyOf(b)===true;
  // PF2e alliance is party/opposition/null; never count ordinary friendly sparring.
  if(a.alliance&&b.alliance)return a.alliance!==b.alliance;
  return a.type!==b.type&&a.isAllyOf?.(b)===false;
}
function stateFor(t,c,kind,request){
  return {kind,token:t.uuid,tokenId:t.id,scene:t.parent.id,combat:c.id,round:c.round,until:c.round+VOW_ROUNDS-1,
    progress:0,pending:null,seen:[],request};
}
function sourceEffect(kind,st,img,level){
  return {name:VOWS[kind].name+" 0/"+VOW_GOAL,type:"effect",img:vowIcon(kind,img),
    system:{description:{value:"<p>"+esc(VOWS[kind].rules)+"</p><p>До завершения обета питание и получение некроэнергии запрещены.</p>"},
      duration:{value:-1,unit:"unlimited",expiry:null,sustained:false},tokenIcon:{show:true},
      badge:{type:"counter",value:0,min:0,max:VOW_GOAL},rules:[],level:{value:level},traits:{value:[]}},
    flags:{world:{[KEY]:st}}};
}
const recipients=a=>[...new Set([...gmRecipients(),...game.users.filter(u=>!u.isGM&&a?.testUserPermission(u,"OWNER")).map(u=>u.id)])];
const send=async(a,text)=>ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:a}),content:"<p>"+esc(text)+"</p>",whisper:recipients(a)});
const tell=(userId,text)=>ChatMessage.create({content:"<p>"+esc(text)+"</p>",whisper:[...new Set([...gmRecipients(),userId])]});
const updateState=(i,st)=>i.update({["flags.world."+KEY]:st,name:VOWS[st.kind].name+" "+st.progress+"/"+VOW_GOAL,"system.badge.value":st.progress});
// Choose the latest matching Strike check, including failures; never count a repeated damage click.
export function matchDamage(st,{target,item,degree}){
  const p=st?.pending;
  return p&&!st.seen.includes(p.id)&&p.target===target&&item&&p.item===item&&p.degree===degree&&degree>=2?p:null;
}
export const attackFormula=(critical,doubleDice=false)=>critical
  ?doubleDice?"{4d6[spirit]}":"{(2 * (2d6))[spirit]}" : "{2d6[spirit]}";
function rewardSource(a,st,n){
  // Track creation order across multiple blessings in the same encounter, even
  // when the next TempHP update arrives late or several grants occur in one tick.
  const issuedAt=Math.max(Date.now(),...a.items.filter(x=>rewardOf(x)).map(x=>(Number(rewardOf(x).issuedAt)||0)+1));
  return {name:"Обет стойкости — благословение",type:"effect",img:vowIcon("vowGuard",ownAbility(a,"vowGuard")?.img),
    system:{description:{value:"<p>Временные ОЗ от исполненного обета. Остаток исчезает при завершении боя.</p>"},
      duration:{value:-1,unit:"unlimited",expiry:null,sustained:false},tokenIcon:{show:true},
      rules:[{key:"TempHP",value:n,events:{onCreate:true,onTurnStart:false}}],level:{value:actorLevel(a)},traits:{value:[]}},
    flags:{world:{[REWARD]:{combat:st.combat,token:st.token,request:st.request,issuedAt}}}};
}

export async function activateVow(kind,actorHint){
  const kindData=VOWS[kind];if(!kindData)return;
  const a=actorHint??canvas.tokens.controlled[0]?.actor??game.user.character;
  if(!a?.isOwner||!ownAbility(a,kind))return ui.notifications.warn("Этот обет ещё не открыт у выбранного персонажа.");
  const tokens=canvas.tokens.placeables.filter(t=>t.actor?.uuid===a.uuid);
  const t=canvas.tokens.controlled.find(t=>t.actor?.uuid===a.uuid)??(tokens.length===1?tokens[0]:null);
  const c=t&&combatFor(t.document), gm=game.users.activeGM;
  if(!gm)return ui.notifications.warn("Нужен подключённый GM.");
  if(!c||!sameToken(combatant(c),t.document))return ui.notifications.warn("Обет можно принести только в свой ход в начатом бою.");
  if(activeVow(a))return ui.notifications.warn("У вас уже есть действующий обет.");
  if(!(energyValue(a)>=VOW_COST))return ui.notifications.warn("Нужно "+VOW_COST+" некроэнергии.");
  return ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:a,token:t.document}),content:"<p>Принесение обета: "+esc(kindData.name)+".</p>",
    whisper:[gm.id],flags:{world:{necroVowRequest:{kind,caster:t.document.uuid}}}});
}

// Explicit GM grant. Do not grant other vampires or overwrite existing custom code, art or resources.
export async function installVows(actorHint){
  if(!game.user.isGM)return ui.notifications.warn("Выдача обетов доступна только GM.");
  const a=actorHint??canvas.tokens.controlled[0]?.actor;
  if(a?.type!=="character"||!a.getResource?.("necro-energy"))return ui.notifications.warn("Выделите токен вампира-плута с некроэнергией.");
  for(const [kind,v] of Object.entries(VOWS)){
    const command=macroCommand(kind), ownership={default:0};
    for(const u of game.users)if(!u.isGM&&a.testUserPermission(u,"OWNER"))ownership[u.id]=2;
    let macro=game.macros.find(m=>m.getFlag(ID,"vowMacro")===kind);
    if(!macro)macro=await Macro.create({name:v.name,type:"script",img:v.img,command,ownership,flags:{[ID]:{vowMacro:kind}}});
    else{
      if(macro.command!==command)throw Error("Изменён макрос "+macro.name+". Не заменяю пользовательский код.");
      const next={...macro.ownership};for(const [k,v] of Object.entries(ownership))if(k!=="default")next[k]=Math.max(next[k]??0,v);
      const img=vowIcon(kind,macro.img);
      await macro.update({ownership:next,...(img!==macro.img?{img}:{})});
    }
    const existing=ownAbility(a,kind);
    if(!existing)await a.createEmbeddedDocuments("Item",[{
      name:v.name,type:"action",img:v.img,
      system:{actionType:{value:"action"},actions:{value:1},description:{value:"<p>"+esc(v.rules)+"</p><p>20 некроэнергии. Только в свой ход. Нельзя питаться во время обета; при неудаче энергия не возвращается.</p><p>@UUID["+macro.uuid+"]{Принести обет}</p>"},
        traits:{value:[]},rules:[]},flags:{[ID]:{vowAbility:kind}}
    }]);
    else{
      const img=vowIcon(kind,existing.img);
      if(img!==existing.img)await existing.update({img});
    }
  }
  ui.notifications.info("Обеты выданы: "+a.name+". Макросы доступны в панели макросов.");
}

export function startVows({on,enqueue,active,energy,setEnergy,canSpend,dead,damageRoll,damage,show}){
  // Process with the same authoritative queue as feeding and all other necroenergy abilities.
  async function begin(msg,userId,req){
    const u=game.users.get(userId), t=await resolveToken(req.caster), a=source(t), kind=req.kind,c=t&&combatFor(t);
    if(!Object.hasOwn(VOWS,kind)||!u||a?.type!=="character"||!a.testUserPermission(u,"OWNER")||
      !ownAbility(a,kind)||dead(a)||a.canAct===false||a.items.some(i=>i.getFlag("world","necroGhost")))
      return tell(userId,"Обет: недопустимый персонаж или способность.");
    if(!c||!sameToken(combatant(c),t))return tell(userId,"Обет доступен только в свой ход.");
    if(activeVow(a))return tell(userId,"У персонажа уже есть действующий обет.");
    const expired=vowEffect(a);if(expired)await expired.delete();
    if(!canSpend(a,VOW_COST))return tell(userId,"Недостаточно некроэнергии.");
    const before=energy(a).value, st=stateFor(t,c,kind,msg.id);
    try{
      await setEnergy(a,before-VOW_COST);
      if(energy(a)?.value!==before-VOW_COST)throw Error("Ресурс не изменён.");
      await a.createEmbeddedDocuments("Item",[sourceEffect(kind,st,ownAbility(a,kind)?.img,actorLevel(a))]);
    }catch(error){
      if(stateOf(vowEffect(a))?.request!==msg.id)await setEnergy(a,before);
      throw error;
    }
    await send(a,VOWS[kind].name+": обет принят, −"+VOW_COST+" некроэнергии. Прогресс 0/"+VOW_GOAL+".");
  }
  // Creating an embedded effect can rebuild a synthetic actor; delete by ID on the
  // current actor, rather than holding an outdated Item document across updates.
  async function removeVow(a,i){
    if(a?.items?.get(i.id))await a.deleteEmbeddedDocuments("Item",[i.id]);
  }
  async function finishGuard(t,i,st){
    const a=t.actor, roll=await new Roll("2d6+"+actorLevel(a)).evaluate(), old=Number(a.system.attributes.hp.temp)||0;
    // TempHP handles non-stacking and updates actor HP via its onCreate rule.
    // In v14 the prepared HP may still be stale when createEmbeddedDocuments resolves.
    // Once creation succeeds, do not compare that transient value or issue a second grant.
    if(roll.total>old){
      const created=await a.createEmbeddedDocuments("Item",[rewardSource(a,st,roll.total)]);
      if(!created?.length)throw Error("Не удалось создать благословение Обета стойкости.");
    }
    await removeVow(t.actor,i);
    await show(roll,t.actor,VOWS[st.kind].name+" — временные ОЗ");
    await send(t.actor,VOWS[st.kind].name+": исполнен. "+(roll.total>old
      ?"Благословение: "+roll.total+" временных ОЗ (не складываются)."
      :"Сохранены имеющиеся временные ОЗ: "+old+"."));
  }
  async function finishAttack(s,t,i,st,d){
    const a=s.actor;
    // A separate spirit damage instance, applied once by GM via PF2e IWR, without modifying ordinary Strike damage.
    const roll=await damageRoll(attackFormula(d===3,game.settings.get("pf2e","critRule")!=="doubledamage"));
    await damage(t,roll,true);
    await i.delete();
    await show(roll,a,VOWS[st.kind].name+" — "+(d===3?"критическое попадание, двойной духовный урон":"2d6 духовного урона"));
    await send(a,VOWS[st.kind].name+": исполнен. "+t.name+" — "+roll.total+" духовного урона до защит.");
  }
  async function advance(token,i,st,message,other,d){
    if(st.seen.includes(message.id)||st.progress>=VOW_GOAL)return;
    const next={...st,progress:st.progress+1,seen:[...st.seen,message.id]};
    // Persist the counted attack before rolling any reward; no duplicate reward on retry/re-render.
    await updateState(i,next);
    if(next.progress<VOW_GOAL)return send(token.actor,VOWS[st.kind].name+": "+next.progress+"/"+VOW_GOAL+".");
    if(st.kind==="vowGuard")await finishGuard(token,i,next);
    else await finishAttack(token,other,i,next,d);
  }
  async function check(msg){
    if(!isCheck(msg)||ctx(msg).isReroll===true)return;
    const s=await sourceToken(msg),t=await targetToken(msg),d=outcome(msg);
    if(!s||!t||!hostile(s.actor,t.actor)||d===undefined)return;
    const guard=activeVow(t.actor), gs=stateOf(guard);
    if(gs?.kind==="vowGuard"&&gs.token===t.uuid&&d<=1&&contains(combatById(gs.combat),s))
      await advance(t,guard,gs,msg,s,d);
    const attack=activeVow(s.actor), as=stateOf(attack);
    if(as?.kind==="vowAttack"&&as.token===s.uuid&&isStrike(msg)&&contains(combatById(as.combat),t)){
      const item=itemKey(msg);
      if(item)await updateState(attack,{...as,pending:{id:msg.id,target:t.uuid,item,degree:d}});
    }
  }
  async function rolledDamage(msg){
    if(!isStrikeDamage(msg))return;
    const s=await sourceToken(msg),t=await targetToken(msg);
    if(!s||!t||!hostile(s.actor,t.actor))return;
    const i=activeVow(s.actor),st=stateOf(i),d=outcome(msg);
    if(st?.kind!=="vowAttack"||st.token!==s.uuid||!contains(combatById(st.combat),t)||!hasSneakDamage(msg,s.actor))return;
    const p=matchDamage(st,{target:t.uuid,item:itemKey(msg),degree:d});
    if(!p)return;
    await advance(s,i,st,{id:p.id},t,d);
  }
  function allActors(){
    const a=new Map(game.actors.map(x=>[x.uuid,x]));
    for(const scene of game.scenes)for(const t of scene.tokens)if(t.actor)a.set(t.actor.uuid,t.actor);
    return a.values();
  }
  async function cleanup(actors=allActors()){
    for(const a of actors){
      if(!a)continue;
      const i=vowEffect(a),st=stateOf(i);
      if(st&&st.progress>=VOW_GOAL){
        // Recovery for a 2/2 marker left behind by a failed finalization in 2.3.0.
        // Never roll or apply the reward again; it may already have been granted.
        await removeVow(a,i);
        await send(a,VOWS[st.kind]?.name+": завершённый статус снят. Награда повторно не начисляется.");
      }else if(st&&(!vowLive(st,combatById(st.combat))||dead(a))){
        await removeVow(a,i);await send(a,VOWS[st.kind]?.name+": обет завершён без награды.");
      }
      const rewards=a.items.filter(x=>rewardOf(x));
      const hp=a.system.attributes.hp, raw=a._source?.system?.attributes?.hp;
      const tempSource=hp?.tempSource??hp?.tempsource??raw?.tempSource??raw?.tempsource;
      const current=rewards.find(x=>x.id===tempSource);
      for(const effect of rewards){
        const r=rewardOf(effect), c=combatById(r.combat);
        const older=current&&current.id!==effect.id&&(Number(rewardOf(current).issuedAt)||0)>(Number(r.issuedAt)||0);
        if(c?.started&&!dead(a)&&!older)continue;
        // Remove older blessings only after a newer TempHP source is confirmed.
        // Never delete a newly created blessing while the source still points
        // at a previous one. At combat end the native rule clears only its own grant.
        await effect.delete();
      }
    }
  }
  const task=(fn,userId)=>enqueue(fn,async e=>{
    console.error(ID,"Обеты паломника:",e);
    await tell(userId??game.user.id,"Обет: ошибка. GM: проверьте F12 → Console и состояние эффекта.");
  });
  on("createChatMessage",(msg,_,userId)=>{
    if(!active())return;
    const req=msg.getFlag("world","necroVowRequest");
    if(req)return task(()=>begin(msg,userId,req),userId);
    if(isCheck(msg))return task(()=>check(msg),userId);
    if(isStrikeDamage(msg))return task(()=>rolledDamage(msg),userId);
  });
  for(const e of ["updateCombat","deleteCombat","deleteCombatant","deleteToken","canvasReady"])
    on(e,()=>{if(active())task(cleanup);});
  on("updateActor",a=>{if(active()&&(vowEffect(a)||a?.items?.some(rewardOf)))task(()=>cleanup([a]));});
  on("updateActorDelta",d=>{const a=d.parent?.actor;if(active()&&(vowEffect(a)||a?.items?.some(rewardOf)))task(()=>cleanup([a]));});
  if(active()){
    task(()=>migrateVowIcons(allActors()));
    task(cleanup);
  }
}
