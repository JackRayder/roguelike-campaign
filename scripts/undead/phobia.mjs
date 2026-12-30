import {ID,PATH,esc} from "../core/services.mjs";

const TITLE="Пирофобия — Инстинкт самосохранения";
export const ICON=PATH+"undead/pyrophobia.webp";
const REQUEST="phobiaRequest", ROLL="phobiaRoll", CHOICE="phobiaChoice", EFFECT="phobiaEffect", ROUND="phobiaRound";
const MAX_AGE=15*60*1000;
export const PRESETS=Object.freeze({
  10:"Внезапная вспышка",15:"Получение урона огнём",20:"Крупный пожар",25:"Нахождение в огне",30:"Воспоминание о смерти"
});
const labels=["Критический провал","Провал","Успех","Критический успех"];
const choices={retreat:"Отступление",control:"Самообладание",suppress:"Подавление страха"};
const get=(d,key)=>d?.getFlag?.(ID,key);
const request=m=>get(m,REQUEST);
const authorId=m=>m?.author?.id??m?.user?.id??(typeof m?.user==="string"?m.user:m?._source?.user);
const trusted=m=>game.users.get(authorId(m))?.isGM===true;
const pending=r=>r&&["roll","choice"].includes(r.stage)&&r.expires>Date.now();
const privateTo=owner=>[...new Set([...game.users.filter(u=>u.isGM).map(u=>u.id),owner].filter(Boolean))];
const warn=s=>ui.notifications.warn(TITLE+": "+s);
const dialog=()=>foundry.applications.api.DialogV2;
const heading=()=>'<img src="'+ICON+'" style="width:64px;height:64px;object-fit:cover;float:left;margin:0 12px 8px 0;border-radius:4px" alt=""><p><strong>'+TITLE+'</strong></p>';
const tokenMatch=(b,t)=>b?.token?.uuid?b.token.uuid===t.uuid:
  (b?.tokenId?.id??b?.tokenId??b?._source?.tokenId)===t.id&&
  (!(b?.sceneId??b?._source?.sceneId)|| (b.sceneId?.id??b.sceneId??b._source?.sceneId)===t.parent?.id);
const combatFor=t=>[game.combat,...game.combats].find(c=>c?.started&&c.combatants.some(b=>tokenMatch(b,t)));
const getToken=async uuid=>{try{const t=await fromUuid(uuid);return t?.documentName==="Token"&&t.actor?t:null;}catch{return null;}};
const isOwner=(t,u)=>!!u&&!!t?.actor&&t.actor.testUserPermission(u,"OWNER");
const dead=a=>!a||a.isDead===true||a.hitPoints?.value<=0;
const will=a=>a?.getStatistic?.("will")??a?.saves?.will;
const marker=id=>"necro:phobia:"+id;
export function degree(x){
  return {"0":0,"1":1,"2":2,"3":3,criticalfailure:0,failure:1,success:2,criticalsuccess:3}[String(x).replace(/[-_ ]/g,"").toLowerCase()];
}
export const validDC=n=>Number.isInteger(n)&&n>=1&&n<=100;
export function consequence(d,choice,retreat=true){
  if(![0,1].includes(d)||!Object.hasOwn(choices,choice)||choice==="retreat"&&!retreat)return null;
  return {choice,frightened:choice==="suppress"?(d===0?3:2):d===0?1:0,slowed:choice==="control"?1:0,retreat:choice==="retreat"};
}
export function gate(state,combat){
  if(!combat?.started||state?.combat!==combat.id)return null;
  if(state.immune)return "Невосприимчивость к пирофобии до конца боя.";
  if(state.round===combat.round)return "Спасбросок пирофобии уже выполнен в этом раунде.";
  return null;
}
export function rollOutcome(msg,req,id,token,userId){
  if(userId!==req.owner||authorId(msg)!==userId||get(msg,ROLL)!==id||!msg.rolls?.length)return null;
  const c=msg.flags?.pf2e?.context??{}, r=msg.rolls[0];
  if(c.type!=="saving-throw"||c.isReroll||Number(c.dc?.value??c.dc)!==req.dc||
     !Array.from(c.options??[]).includes(marker(id))||
     msg.speaker?.token!==token.id||msg.speaker?.scene!==token.parent?.id)return null;
  const d=degree(c.outcome)??degree(r.degreeOfSuccess??r.options?.degreeOfSuccess);
  return [0,1,2,3].includes(d)?d:null;
}
export function nextTurnRound(combat,token){
  const i=combat?.turns?.findIndex(b=>tokenMatch(b,token))??-1;
  return i>=0?combat.round+(i<=combat.turn?1:0):null;
}
export function effectExpired(st,combat,token){
  if(!st.combat)return false;
  if(!combat?.started||!token)return true;
  const index=combat.turns?.findIndex(b=>tokenMatch(b,token))??-1;
  return index<0||combat.round>st.until||combat.round===st.until&&combat.turn>index;
}
const card=r=>heading()+"<p>"+esc(r.name)+" — "+esc(r.source)+" (Воля, КС "+r.dc+").</p>"+
  (r.stage==="roll"?"<p>Ожидается спасбросок.</p>":r.stage==="choice"?"<p>"+labels[r.degree]+": выберите реакцию.</p>":
  "<p>"+esc(r.summary??"Запрос завершён.")+"</p>")+
  (pending(r)?'<button type="button" class="fm-phobia-open">'+(r.stage==="roll"?"Бросить Волю":"Выбрать реакцию")+"</button>":"");
async function updateRequest(m,r,changes){
  const next={...r,...changes};
  await m.update({["flags."+ID+"."+REQUEST]:next,content:card(next)});
}
const liveCombat=(r,t)=>r.combat?combatFor(t)?.id===r.combat:!combatFor(t);
const available=()=>game.users.activeGM?.id===game.user.id&&game.user.isGM;
let queue=Promise.resolve(), opening=false;
const task=fn=>queue=queue.then(async()=>{if(available())await fn();}).catch(error=>{
  console.error(ID,TITLE,error);warn("Ошибка. Проверьте F12 → Console.");
});
function chooseOwners(t){
  const users=game.users.filter(u=>u.active&&!u.isGM&&isOwner(t,u));
  return [...users.sort((a,b)=>Number(b.character?.id===t.actor.id)-Number(a.character?.id===t.actor.id)),game.user];
}

export async function openPhobia(){
  if(!available())return warn("Инструмент доступен активному GM.");
  if(opening)return;
  opening=true;
  try{
    const selected=canvas.tokens.controlled;
    if(selected.length!==1||selected[0].actor?.type!=="character")return warn("Выделите один токен персонажа с пирофобией.");
    const t=selected[0].document, a=t.actor,c=combatFor(t);
    if(dead(a)||!will(a))return warn("У персонажа нет доступного спасброска Воли.");
    const found=game.messages.find(m=>trusted(m)&&pending(request(m))&&request(m).token===t.uuid);
    if(found){
      const r=request(found);
      if(!liveCombat(r,t)||r.stage==="roll"&&c&&r.round!==c.round){
        await updateRequest(found,r,{stage:"cancelled",summary:"Предыдущий запрос устарел."});
      }else{
        const answer=await dialog().wait({window:{title:TITLE},content:heading()+"<p>У персонажа уже есть незавершённый запрос. Можно напомнить игроку или отменить запрос.</p>",
          buttons:[{action:"remind",label:"Напомнить"},{action:"cancel",label:"Отменить запрос"},{action:"close",label:"Закрыть",default:true}],rejectClose:false});
        if(answer==="remind")await updateRequest(found,r,{ping:Date.now()});
        else if(answer==="cancel")await updateRequest(found,r,{stage:"cancelled",summary:"GM отменил запрос."});
        return;
      }
    }
    const blocked=gate(get(t,ROUND),c);if(blocked)return warn(blocked);
    const owners=chooseOwners(t);
    const input=await dialog().wait({
      window:{title:TITLE},
      content:heading()+"<p>Персонаж: <strong>"+esc(t.name)+"</strong></p><div style='clear:both'></div>"+
        '<div class="form-group"><label>Сложность</label><select name="preset">'+Object.entries(PRESETS).map(([dc,label])=>'<option value="'+dc+'"'+(dc==="15"?" selected":"")+'>'+dc+" — "+esc(label)+"</option>").join("")+'<option value="custom">Произвольная КС</option></select></div>'+
        '<div class="form-group"><label>Своя КС (если выбрана произвольная)</label><input name="custom" type="number" min="1" max="100" value="15"></div>'+
        '<div class="form-group"><label>Получатель</label><select name="owner">'+owners.map(u=>'<option value="'+esc(u.id)+'">'+esc(u.name)+(u.isGM?" (GM — тест)":"")+"</option>").join("")+'</select></div>'+
        '<div class="form-group"><label>Отступление возможно</label><input type="checkbox" name="retreat" checked></div>',
      buttons:[{action:"send",label:"Запросить спасбросок",callback:(_,button)=>Object.fromEntries(new FormData(button.form))},{action:"close",label:"Отмена"}],rejectClose:false
    });
    if(!input||typeof input!=="object")return;
    if(input.preset!=="custom"&&!Object.hasOwn(PRESETS,input.preset))return warn("Неизвестный вариант КС.");
    const dc=Number(input.preset==="custom"?input.custom:input.preset);
    if(!validDC(dc))return warn("КС должна быть целым числом от 1 до 100.");
    const owner=game.users.get(input.owner), current=await getToken(t.uuid), now=current&&combatFor(current);
    if(!current||!owner?.active||!isOwner(current,owner)||dead(current.actor))return warn("Токен или владелец больше недоступен.");
    if((now?.id??null)!==(c?.id??null)||now?.round!==c?.round)return warn("Боевой раунд изменился. Повторите запрос.");
    if(gate(get(current,ROUND),now))return warn(gate(get(current,ROUND),now));
    const r={stage:"roll",owner:owner.id,token:current.uuid,name:current.name,dc,
      source:PRESETS[input.preset]??"Особый источник страха",retreat:input.retreat==="on",
      combat:now?.id??null,round:now?.round??null,expires:Date.now()+MAX_AGE};
    await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:current.actor,token:current}),whisper:privateTo(owner.id),
      blind:false,content:card(r),flags:{[ID]:{[REQUEST]:r}}});
  }finally{opening=false;}
}

const dialogs=new Set(), sent=new Map();
const stamp=r=>r.stage+":"+String(r.ping??0);
function markSent(id,r){sent.set(id,stamp(r));if(sent.size>1000)sent.delete(sent.keys().next().value);}
async function offer(m){
  const r=request(m);
  if(!trusted(m)||!pending(r)||r.owner!==game.user.id||!game.users.activeGM||dialogs.has(m.id)||sent.get(m.id)===stamp(r))return;
  const t=await getToken(r.token);
  if(!isOwner(t,game.user)||dead(t?.actor)||!liveCombat(r,t)||dialogs.has(m.id))return;
  dialogs.add(m.id);
  try{
    if(r.stage==="roll"){
      const answer=await dialog().wait({window:{title:TITLE},content:heading()+"<p>"+esc(r.source)+"</p><p>Спасбросок Воли против КС "+r.dc+".</p>",
        buttons:[{action:"roll",label:"Бросить Волю"},{action:"later",label:"Позже",default:true}],rejectClose:false});
      if(answer!=="roll"||!pending(request(game.messages.get(m.id)))||request(game.messages.get(m.id))?.stage!=="roll")return;
      const stat=will(t.actor);
      if(!stat)return warn("Нет спасброска Воли.");
      const params={dc:{value:r.dc},token:t,skipDialog:true,rollMode:"gmroll",messageMode:"gm",createMessage:false,
        title:TITLE,extraRollOptions:["necro:internal-save",marker(m.id)],
        callback:async(_roll,_outcome,message)=>{
          const data=message.toObject();delete data._id;delete data._stats;
          if(!game.users.activeGM)throw Error("GM отключился.");
          await ChatMessage.create({...data,speaker:ChatMessage.getSpeaker({actor:t.actor,token:t}),whisper:privateTo(r.owner),blind:false,
            flags:{...data.flags,[ID]:{...data.flags?.[ID],[ROLL]:m.id}}});
          markSent(m.id,r);
        }};
      await (typeof stat.roll==="function"?stat.roll(params):stat.check.roll(params));
      if(sent.get(m.id)!==stamp(r))warn("Бросок не отправлен; откройте запрос снова.");
    }else if(r.stage==="choice"){
      const buttons=Object.entries(choices).filter(([k])=>k!=="retreat"||r.retreat).map(([action,label])=>{
        const c=consequence(r.degree,action,r.retreat);
        return {action,label:label+(c.frightened?" — Испуган "+c.frightened:"")+(c.slowed?" — Замедлен 1":"")};
      });
      const decision=await dialog().wait({window:{title:TITLE},content:heading()+"<p>"+labels[r.degree]+". Выберите реакцию.</p>"+
        "<p>Отступление: первым действием ближайшего следующего хода отдалитесь от огня. Самообладание: Замедлен 1 на этот ход. Подавление: продолжайте действовать с Испугом.</p>",
        buttons:[...buttons,{action:"later",label:"Позже"}],rejectClose:false});
      if(!consequence(r.degree,decision,r.retreat)||!pending(request(game.messages.get(m.id)))||request(game.messages.get(m.id))?.stage!=="choice"||!game.users.activeGM)return;
      await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:t.actor,token:t}),whisper:privateTo(r.owner),blind:false,
        content:"<p>"+esc(choices[decision])+"</p>",flags:{[ID]:{[CHOICE]:{request:m.id,decision}}}});
      markSent(m.id,r);
    }
  }catch(error){console.error(ID,TITLE,error);warn("Не удалось выполнить запрос; проверьте консоль.");}
  finally{
    dialogs.delete(m.id);
    const latest=game.messages.get(m.id);
    if(pending(request(latest))&&request(latest).stage!==r.stage)void offer(latest);
  }
}
async function setFrightened(a,n){
  const old=a.getCondition?.("frightened");
  if(n<=0||Number(old?.value??old?.system?.value?.value??0)>=n)return;
  if(typeof a.increaseCondition!=="function")throw Error("PF2e: не удалось наложить Испуган.");
  // Standard PF2e API: increases or creates, capped to n; never reduce an existing greater frightened.
  await a.increaseCondition("frightened",{value:n,max:n});
}
async function conditionUuid(slug){
  const pack=game.packs.get("pf2e.conditionitems"), index=await pack?.getIndex({fields:["system.slug"]});
  const entry=index?.find(i=>i.system?.slug===slug||i.name?.toLowerCase()===slug);
  if(!entry)throw Error("Не найдено состояние PF2e "+slug);
  return "Compendium.pf2e.conditionitems.Item."+entry._id;
}
function effectData(t,c,con,until,uuid,id){
  const rule=con.slowed?[{key:"GrantItem",uuid,inMemoryOnly:true}]:[];
  return {name:"Пирофобия — "+choices[con.choice],type:"effect",img:ICON,
    system:{description:{value:con.retreat?"<p>Первым действием следующего хода отдалитесь от источника огня. Перемещение выполняется игроком вручную.</p>":"<p>Замедлен 1 на ближайший следующий ход.</p>"},
      duration:c?{value:-1,unit:"unlimited",expiry:null,sustained:false}:{value:1,unit:"rounds",expiry:"turn-end",sustained:false},
      tokenIcon:{show:true},rules:rule,level:{value:Math.max(0,Number(t.actor.level)||0)},traits:{value:[]}},
    flags:{[ID]:{[EFFECT]:{token:t.uuid,combat:c?.id??null,until,request:id}}}};
}
async function acceptRoll(msg,userId){
  const id=get(msg,ROLL), m=game.messages.get(id), r=request(m);
  if(!trusted(m)||!pending(r)||r.stage!=="roll")return;
  const t=await getToken(r.token), u=game.users.get(userId), c=t&&combatFor(t);
  if(!t||!isOwner(t,u)||dead(t.actor))return;
  const d=rollOutcome(msg,r,id,t,userId);
  if(d===null)return;
  if(!liveCombat(r,t)||c&&c.round!==r.round){
    await updateRequest(m,r,{stage:"cancelled",summary:"Бой или раунд изменился. GM: при необходимости запросите новый спасбросок."});
    return;
  }
  if(gate(get(t,ROUND),c))return;
  if(c)await t.setFlag(ID,ROUND,{combat:c.id,round:c.round,immune:d===3});
  await updateRequest(m,r,{stage:d<2?"choice":"done",degree:d,roll:msg.id,
    summary:d===3?"Критический успех. "+(c?"Иммунитет до конца боя.":"Страх подавлен."):d===2?"Успех. Без последствий.":""});
}
async function acceptChoice(msg,userId){
  const reply=get(msg,CHOICE),m=game.messages.get(reply?.request),r=request(m);
  if(!trusted(m)||!pending(r)||r.stage!=="choice"||r.owner!==userId||authorId(msg)!==userId)return;
  const con=consequence(r.degree,reply.decision,r.retreat),t=await getToken(r.token);
  if(!con||!t||!isOwner(t,game.users.get(userId))||dead(t.actor)||!liveCombat(r,t))return;
  const c=combatFor(t),until=nextTurnRound(c,t);
  if(c&&until===null)return;
  const uuid=con.slowed?await conditionUuid("slowed"):null;
  // Claim the decision before applying updates. Never repeat a partially applied consequence.
  await updateRequest(m,r,{stage:"applying",summary:"Применяется "+choices[con.choice]+"."});
  try{
    if(con.frightened)await setFrightened(t.actor,con.frightened);
    if(con.retreat||con.slowed)await t.actor.createEmbeddedDocuments("Item",[effectData(t,c,con,until,uuid,m.id)]);
    const summary=choices[con.choice]+(con.frightened?". Испуган "+con.frightened:"")+
      (con.slowed?". Замедлен 1 на следующий ход":"")+(con.retreat?". Отступление первым действием следующего хода (вручную)":"")+".";
    await updateRequest(m,r,{stage:"done",summary});
  }catch(error){
    await updateRequest(m,r,{stage:"error",summary:"Ошибка применения реакции. GM: проверьте уже наложенные состояния; повторно не начисляются."});
    throw error;
  }
}
async function cleanup(){
  const actors=new Map(game.actors.map(a=>[a.uuid,a]));
  for(const s of game.scenes)for(const t of s.tokens)if(t.actor)actors.set(t.actor.uuid,t.actor);
  for(const a of actors.values()){
    const ids=[];
    for(const i of a.items??[]){
      const st=get(i,EFFECT);if(i.type!=="effect"||!st?.combat)continue;
      const c=game.combats.get(st.combat),t=await getToken(st.token);
      if(effectExpired(st,c,t)||dead(a))ids.push(i.id);
    }
    if(ids.length)await a.deleteEmbeddedDocuments("Item",ids);
  }
}
export async function installPhobiaMacro(){
  if(!available())return;
  if(!game.macros.some(m=>get(m,"role")==="phobiaMacro"))
    await Macro.create({name:"Рогалик — Пирофобия",type:"script",img:ICON,ownership:{default:0},
      command:'await game.modules.get("flesh-massacre")?.api?.phobia?.open();',flags:{[ID]:{role:"phobiaMacro"}}});
}
let started=false;
export function startPhobia(){
  if(started)return;started=true;
  Hooks.on("createChatMessage",(msg,_,userId)=>{
    if(request(msg))void offer(msg);
    if(get(msg,ROLL))void task(()=>acceptRoll(msg,userId));
    if(get(msg,CHOICE))void task(()=>acceptChoice(msg,userId));
  });
  Hooks.on("updateChatMessage",m=>{if(request(m))void offer(m);});
  const render=(m,html)=>{
    const node=html?.querySelector?html:html?.[0],r=request(m);
    if(!r||!node)return;
    const b=node.querySelector(".fm-phobia-open");
    if(b){b.hidden=!trusted(m)||r.owner!==game.user.id||!pending(r);b.onclick=()=>void offer(m);}
  };
  Hooks.on("renderChatMessageHTML",render);Hooks.on("renderChatMessage",render);
  for(const hook of ["updateCombat","deleteCombat","deleteCombatant","deleteToken","canvasReady"])Hooks.on(hook,()=>void task(cleanup));
  for(const m of game.messages)if(request(m))void offer(m);
  if(available()){void task(installPhobiaMacro);void task(cleanup);}
}
export const phobia=Object.freeze({open:openPhobia});
