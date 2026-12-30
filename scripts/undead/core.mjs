import {gmRecipients,privateRoll} from "./privacy.mjs";
import {activeVow,startVows} from "./vows.mjs";

export async function startCore() {
// Некроэнергия v14.3 — Module / Ready
const NE="necro-energy", LE="life-energy";
const GAIN=20, COST=20, RANGE=30, HARVEST_LOSS=20;
const NE_MIN=-100, NE_MAX=100, ALLOW_DEBT=false;
const SEAL_RANGE=30, SEAL_TIME=60, SEAL_GAIN=20;
const KISS_RANGE=5, KISS_GAIN=20, BLEED_MAX=4, KISS_PUSH=5;
const KISS="Кровавый поцелуй", BLEED="Обескровливание";
const SEAL_ICON="icons/skills/targeting/target-glowing-yellow.webp";
const BRAIN="Поглощение мозга", POWER="Похищенная власть", HARVEST="Жатва последнего вздоха";
const SEAL="Печать погребения", BACK="Обратная печать";

for(const [e,id] of globalThis.necroCoreHooks??[]) Hooks.off(e,id);
globalThis.necroCoreHooks=[];
const on=(e,f)=>globalThis.necroCoreHooks.push([e,Hooks.on(e,f)]);
const active=()=>game.users.activeGM?.id===game.user.id;
const dead=a=>!!a&&(!!a.isDead||a.hitPoints?.value<=0);
const flag=(d,k)=>d?.getFlag("world",k);
const spent=t=>flag(t,"lifeEnergy")===0||flag(t,"brainConsumed")===true;
const actorOf=d=>d?.documentName==="Actor"?d:d?.actor;
const tokenOf=d=>d?.documentName==="Token"?d:d?.token;
const ability=(a,...names)=>{
    const item=a?.items.find(i=>["action","feat"].includes(i.type)&&names.includes(i.name.trim()));
    if(item)return item;
    // Жатва может быть изучена внутри Некрономикона.
    if(names.includes(HARVEST))return a?.items.find(i=>{
        const b=i.getFlag("world","necroBookMenu");
        return i.type==="action"&&b?.version===1&&Array.isArray(b.entries)&&b.entries.some(e=>e.kind==="harvest");
    });
    return null;
};
const power=a=>ability(a,POWER,"Узурпация: "+POWER);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const degree=x=>({0:0,1:1,2:2,3:3,criticalfailure:0,failure:1,success:2,criticalsuccess:3})[String(x).replace(/[-_ ]/g,"").toLowerCase()];
const rollDegree=r=>degree(r?.degreeOfSuccess??r?.options?.degreeOfSuccess);
// PF2e SpecialResource остаётся 0..100; отрицательная часть — отдельный флаг.
const clampNE=n=>Math.max(NE_MIN,Math.min(NE_MAX,Math.round(n)));
function energy(a){
    const r=a?.getResource?.(NE);
    if(!r) return null;
    const debt=Math.min(0,Number(a.getFlag("world","necroEnergyDebt"))||0);
    return {value:clampNE(Number(r.value)+debt),min:NE_MIN,max:NE_MAX};
}
const canSpend=(a,cost)=>!!energy(a)&&energy(a).value-cost>=(ALLOW_DEBT?NE_MIN:0);
async function setEnergy(a,n){
    if(!game.user.isGM||!energy(a)||!Number.isFinite(n)) return;
    n=clampNE(n);
    const raw=Math.max(0,n), debt=Math.min(0,n);
    if(a.getResource(NE).value!==raw) await a.updateResource(NE,raw);
    if((a.getFlag("world","necroEnergyDebt")??0)!==debt)
        await a.setFlag("world","necroEnergyDebt",debt);
}
const dcOf=a=>a.classDC?.dc?.value??a.system.attributes?.classDC?.value;
async function doc(ref){
    if(ref?.documentName) return ref;
    if(ref?.document?.documentName) return ref.document;
    const uuid=typeof ref==="string"?ref:ref?.uuid;
    try{return uuid?await fromUuid(uuid):null;}catch{return null;}
}
const post=(a,text,whisper)=>ChatMessage.create({
    speaker:ChatMessage.getSpeaker({actor:a}),content:"<p>"+esc(text)+"</p>",whisper:whisper??gmRecipients()
});

// ===== ПОЛЕ НЕКРОЭНЕРГИИ: GM РЕДАКТИРУЕТ, ИГРОКИ ТОЛЬКО ЧИТАЮТ =====
function renderEnergy(app,html){
    const a=app.actor??app.document, r=energy(a);
    const root=html?.[0]??html;
    if(!r||!root?.querySelectorAll) return;
    const sel='[data-resource="necro-energy"],[data-resource="necroEnergy"]';
    const nodes=[...root.querySelectorAll(sel)];
    const existing=root.querySelector("[data-necro-editor]");
    if(existing){existing.value=String(r.value);return;}
    const source=nodes.find(el=>el.matches("input"))??nodes.find(el=>el.querySelector("input"))?.querySelector("input");
    const input=source?source.cloneNode(true):document.createElement("input");
    input.removeAttribute("name");input.removeAttribute("data-resource");
    input.removeAttribute("data-action");input.removeAttribute("disabled");
    input.dataset.necroEditor="true";
    input.type="number";input.min=String(NE_MIN);input.max=String(NE_MAX);input.step="1";
    input.value=String(r.value);input.readOnly=!game.user.isGM;
    input.title=game.user.isGM?"Введите абсолютное значение от -100 до 100":"Некроэнергия изменяется способностями";
    input.style.cursor=game.user.isGM?"text":"not-allowed";
    input.setAttribute("aria-label","Некроэнергия");
    const saveValue=n=>{
        if(!game.user.isGM||!Number.isFinite(n)){input.value=String(energy(a).value);return;}
        enqueue(async()=>{await setEnergy(a,n);input.value=String(energy(a).value);},
            err=>{console.error("Некроэнергия:",err);input.value=String(energy(a).value);});
    };
    input.addEventListener("change",ev=>{
        ev.stopImmediatePropagation();
        saveValue(input.value.trim()===""?NaN:Number(input.value));
    },true);
    input.addEventListener("keydown",ev=>{
        if(ev.key==="Enter"){ev.preventDefault();ev.stopPropagation();input.blur();}
    });
    if(source) source.replaceWith(input);
    else{
        const row=document.createElement("label");
        row.textContent="Некроэнергия: ";
        row.style.cssText="display:flex;align-items:center;gap:6px";
        input.style.width="65px";row.append(input,document.createTextNode(" / "+NE_MAX));
        const container=nodes.find(el=>!el.matches("input"));
        if(container) container.replaceChildren(row);else root.prepend(row);
    }
    for(const el of root.querySelectorAll('[data-action="adjust-resource"]')){
        if(!el.closest(sel)) continue;
        for(const event of ["click","contextmenu"]) el.addEventListener(event,ev=>{
            ev.preventDefault();ev.stopImmediatePropagation();
            if(game.user.isGM) saveValue(energy(a).value+(event==="click"?1:-1));
        },true);
    }
}
on("renderActorSheet",renderEnergy);
on("renderActorSheetV2",renderEnergy);

// ===== АВТОПРЕДЛОЖЕНИЕ ПОХИЩЕННОЙ ВЛАСТИ =====
const pending=new Set();
on("createChatMessage",async(msg,_,userId)=>{
    try{
        const f=msg.flags?.pf2e??{}, c=f.context;
        if(!c||msg.isContentVisible===false) return;
        const d=degree(c.outcome)??rollDegree(msg.rolls?.[0]);
        const spell=[await doc(f.origin?.uuid),await doc(c.origin?.item),await doc(msg.item)].find(i=>i?.type==="spell");
        const magical=spell||f.origin?.type==="spell";
        const attack=c.type==="spell-attack-roll"||(c.type==="attack-roll"&&magical);
        const save=c.type==="saving-throw"&&magical;
        if(!(attack&&[2,3].includes(d))&&!(save&&[0,1].includes(d))) return;
        const a=attack?actorOf(msg.actor)??spell?.actor:spell?.actor??actorOf(await doc(f.origin?.actor))
            ??actorOf(await doc(c.origin?.actor))??actorOf(await doc(c.origin?.token));
        if(a?.type!=="character"||!power(a)||!canSpend(a,COST)||a.items.some(i=>i.getFlag("world","necroGhost"))||pending.has(a.uuid)) return;
        const owns=u=>u?.active&&a.testUserPermission(u,"OWNER"), roller=game.users.get(userId);
        const owner=attack&&!roller?.isGM&&owns(roller)?roller:game.users.find(u=>!u.isGM&&owns(u)&&u.character?.id===a.id)
            ??game.users.find(u=>!u.isGM&&owns(u))??game.users.activeGM;
        if(owner?.id!==game.user.id||!game.users.activeGM) return;
        let t=attack?tokenOf(await doc(c.target?.token))??tokenOf(await doc(msg.target?.token))??tokenOf(await doc(msg.target))
            :tokenOf(await doc(msg.token))??game.scenes.get(msg.speaker?.scene)?.tokens.get(msg.speaker?.token);
        if(!t&&attack&&userId===game.user.id&&game.user.targets.size===1) t=[...game.user.targets][0].document;
        if(!t&&save&&msg.actor){
            const tokens=canvas.tokens.placeables.filter(x=>x.actor?.uuid===msg.actor.uuid);
            if(tokens.length===1) t=tokens[0].document;
        }
        if(!t?.actor||a.uuid===t.actor.uuid||dead(t.actor)||(t.hidden&&!game.user.isGM)||pending.has(a.uuid)) return;
        pending.add(a.uuid);
        try{
            const choice=await foundry.applications.api.DialogV2.wait({
                window:{title:"Узурпация: "+POWER},
                content:`<p><b>Цель:</b> ${esc(t.name)}</p><p>Потратить ${COST} некроэнергии и нанести 1d8 урона пустотой?</p>
                    <p>Запас: ${energy(a).value} / ${energy(a).max}</p>`,
                buttons:[{action:"apply",label:"Применить"},{action:"cancel",label:"Отмена",default:true}],rejectClose:false
            });
            const gm=game.users.activeGM;
            if(choice==="apply"&&gm&&canSpend(a,COST)) await ChatMessage.create({
                speaker:ChatMessage.getSpeaker({actor:a}),content:"<p>Активация Похищенной власти.</p>",whisper:[gm.id],
                flags:{world:{necroPowerRequest:{caster:a.uuid,target:t.uuid,mode:"flesh"}}}
            });
        }finally{pending.delete(a.uuid);}
    }catch(e){console.error("Похищенная власть:",e);}
});

// ===== ВАМПИР: КРОВНЫЕ УЗЫ =====
const BOND="Кровные узы", BOND_COST=15, BOND_RANGE=30, BOND_BONUS=2;
const bondLabels=["Критический провал","Провал","Успех","Критический успех"];
const bondOutcomes=["criticalFailure","failure","success","criticalSuccess"];
const bondSeen=new Set(), bondQueues=new Map();

function bondDegree(total,dc,nat){
    const base=total>=dc+10?3:total>=dc?2:total<=dc-10?0:1;
    return Math.max(0,Math.min(3,base+(nat===20?1:nat===1?-1:0)));
}
function bondOriginal(msg){
    const f=msg?.flags?.pf2e??{}, c=f.context??{}, r=msg?.rolls?.[0];
    if(!r||c.type!=="saving-throw"||msg.blind||msg.whisper?.length||
        flag(msg,"necroBondApplied")||msg.isContentVisible===false) return null;
    if(Array.from(c.options??[]).includes("necro:internal-save")) return null;
    const dc=Number(c.dc?.value??c.dc),total=Number(r.total);
    const before=degree(c.outcome)??rollDegree(r);
    if(!Number.isFinite(dc)||dc<=0||!Number.isFinite(total)||![0,1].includes(before)) return null;
    const dice=r.dice.filter(d=>d.faces===20)
        .flatMap(d=>d.results.filter(x=>x.active!==false&&!x.discarded).map(x=>x.result));
    if(dice.length!==1||!Number.isInteger(dice[0])) return null;
    const nat=dice[0], base=bondDegree(total,dc,nat);
    // Не угадываем действие специальных правил, изменяющих степень успеха.
    if(before!==base||[c.dosAdjustments,c.degreeOfSuccessAdjustments].some(x=>
        x&&typeof x==="object"&&Object.keys(x).length)) return null;

    const sources=[
        ["flags.pf2e.modifiers",f.modifiers],
        ["flags.pf2e.context.modifiers",c.modifiers],
        ["roll",r.options?.modifiers]
    ];
    const entry=sources.find(([,m])=>Array.isArray(m));
    if(!entry) return null;
    const [path,mods]=entry;
    const old=Math.max(0,...mods.filter(m=>m.type==="status"&&m.enabled!==false&&!m.ignored)
        .map(m=>Number(m.modifier??m.value)).filter(Number.isFinite));
    const delta=Math.max(0,BOND_BONUS-old);
    const after=bondDegree(total+delta,dc,nat);
    if(!delta||after<=before) return null;
    return {r,c,dc,total,nat,before,after,delta,mods,path,
        stamp:[total,dc,nat,before,delta,after].join(":")};
}
const bondId=x=>typeof x==="string"?x:x?.id;
function bondHas(c,s){
    return c?.combatants?.some(b=>{
        if(b.token?.uuid) return b.token.uuid===s.uuid;
        const id=bondId(b.tokenId)??b._source?.tokenId;
        const scene=bondId(b.sceneId)??b._source?.sceneId??bondId(c.scene);
        return id===s.id&&(!scene||scene===s.parent?.id);
    });
}
const bondRound=c=>c.id+":"+c.round;
function bondCombat(s){
    return [game.combat,...game.combats].find(c=>c?.started&&bondHas(c,s));
}
async function bondTarget(msg){
    const t=tokenOf(await doc(msg.token))
        ??game.scenes.get(msg.speaker?.scene)?.tokens.get(msg.speaker?.token);
    if(t?.actor) return t;
    const a=actorOf(msg.actor);
    if(!a) return null;
    const ts=canvas.tokens.placeables.filter(t=>t.actor?.uuid===a.uuid);
    return ts.length===1?ts[0].document:null;
}
function bondEligible(s,t){
    const a=s?.actor,v=t?.actor;
    if(!a||!v||a.type!=="character"||a.uuid===v.uuid||
        dead(a)||dead(v)||a.canAct===false||
        ["unconscious","paralyzed","stunned"].some(k=>a.hasCondition?.(k))||
        !ability(a,BOND)||!canSpend(a,BOND_COST)||
        a.items.some(i=>flag(i,"necroGhost"))||
        !a.isAllyOf?.(v)||!s.object||!t.object||
        s.parent?.id!==t.parent?.id) return null;
    const c=bondCombat(s);
    if(!c||flag(a,"necroBondRound")===bondRound(c)) return null;
    const d=s.object.distanceTo?.(t.object)
        ??canvas.grid.measurePath([s.object.center,t.object.center]).distance;
    return Number.isFinite(d)&&d<=BOND_RANGE?c:null;
}
function bondOwner(a){
    const owns=u=>u?.active&&a.testUserPermission(u,"OWNER");
    return game.users.find(u=>!u.isGM&&owns(u)&&u.character?.id===a.id)
        ??game.users.find(u=>!u.isGM&&owns(u))??game.users.activeGM;
}
async function offerBond(msg){
    if(!game.users.activeGM||!bondOriginal(msg)) return;
    const t=await bondTarget(msg);
    if(!t?.actor||t.hidden&&!game.user.isGM||t.parent.id!==canvas.scene?.id) return;

    for(const s of t.parent.tokens){
        const a=s.actor;
        if(!a||s.hidden&&!game.user.isGM||bondOwner(a)?.id!==game.user.id) continue;
        const c=bondEligible(s,t), data=bondOriginal(msg);
        if(!c||!data) continue;
        const key=a.uuid+":"+msg.id+":"+data.stamp;
        if(bondSeen.has(key)) continue;
        bondSeen.add(key);
        if(bondSeen.size>1000) bondSeen.delete(bondSeen.values().next().value);
        const round=c.round, turn=c.turn, id=c.id;
        const queue=bondQueues.get(a.uuid)??Promise.resolve();
        const next=queue.then(async()=>{
            const m=game.messages.get(msg.id), x=bondOriginal(m), now=bondEligible(s,t);
            if(!x||!now||now.id!==id||now.round!==round||now.turn!==turn||
                x.stamp!==data.stamp) return;
            const choice=await foundry.applications.api.DialogV2.wait({
                window:{title:BOND},
                content:`<p><b>${esc(t.name)}</b> нуждается в вашей помощи.</p>
                    <p>${x.total} → <b>${x.total+x.delta}</b> (бонус +${x.delta})</p>
                    <p>${bondLabels[x.before]} → <b>${bondLabels[x.after]}</b></p>
                    <p>Потратить ${BOND_COST} некроэнергии и реакцию?</p>
                    <p>Запас: ${energy(a).value} / ${energy(a).max}</p>`,
                buttons:[{action:"use",label:"Помочь"},{action:"skip",label:"Отмена",default:true}],
                rejectClose:false
            });
            const gm=game.users.activeGM;
            if(choice!=="use"||!gm) return;
            await ChatMessage.create({
                speaker:ChatMessage.getSpeaker({actor:a,token:s}),
                content:"<p>Активация Кровных уз.</p>",whisper:[gm.id],
                flags:{world:{necroBondRequest:{caster:s.uuid,message:msg.id,
                    combat:id,round,turn,stamp:x.stamp}}}
            });
        }).catch(e=>console.error(BOND,e));
        bondQueues.set(a.uuid,next);
    }
}
on("createChatMessage",msg=>{offerBond(msg).catch(console.error);});
on("updateChatMessage",(msg,change)=>{
    if(change.rolls||change.flags?.pf2e?.context?.outcome)
        offerBond(msg).catch(console.error);
});

function bondModifiers(mods){
    const result=foundry.utils.deepClone(mods);
    for(const m of result) if(m.type==="status"&&Number(m.modifier??m.value)>0){
        m.enabled=false;m.ignored=true;
    }
    result.push({slug:"necro-blood-bond",label:BOND,modifier:BOND_BONUS,
        type:"status",enabled:true,ignored:false,custom:true,predicate:[]});
    return result;
}
async function bondCorrectedRoll(x){
    const data=x.r.toJSON(), terms=foundry.dice.terms;
    if(!Array.isArray(data.terms)||!terms?.OperatorTerm||!terms?.NumericTerm)
        throw Error("Нет доступа к исходным термам броска.");
    const plus=new terms.OperatorTerm({operator:"+"});
    const number=new terms.NumericTerm({number:x.delta,options:{flavor:BOND}});
    if(!plus.toJSON().evaluated) await plus.evaluate();
    if(!number.toJSON().evaluated) await number.evaluate();
    data.terms.push(plus.toJSON(),number.toJSON());
    data.formula=x.r.formula+" + "+x.delta;
    data.total=x.total+x.delta;
    data.options={...data.options,degreeOfSuccess:x.after};
    if(Number.isFinite(data.options.totalModifier)) data.options.totalModifier+=x.delta;
    if(x.path==="roll") data.options.modifiers=bondModifiers(x.mods);
    const corrected=Roll.fromData(data);
    if(corrected.total!==data.total||rollDegree(corrected)!==x.after||
        corrected.dice.filter(d=>d.faces===20).flatMap(d=>d.results.filter(r=>r.active!==false&&!r.discarded)).map(r=>r.result).join()!==String(x.nat))
        throw Error("Не удалось сохранить исходный d20 и новый результат.");
    return corrected;
}
on("createChatMessage",(msg,_,userId)=>{
    if(!active()) return;
    const req=flag(msg,"necroBondRequest");
    if(!req) return;
    const tell=text=>ChatMessage.create({content:esc(text),whisper:[...new Set([userId,game.user.id])]});
    enqueue(async()=>{
        const p=game.users.get(userId), s=tokenOf(await doc(req.caster)),a=s?.actor;
        const m=typeof req.message==="string"?game.messages.get(req.message):null;
        const x=bondOriginal(m),t=m?await bondTarget(m):null,c=bondEligible(s,t);
        if(!p||!a?.testUserPermission(p,"OWNER")||!c||!x||
            c.id!==req.combat||c.round!==req.round||c.turn!==req.turn||x.stamp!==req.stamp)
            return tell(BOND+": реакция больше недоступна или проверка изменилась.");
        const corrected=await bondCorrectedRoll(x);
        const oldRolls=m.toObject().rolls;
        const saved=corrected.toJSON();
        const rolls=[...oldRolls];
        rolls[0]=typeof oldRolls[0]==="string"?JSON.stringify(saved):saved;
        const summary=BOND+": "+a.name+" → "+t.name+". "+x.total+" → "+(x.total+x.delta)
            +". "+bondLabels[x.before]+" → "+bondLabels[x.after]+".";
        const change={rolls,flavor:(m.flavor??"")+"<hr><p><b>"+esc(summary)+"</b></p>",
            "flags.pf2e.context.outcome":bondOutcomes[x.after],
            "flags.world.necroBondApplied":{source:s.uuid,before:x.before,after:x.after,
                original:x.total,bonus:x.delta,df:x.dc}};
        if("unadjustedOutcome" in x.c) change["flags.pf2e.context.unadjustedOutcome"]=bondOutcomes[x.after];
        if(x.path!=="roll") change[x.path]=bondModifiers(x.mods);
        const before=energy(a).value, previous=flag(a,"necroBondRound");
        try{
            await a.setFlag("world","necroBondRound",bondRound(c));
            await setEnergy(a,before-BOND_COST);
            if(energy(a)?.value!==before-BOND_COST) throw Error("Ресурс не изменён.");
            await m.update(change);
        }catch(e){
            if(!flag(game.messages.get(m.id),"necroBondApplied")){
                await setEnergy(a,before);
                if(previous==null) await a.unsetFlag("world","necroBondRound");
                else await a.setFlag("world","necroBondRound",previous);
            }
            throw e;
        }
        await post(a,summary+" Некроэнергия: −"+BOND_COST+" ("+energy(a).value+").");
    },async e=>{
        console.error(BOND,e);
        await tell(BOND+": ошибка. GM: проверьте консоль, результат и ресурс.");
    });
});

if(!game.user.isGM) return;
// ===== GM: ОЧЕРЕДЬ, УРОН, СПАСБРОСКИ =====
globalThis.necroCoreQueue??=Promise.resolve();
const enqueue=(f,fail=console.error)=>globalThis.necroCoreQueue=globalThis.necroCoreQueue.then(f).catch(fail);
const gmOn=(e,f)=>on(e,(...args)=>{if(active()) enqueue(()=>f(...args));});
const DR=()=>CONFIG.Dice.rolls.find(c=>c.name==="DamageRoll");
const damageRoll=async(formula)=>await new (DR())(formula).evaluate();
const damage=(t,roll,magical=true)=>t.actor.applyDamage({damage:roll,token:t,skipIWR:false,rollOptions:new Set(magical?["item:trait:magical"]:["item:trait:unarmed","item:trait:attack"])});
const show=(r,a,flavor)=>privateRoll(r,{speaker:ChatMessage.getSpeaker({actor:a}),flavor,flags:{pf2e:{suppressDamageButtons:true}}});
const statistic=(a,k)=>a.getStatistic?.(k)??a.saves?.[k];
async function save(t,a,k,dc,item){
    const stat=statistic(t.actor,k);
    if(!stat) return null;
    const p={dc:{value:dc},origin:a??undefined,item:item??undefined,token:t,skipDialog:true,rollMode:"gmroll",extraRollOptions:["damaging-effect","necro:internal-save"]};
    return rollDegree(typeof stat.roll==="function"?await stat.roll(p):await stat.check.roll(p));
}
const validDegree=d=>[0,1,2,3].includes(d);
const labels=["Критический провал","Провал","Успех","Критический успех"];
const enemy=(a,v)=>v.type==="npc"&&v.modeOfBeing==="living"&&!dead(v)&&!a.isAllyOf?.(v);
function rangeError(s,t,n){
    if(s?.parent?.id!==t.parent?.id||!s?.object||!t.object) return "GM должен открыть ту же сцену, что и игрок.";
    const d=s.object.distanceTo?.(t.object)??canvas.grid.measurePath([s.object.center,t.object.center]).distance;
    return !Number.isFinite(d)||d>n?"Цель дальше "+n+" футов.":null;
}

// ===== ЖИЗНЕННАЯ ЭНЕРГИЯ =====
async function life(t){
    const a=t?.actor;
    if(a?.type!=="npc"||t.actorLink) return;
    if(!a.getResource(LE)) await a.createEmbeddedDocuments("Item",[{name:"Жизненная энергия",type:"action",
        system:{actionType:{value:"passive"},actions:{value:null},rules:[{key:"SpecialResource",label:"Жизненная энергия",slug:LE,max:1,value:spent(t)?0:1,renew:false}]}}]);
    if(spent(t)&&a.getResource(LE)?.value>0) await a.updateResource(LE,0);
}
async function drain(t,a,brain=false,reward=GAIN,consumeFull=false){
    if(activeVow(a)) return 0; // Do not consume the shared life energy while an oath is active.
    const e=energy(a), gain=e?Math.max(0,Math.min(reward,e.max-e.value)):0;
    if(spent(t)||!e||(!gain&&!consumeFull)) return 0;
    await life(t);
    if(!t.actorLink&&(t.actor.getResource(LE)?.value??0)<=0) return 0;
    await t.update({"flags.world.lifeEnergy":0,...(brain?{"flags.world.brainConsumed":true}:{})});
    if(!t.actorLink) await t.actor.updateResource(LE,0);
    if(gain) await setEnergy(a,e.value+gain);
    return gain;
}

// ===== ВАМПИР: КРОВАВЫЙ ПОЦЕЛУЙ =====
const blood=v=>v.type==="npc"&&v.modeOfBeing==="living"&&!dead(v)
    &&!["construct","elemental","ooze","plant","fungus"].some(k=>v.traits?.has(k));
const helpless=v=>["grabbed","restrained","immobilized","unconscious"].some(k=>v.hasCondition?.(k));
const kissPenalty=a=>a?.items.find(i=>i.type==="effect"&&flag(i,"necroKissPenalty"));
const bleedEffect=a=>a?.items.find(i=>i.type==="effect"&&flag(i,"necroExsanguination")===true);
const bleedCount=a=>Number(bleedEffect(a)?.system?.badge?.value??0)||0;
async function addBleed(v,item,n){
    const old=bleedEffect(v), name=BLEED+" "+n+"/"+BLEED_MAX;
    if(old) return old.update({name,"system.badge.value":n});
    await v.createEmbeddedDocuments("Item",[{
        type:"effect",name,img:item.img||"icons/svg/blood.svg",
        system:{description:{value:"<p>При "+BLEED_MAX+" зарядах цель погибает; вампир, наложивший последний заряд, получает некроэнергию.</p>"},
            duration:{value:-1,unit:"unlimited",expiry:null,sustained:false},
            tokenIcon:{show:true},badge:{type:"counter",value:n},rules:[],level:{value:1},traits:{value:[]}},
        flags:{world:{necroExsanguination:true}}
    }]);
}
async function clearBleed(v){
    const i=bleedEffect(v);
    if(i) await i.delete();
}
// Снимаем Grabbed/Restrained, включая выдающие их эффекты.
async function releaseGrapple(v){
    const slugs=["grabbed","restrained"];
    for(const c of [...v.items].filter(i=>i.type==="condition"&&slugs.includes(i.slug??i.system?.slug))){
        if(!v.items.find(i=>i.id===c.id)) continue;
        const id=c.flags?.pf2e?.grantedBy?.id??c.system?.references?.parent?.id;
        const parent=v.items.find(i=>i.id===id&&i.type==="effect");
        if(parent) await parent.delete();
        if(v.items.find(i=>i.id===c.id)) await v.decreaseCondition(c,{forceRemove:true});
    }
    for(const slug of slugs) if(v.hasCondition?.(slug)) await v.decreaseCondition(slug,{forceRemove:true});
    return !slugs.some(k=>v.hasCondition?.(k));
}

// Проверка пересечения прямого пути прямоугольника токена с другим токеном.
function sweptOverlap(x,y,dx,dy,w,h,o){
    const b=o.getSize(), epsilon=0.01;
    let lo=0, hi=1;
    for(const [p,d,min,max] of [
        [x,dx,o.x-w+epsilon,o.x+b.width-epsilon],
        [y,dy,o.y-h+epsilon,o.y+b.height-epsilon]
    ]){
        if(!d){if(p<=min||p>=max) return false;continue;}
        const a=(min-p)/d, z=(max-p)/d;
        lo=Math.max(lo,Math.min(a,z)); hi=Math.min(hi,Math.max(a,z));
        if(lo>=hi) return false;
    }
    return hi>0&&lo<1;
}

async function pushAway(s,t){
    const grid=canvas.grid, scale=Number(canvas.scene?.grid?.distance);
    const origin=s.getCenterPoint(), target=t.getCenterPoint();
    const vx=origin.x-target.x, vy=origin.y-target.y, len=Math.hypot(vx,vy);
    if(!len||!scale||!grid?.size) return null;
    const type=canvas.scene.grid.type, step=grid.size*KISS_PUSH/scale;
    let dx,dy;
    if(type===0){
        dx=step*vx/len;dy=step*vy/len;
    }else if(type===1){
        const angle=Math.round(Math.atan2(vy,vx)/(Math.PI/4))*Math.PI/4;
        dx=step*Math.round(Math.cos(angle));dy=step*Math.round(Math.sin(angle));
    }else{
        const center=grid.getCenterPoint(origin);
        const adjacent=grid.getAdjacentOffsets(origin).map(o=>grid.getCenterPoint(o))
            .map(p=>({x:p.x-center.x,y:p.y-center.y}));
        const score=p=>(p.x*vx+p.y*vy)/Math.hypot(p.x,p.y);
        adjacent.sort((a,b)=>score(b)-score(a));
        if(!adjacent.length) return null;
        dx=adjacent[0].x*KISS_PUSH/scale;dy=adjacent[0].y*KISS_PUSH/scale;
    }
    const x=Math.round(s.x+dx),y=Math.round(s.y+dy),size=s.getSize();
    dx=x-s.x;dy=y-s.y;
    if(!dx&&!dy) return null;
    const r=canvas.dimensions?.sceneRect;
    if(r&&(x<r.x||y<r.y||x+size.width>r.x+r.width||y+size.height>r.y+r.height)) return false;
    const dest={x:origin.x+dx,y:origin.y+dy,elevation:s.elevation};
    if(s.object.checkCollision(dest,{origin:{...origin,elevation:s.elevation},type:"move",mode:"any"})) return false;
    for(const o of s.parent.tokens){
        if(o.id===s.id||!o.actor||dead(o.actor)||o.elevation!==s.elevation||
            (o.level&&s.level&&o.level!==s.level)) continue;
        if(sweptOverlap(s.x,s.y,dx,dy,size.width,size.height,o)) return false;
    }
    const actions=CONFIG.Token?.movement?.actions;
    const action=actions?.forced?"forced":actions?.displace?"displace":null;
    return await s.move({x,y,...(action?{action}:{})},{
        constrainOptions:{ignoreCost:true},showRuler:false,autoRotate:false
    });
}

async function kissAttack(a,s,t,item,key,rank,map){
    const Stat=a.classDC?.constructor, Modifier=game.pf2e?.Modifier;
    if(!Stat||Stat===Object||!Modifier) throw Error("PF2e Statistic unavailable");
    const domains=["all","attack","attack-roll","strike-attack-roll","unarmed-attack-roll","melee-attack-roll",key+"-based"];
    const stat=new Stat(a,{slug:"necro-kiss",label:KISS,attribute:key,rank,domains,check:{
        type:"attack-roll",modifiers:map?[new Modifier({slug:"multiple-attack-penalty",label:"MAP",modifier:-5*map,type:"untyped"})]:[]
    }});
    const p={dc:{value:t.actor.armorClass?.value??t.actor.system.attributes.ac.value,slug:"ac"},
        target:t.actor,token:s,item,skipDialog:true,extraRollOptions:["melee","item:trait:unarmed","item:trait:attack"]};
    return rollDegree(typeof stat.roll==="function"?await stat.roll(p):await stat.check.roll(p));
}

// ===== МУМИЯ: ЭФФЕКТ, СМЕРТЬ, ПЕРИОДИЧЕСКИЙ УРОН =====
const sealState=i=>flag(i,"necroSeal");
const sealEffect=a=>a?.items.find(i=>i.type==="effect"&&sealState(i));
const expired=st=>game.time.worldTime>=st.expires;
const sealDesc=p=>p?"<p>В конце хода: 1d6 духовного урона и особый спасбросок Воли.</p>":"<p>При смерти жизненная энергия переходит к мумии.</p>";
async function addSeal(t,a,dc,kind,periodic){
    const old=sealEffect(t.actor);
    if(old){if(expired(sealState(old))) await old.delete();else return false;}
    await t.actor.createEmbeddedDocuments("Item",[{
        type:"effect",name:kind==="backlash"?BACK:SEAL+(periodic?" — 1d6":""),
        img:ability(a,SEAL)?.img||SEAL_ICON,
        system:{description:{value:sealDesc(periodic)},duration:{value:-1,unit:"unlimited",expiry:null,sustained:false},
            tokenIcon:{show:true},rules:[],level:{value:1},traits:{value:[]}},
        flags:{world:{necroSeal:{source:a.uuid,target:t.uuid,dc,kind,periodic,expires:game.time.worldTime+SEAL_TIME,lastTurn:""}}}
    }]);
    return true;
}
async function settleSeal(t){
    if(!dead(t?.actor)) return;
    await settleGhost(t);
    await clearBleed(t.actor);
    const i=sealEffect(t.actor), st=sealState(i);
    if(!st||st.target!==t.uuid) return;
    if(st.kind==="seal"&&!expired(st)){
        const a=actorOf(await doc(st.source)), gain=energy(a)&&!dead(a)?await drain(t,a,false,SEAL_GAIN):0;
        await i.delete();
        await post(a??t.actor,SEAL+": "+t.name+(gain?" — поглощено "+gain+" некроэнергии.":" — некроэнергия не получена."));
    }else await i.delete();
}
async function sealDamage(t,a,label){
    const r=await damageRoll("{1d6[spirit]}");
    await damage(t,r);await show(r,a??t.actor,label+" — 1d6 духовного урона");
}
async function tick(t,key){
    const a=t?.actor, i=sealEffect(a), st=sealState(i);
    if(!st||st.target!==t.uuid) return;
    if(dead(a)) return settleSeal(t);
    if(expired(st)) return i.delete();
    if(!st.periodic||st.lastTurn===key) return;
    await i.setFlag("world","necroSeal",{...st,lastTurn:key});
    const src=actorOf(await doc(st.source)), label=st.kind==="backlash"?BACK:SEAL;
    await sealDamage(t,src,label);
    if(dead(a)) return settleSeal(t);
    const d=await save(t,src,"will",st.dc,ability(src,SEAL));
    if(!validDegree(d)) return post(a,label+": не удалось прочитать спасбросок Воли.");
    if(d===3){
        if(st.kind==="seal") await a.setFlag("world","necroSealImmune",true);
        await i.delete();
        await post(a,label+": критический успех — проклятие снято."+(st.kind==="seal"?" Получен постоянный иммунитет к Печати.":""));
    }else if(d===2){
        if(st.kind==="backlash") await i.delete();
        else await i.update({name:SEAL,"flags.world.necroSeal.periodic":false,"system.description.value":sealDesc(false)});
        await post(a,label+": успех — периодический урон снят.");
    }else if(d===0){
        await sealDamage(t,src,label+" — критический провал");
        if(dead(a)) await settleSeal(t);
    }
}
async function sweep(){
    for(const scene of game.scenes??[]) for(const t of scene.tokens){
        const k=kissPenalty(t.actor), ks=flag(k,"necroKissPenalty");
        if(ks?.token===t.uuid&&game.time.worldTime>=ks.expires&&!game.combat?.started) await k.delete();
        await sweepGhost(t);
        if(dead(t.actor)){await settleSeal(t);continue;}
        const i=sealEffect(t.actor), st=sealState(i);
        if(st?.target===t.uuid&&expired(st)) await i.delete();
    }
}
function changed(a){
    if(active()&&dead(a)&&(sealEffect(a)||bleedEffect(a)||hostEffect(a)||ghostEffect(a))) enqueue(async()=>{
        if(!dead(a)) return;
        const st=hostState(a)??sealState(sealEffect(a));
        const inside=ghostState(a);
        if(inside) await endPossession(inside);
        if(st) await settleSeal(tokenOf(await doc(st.target)));
        await clearBleed(a);
    });
}
on("updateActor",changed);
on("updateToken",t=>changed(t.actor));
on("updateActorDelta",d=>changed(d.parent?.actor));
gmOn("createToken",life);
gmOn("updateWorldTime",sweep);
const prepare=async c=>{for(const t of c.scene?.tokens??[]) await life(t);await sweep();};
gmOn("canvasReady",prepare);
if(active()) enqueue(()=>prepare(canvas));
on("combatTurnChange",(c,p,n)=>{
    if(!active()||p.round<1||p.turn==null||n.turn==null||n.round<p.round||(n.round===p.round&&n.turn<=p.turn)) return;
    const t=c.combatants.get(p.combatantId)?.token??c.scene?.tokens.get(p.tokenId);
    if(t) enqueue(async()=>{const key=c.id+":"+p.round+":"+p.combatantId;await tick(t,key);await tickGhost(t,key);});
    const next=c.combatants.get(n.combatantId)?.token??c.scene?.tokens.get(n.tokenId)??c.combatant?.token;
    if(next) enqueue(async()=>{const i=kissPenalty(next.actor);if(flag(i,"necroKissPenalty")?.token===next.uuid) await i.delete();});
});

// ===== ПРИЗРАК: ОДЕРЖИМОСТЬ =====
const GHOST="Одержимость", GHOST_RANGE=30, GHOST_GAIN=20;
const ghostEffect=a=>a?.items.find(i=>i.type==="effect"&&flag(i,"necroGhost"));
const hostEffect=a=>a?.items.find(i=>i.type==="effect"&&flag(i,"necroHost"));
const ghostState=a=>flag(ghostEffect(a),"necroGhost");
const hostState=a=>flag(hostEffect(a),"necroHost");
const ghostID=x=>typeof x==="string"?x:x?.id;
const currentCombatant=c=>c?.combatant
    ??c?.turns?.[c.turn]
    ??c?.combatants?.get(c?.current?.combatantId);
const sameCombatToken=(b,t)=>{
    if(!b||!t) return false;
    if(b.token?.uuid) return b.token.uuid===t.uuid;
    const tokenId=ghostID(b.tokenId)??b._source?.tokenId;
    const sceneId=ghostID(b.sceneId)??b._source?.sceneId
        ??ghostID(b.parent?.scene);
    return tokenId===t.id&&(!sceneId||sceneId===t.parent?.id);
};
const combatHas=(c,t)=>!!c?.combatants?.some(b=>sameCombatToken(b,t));
const combatFor=t=>{
    if(!t) return null;
    const cs=[game.combat,...game.combats].filter(c=>c?.started&&combatHas(c,t));
    return cs.find(c=>c===game.combat)
        ??cs.find(c=>sameCombatToken(currentCombatant(c),t))
        ??cs[0]??null;
};
const combatKey=c=>c.id+":"+c.round+":"+c.turn;

const directions={n:[0,-1],ne:[1,-1],e:[1,0],se:[1,1],s:[0,1],sw:[-1,1],w:[-1,0],nw:[-1,-1]};
const strikes=a=>(a?.system?.actions??[]).filter(s=>s.type==="strike"&&s.variants?.[0]?.roll);
const specials=a=>a.items.filter(i=>i.type==="action"&&i.system.actionType?.value==="action"&&i.system.actions?.value===1);
const speedOf=a=>Number(a.system.attributes?.speed?.total??a.system.attributes?.speed?.value??0);
const ghostIcon=a=>ability(a,GHOST)?.img||"icons/svg/ghost.svg";
function possessionItem(a,name,key,st,rules=[]){
    return {type:"effect",name,img:ghostIcon(a),system:{description:{value:"<p>"+(key==="necroGhost"?"Призрак находится внутри носителя. Только одно действие носителя или выход за весь ход.":"Носитель одержим призраком.")+"</p>"},
        duration:{value:-1,unit:"unlimited",expiry:null,sustained:false},tokenIcon:{show:true},rules,level:{value:1},traits:{value:[]}},flags:{world:{[key]:st}}};
}
async function followGhost(s,t){
    if(!s||!t||s.parent.id!==t.parent.id) return;
    const a=s.getSize(),b=t.getCenterPoint();
    await s.update({x:Math.round(b.x-a.width/2),y:Math.round(b.y-a.height/2),elevation:t.elevation});
}
function freeGhostPoint(s,t){
    if(!s.object||!t.object||!canvas.grid?.size||canvas.scene.grid.type>1) return null;
    const a=s.getSize(),b=t.getSize(),c=t.getCenterPoint(),size=canvas.grid.size;
    const r=canvas.dimensions?.sceneRect;
    for(const [dx,dy] of Object.values(directions)){
        const x=Math.round(c.x-a.width/2+dx*Math.ceil((a.width+b.width)/2/size)*size);
        const y=Math.round(c.y-a.height/2+dy*Math.ceil((a.height+b.height)/2/size)*size);
        if(r&&(x<r.x||y<r.y||x+a.width>r.x+r.width||y+a.height>r.y+r.height)) continue;
        const dest={x:x+a.width/2,y:y+a.height/2,elevation:t.elevation};
        if(s.object.checkCollision(dest,{origin:{...s.getCenterPoint(),elevation:t.elevation},type:"move",mode:"any"})) continue;
        if(t.parent.tokens.some(o=>o.id!==s.id&&o.actor&&!dead(o.actor)&&o.elevation===t.elevation&&
            x<o.x+o.getSize().width&&x+a.width>o.x&&y<o.y+o.getSize().height&&y+a.height>o.y)) continue;
        return {x,y,elevation:t.elevation};
    }
    return null;
}
async function endPossession(st){
    const s=tokenOf(await doc(st.source)),t=tokenOf(await doc(st.target));
    const sourceActor=s?.actor??actorOf(await doc(st.actor)),i=ghostEffect(sourceActor),j=hostEffect(t?.actor);
    const matching=flag(i,"necroGhost")?.target===st.target;
    if(matching) await i.delete();
    if(s&&(matching||!i)){
        const pos=t?freeGhostPoint(s,t):null;
        await s.update({alpha:st.alpha??1,...(pos??{})});
        if(t&&!pos) await post(s.actor,"Одержимость снята. GM: разместите призрака рядом с носителем вручную.");
    }
    if(flag(j,"necroHost")?.source===st.source) await j.delete();
}
async function settleGhost(t){
    const st=hostState(t?.actor);
    if(!st||st.target!==t.uuid||!dead(t.actor)) return;
    const s=tokenOf(await doc(st.source)),a=s?.actor;
    const gain=a&&!dead(a)&&ghostState(a)?.target===t.uuid?await drain(t,a,false,GHOST_GAIN,true):0;
    await endPossession(st);
    await post(a??t.actor,GHOST+": "+t.name+" погиб. Призрак освобождён. Некроэнергия: +"+gain+".");
}
async function tickGhost(t,key){
    const i=hostEffect(t?.actor),st=flag(i,"necroHost");
    if(!st||st.target!==t.uuid||st.lastTurn===key) return;
    if(dead(t.actor)) return settleGhost(t);
    const s=tokenOf(await doc(st.source)),a=s?.actor;
    if(!a||dead(a)||ghostState(a)?.target!==t.uuid) return endPossession(st);
    if(st.skip) return i.setFlag("world","necroHost",{...st,skip:false,lastTurn:key});
    await i.setFlag("world","necroHost",{...st,lastTurn:key});
    const d=await save(t,a,"will",st.dc,ability(a,GHOST));
    if(!validDegree(d)) return post(a,GHOST+": не удалось прочитать спасбросок.");
    if(d>=2){
        await endPossession(st);
        if(d===3&&!dead(a)) await sealDamage(s,a,GHOST+" — изгнание");
        await post(a,GHOST+": "+labels[d]+". Призрак изгнан.");
    }else if(d===0){
        await i.setFlag("world","necroHost",{...st,skip:true,lastTurn:key});
        await post(a,GHOST+": критический провал. Следующая проверка пропущена.");
    }
}
async function sweepGhost(t){
    const st=hostState(t.actor)??ghostState(t.actor);
    if(!st||![st.source,st.target].includes(t.uuid)) return;
    const s=tokenOf(await doc(st.source)),v=tokenOf(await doc(st.target)),c=game.combats.get(st.combat);
    if(v&&dead(v.actor)) return settleGhost(v);
    if(!s||!v||dead(s.actor)||!c?.started||!combatHas(c,s)||!combatHas(c,v)||
        ghostState(s.actor)?.target!==st.target||hostState(v.actor)?.source!==st.source) await endPossession(st);
}
async function closeGhostCombat(c){
    for(const scene of game.scenes) for(const t of scene.tokens){
        const st=ghostState(t.actor);
        if(st?.source===t.uuid&&st.combat===c.id) await endPossession(st);
    }
}
gmOn("deleteCombat",closeGhostCombat);
gmOn("updateCombat",async c=>{if(!c.started) await closeGhostCombat(c);});
gmOn("deleteToken",async t=>{
    const st=hostState(t.actor)??ghostState(t.actor);
    if(st&&[st.source,st.target].includes(t.uuid)) await endPossession(st);
});
gmOn("updateToken",async(t,change)=>{
    const st=hostState(t.actor);
    if(st?.target===t.uuid&&["x","y","elevation"].some(k=>k in change))
        await followGhost(tokenOf(await doc(st.source)),t);
});
on("preUpdateToken",(t,change,options,userId)=>{
    if(!game.users.get(userId)?.isGM&&ghostState(t.actor)?.source===t.uuid&&["x","y","elevation"].some(k=>k in change)) return false;
});
async function ghostMove(t,s,req){
    const dir=directions[req.direction],dist=Number(req.distance),grid=canvas.grid,scale=Number(t.parent.grid.distance),size=t.getSize();
    if(t.parent.grid.type!==1||!dir||!scale||!grid?.size||!Number.isFinite(dist)||dist<5||dist%5||
        (req.mode==="step"?dist!==5:dist>speedOf(t.actor))) return "Недопустимое перемещение. Для других типов сетки используйте ручное действие.";
    if(t.actor.hasCondition?.("immobilized")) return "Носитель обездвижен.";
    const dx=Math.round(dir[0]*dist*grid.size/scale),dy=Math.round(dir[1]*dist*grid.size/scale),x=t.x+dx,y=t.y+dy;
    const start=t.getCenterPoint(),dest={x:start.x+dx,y:start.y+dy,elevation:t.elevation},r=canvas.dimensions?.sceneRect;
    if(r&&(x<r.x||y<r.y||x+size.width>r.x+r.width||y+size.height>r.y+r.height)) return "Путь за границей сцены.";
    if(t.object.checkCollision(dest,{origin:{...start,elevation:t.elevation},type:"move",mode:"any"})) return "Путь перекрыт стеной.";
    if(t.parent.tokens.some(o=>o.id!==t.id&&o.id!==s.id&&o.actor&&!dead(o.actor)&&o.elevation===t.elevation&&sweptOverlap(t.x,t.y,dx,dy,size.width,size.height,o))) return "Путь занят.";
    const measured=grid.measurePath([start,dest]).distance;
    if(measured>(req.mode==="step"?5:speedOf(t.actor))) return "Путь превышает допустимую скорость.";
    const ok=await t.move({x,y},{showRuler:true,autoRotate:false});
    if(ok===false) return "Перемещение не завершено.";
    await followGhost(s,t);
    return null;
}
on("createChatMessage",(msg,_,userId)=>{
    if(!active()) return;
    const req=flag(msg,"necroGhostRequest");
    if(!req) return;
    const tell=text=>ChatMessage.create({content:esc(text),whisper:[...new Set([userId,game.user.id])]});
    enqueue(async()=>{
        const p=game.users.get(userId),s=tokenOf(await doc(req.caster)),a=s?.actor,c=combatFor(s),item=ability(a,GHOST);
        if(!p||a?.type!=="character"||!a.testUserPermission(p,"OWNER")||!item||!energy(a)||dead(a)||
            !c||!sameCombatToken(currentCombatant(c),s)) return tell(GHOST+": доступна только в собственный ход активного боя.");
        const key=combatKey(c),st=ghostState(a);
        if(flag(a,"necroGhostTurn")===key) return tell("Действие Одержимости в этом ходу уже использовано.");
        if(req.mode==="enter"){
            if(st) return tell("Призрак уже вселён.");
            const t=tokenOf(await doc(req.target)),v=t?.actor;
            if(!v||!enemy(a,v)||t.actorLink||hostEffect(v)||!combatHas(c,t)||t.hidden&&!p.isGM) return tell("Нужен живой вражеский NPC в этом бою без связанного актёра и Одержимости.");
            if(flag(t,"necroPossessionImmune")===true||flag(t,"necroPossessionImmune")===c.id) return tell("Цель невосприимчива к Одержимости.");
            const err=rangeError(s,t,GHOST_RANGE),dc=dcOf(a);
            if(err||!Number.isFinite(dc)||!statistic(v,"will")) return tell(err??"Недоступны КС класса или Воля.");
            await a.setFlag("world","necroGhostTurn",key);
            const d=await save(t,a,"will",dc,item);
            if(!validDegree(d)) return tell("Не удалось прочитать спасбросок.");
            if(d>=2){
                if(d===3) await t.setFlag("world","necroPossessionImmune",c.id);
                return post(a,GHOST+": "+labels[d]+". Вселение не состоялось.");
            }
            const data={source:s.uuid,actor:a.uuid,target:t.uuid,combat:c.id,dc,skip:d===0,lastTurn:"",alpha:s.alpha,hostName:t.name,
                strikes:strikes(v).map((x,i)=>({index:i,label:x.label??x.item?.name??"Удар"})),
                specials:specials(v).map(x=>({id:x.id,label:x.name})),speed:speedOf(v)};
            await v.createEmbeddedDocuments("Item",[possessionItem(a,"Одержим призраком","necroHost",data)]);
            try{
                await a.createEmbeddedDocuments("Item",[possessionItem(a,"Вселение: "+t.name,"necroGhost",data,[{key:"Immunity",type:"physical",exceptions:["ghost-touch"]}])]);
                await followGhost(s,t);await s.update({alpha:0.35});
            }catch(err){await endPossession(data);throw err;}
            return post(a,GHOST+": "+labels[d]+". Призрак вселился в "+t.name+".");
        }
        if(!st||st.source!==s.uuid||st.combat!==c.id) return tell("Призрак не находится в действующем носителе.");
        const t=tokenOf(await doc(st.target)),v=t?.actor;
        if(!v||hostState(v)?.source!==s.uuid||dead(v)){await sweepGhost(s);return tell("Носитель недоступен.");}
        if(req.mode==="exit"){
            await a.setFlag("world","necroGhostTurn",key);
            await endPossession(st);return post(a,GHOST+": добровольный выход.");
        }
        if(!["strike","step","stride","special","manual"].includes(req.mode)) return;
        if(!s.object||!t.object) return tell("GM должен открыть ту же сцену.");
        if(req.mode==="strike"){
            const q=tokenOf(await doc(req.target)),k=Number(req.strike),attack=strikes(v)[k];
            if(!q?.actor||q.uuid===s.uuid||q.uuid===t.uuid||q.parent.id!==t.parent.id||dead(q.actor)||q.hidden&&!p.isGM||!attack||!q.object)
                return tell("Выберите допустимую цель Удара носителя.");
            const reach=v.getReach?.({action:"attack",weapon:attack.item})??5;
            if(attack.item?.isMelee&&rangeError(t,q,reach)) return tell("Цель вне досягаемости.");
            await a.setFlag("world","necroGhostTurn",key);
            const r=await attack.variants[0].roll({target:q.object,skipDialog:true}),d=rollDegree(r);
            if([2,3].includes(d)){const fn=d===3?attack.critical:attack.damage;if(fn) await fn({target:q.object,skipDialog:true});}
            return post(a,GHOST+": "+t.name+" совершает Удар. Урон применяется штатной кнопкой PF2e.");
        }
        if(["step","stride"].includes(req.mode)){
            const err=await ghostMove(t,s,req);
            if(err) return tell(err);
        }else if(req.mode==="special"){
            const i=specials(v).find(i=>i.id===req.item);
            if(!i) return tell("Действие носителя недоступно.");
            await a.setFlag("world","necroGhostTurn",key);
            await i.toMessage();
            return post(a,GHOST+": "+t.name+" выполняет "+i.name+". GM разрешает эффект действия по правилам.");
        }else{
            const desc=typeof req.description==="string"?req.description.trim().slice(0,200):"";
            if(!desc) return tell("Укажите одно допустимое действие.");
            await a.setFlag("world","necroGhostTurn",key);
            return post(a,GHOST+": "+t.name+" — "+desc+". GM разрешает только одно действие носителя.");
        }
        await a.setFlag("world","necroGhostTurn",key);
        await post(a,GHOST+": перемещение носителя.");
    },async err=>{console.error("Одержимость:",err);await tell("Ошибка Одержимости. GM: проверьте консоль.");});
});

// ===== ЕДИНЫЙ ОБРАБОТЧИК ОСТАЛЬНЫХ СПОСОБНОСТЕЙ =====
const requests={feed:"necroFeedRequest",power:"necroPowerRequest",harvest:"necroHarvestRequest",seal:"necroSealRequest",kiss:"necroKissRequest"};
on("createChatMessage",(msg,_,userId)=>{
    if(!active()) return;
    const found=Object.entries(requests).map(([k,f])=>[k,flag(msg,f)]).filter(([,r])=>r);
    if(found.length!==1) return;
    const [kind,req]=found[0], feed=kind==="feed";
    const tell=text=>ChatMessage.create({content:esc(text),whisper:[...new Set([userId,game.user.id])]});
    enqueue(async()=>{
        const p=game.users.get(userId), su=feed?req.zombie:req.caster, tu=feed?req.corpse:req.target;
        if(!p||typeof su!=="string"||typeof tu!=="string") return;
        const src=await doc(su), a=actorOf(src), s=tokenOf(src), t=tokenOf(await doc(tu)), v=t?.actor;
        if(a?.type!=="character"||!a.testUserPermission(p,"OWNER")||!v||a.uuid===v.uuid||(t.hidden&&!p.isGM))
            return tell("Недопустимый персонаж или цель.");
        if(ghostState(a)) return tell("Внутри носителя нельзя применять собственные способности.");
        const e=energy(a);
        if(!e) return tell("У персонажа нет некроэнергии.");
        let result;

        // ЗОМБИ: ПОГЛОЩЕНИЕ МОЗГА
        if(feed){
            if(!ability(a,BRAIN)||v.type!=="npc"||!dead(v)) return tell("Нужен мёртвый NPC и способность «Поглощение мозга».");
            await settleSeal(t);
            if(spent(t)) return tell("Жизненная энергия трупа уже поглощена.");
            if(e.value>=e.max) return tell("Некроэнергия уже заполнена.");
            const gain=await drain(t,a,true);
            if(!gain) return tell("В трупе больше нет жизненной энергии.");
            result=BRAIN+": +"+gain+" некроэнергии. Труп истощён.";

        // ЗОМБИ: ПОХИЩЕННАЯ ВЛАСТЬ
        }else if(kind==="power"){
            if(req.mode!=="flesh"||!power(a)||!["npc","character"].includes(v.type)||dead(v)) return tell("Похищенная власть: недопустимая цель или способность.");
            if(!canSpend(a,COST)) return tell("Недостаточно некроэнергии.");
            if(!DR()||typeof v.applyDamage!=="function") return tell("Система урона недоступна.");
            const r=await damageRoll("{1d8[void]}");
            await setEnergy(a,e.value-COST);
            await damage(t,r);if(dead(v)) await settleSeal(t);
            await show(r,a,POWER+" — 1d8 пустотой");
            result=POWER+": −"+COST+" некроэнергии.";

        // ВАМПИР: КРОВАВЫЙ ПОЦЕЛУЙ
        }else if(kind==="kiss"){
            if(activeVow(a)) return tell("Кровавый поцелуй недоступен во время обета.");
            const item=ability(a,KISS), map=req.map, willing=req.willing===true;
            if(!item||src?.documentName!=="Token"||dead(a)||!blood(v)) return tell(KISS+": нужна живая цель с кровью и способность.");
            const err=rangeError(s,t,KISS_RANGE);
            if(err) return tell(err);
            if(!helpless(v)&&!willing) return tell("Цель должна быть схвачена, сдержана, обездвижена, без сознания либо согласна.");
            const combat=game.combat;
            if(combat?.started&&(!combat.scene||(combat.scene.id??combat.scene)===s.parent.id)&&combat.combatant?.tokenId!==s.id)
                return tell(KISS+": только в свой ход.");
            const key=a.keyAttribute??a.system.details?.keyability?.value??a.classDC?.attribute,
                mod=a.system.abilities?.[key]?.mod,
                rank=a.system.proficiencies?.attacks?.unarmed?.rank??a.system.martial?.unarmed?.rank;
            if(!["str","dex","con","int","wis","cha"].includes(key)||!Number.isFinite(mod)
                ||!DR()||typeof v.applyDamage!=="function") return tell(KISS+": недоступны характеристика или урон.");
            if(!willing&&(![0,1,2].includes(map)||![0,1,2,3,4].includes(rank)
                ||!Number.isFinite(v.armorClass?.value??v.system.attributes?.ac?.value)))
                return tell(KISS+": недоступны мастерство, КБ или штраф атаки.");
            const d=willing?3:await kissAttack(a,s,t,item,key,rank,map);
            if(!validDegree(d)) return tell(KISS+": не удалось прочитать результат атаки.");
            result=KISS+": "+(willing?"Автоматический критический успех (согласие цели)":labels[d])+". ";
            if(d>=2){
                const n=Math.min(BLEED_MAX,bleedCount(v)+(d===3?2:1));
                result+=BLEED+": "+n+"/"+BLEED_MAX+". ";
                if(n>=BLEED_MAX){
                    // Сначала смерть, затем поглощение; очередь сохраняет приоритет вампира над Печатью.
                    await v.update({"system.attributes.hp.value":0,"system.attributes.hp.temp":0});
                    const gain=await drain(t,a,false,KISS_GAIN,true);
                    await settleSeal(t);
                    result+="Цель погибла от обескровливания. +"+gain+" некроэнергии. ";
                }else{
                    const formula="1d6"+(mod>=0?"+":"")+mod;
                    const r=await damageRoll("{("+(d===3?"2 * ":"")+"("+formula+"))[piercing]}");
                    await damage(t,r,false);
                    await show(r,a,KISS+" — "+(d===3?"2 × ("+formula+")":formula)+" колющего урона");
                    if(dead(v)) await settleSeal(t);else await addBleed(v,item,n);
                    result+="+0 некроэнергии. ";
                }
                if(d===3){
                    const h=await new Roll("1d6").evaluate(), old=a.system.attributes.hp.temp??0;
                    if(h.total>old) await a.update({"system.attributes.hp.temp":h.total,"system.attributes.hp.-=tempSource":null,"system.attributes.hp.-=tempsource":null});
                    await show(h,a,KISS+" — временные ОЗ");
                    result+="Временные ОЗ: "+Math.max(old,h.total)+".";
                }
            }else if(d===0){
                const released=await releaseGrapple(v);
                result+=released?"Захват цели снят. ":"Часть захвата требует ручного снятия. ";
                const pushed=await pushAway(s,t);
                if(pushed===null) result+="Не удалось определить направление отталкивания; GM: переместите вампира вручную.";
                else if(pushed) result+="Вампир оттолкнут на "+KISS_PUSH+" футов.";
                else{
                    const r=await damageRoll("{1d6[bludgeoning]}");
                    await damage(s,r,false);await show(r,a,KISS+" — столкновение, 1d6 дробящего урона");
                    result+="Путь перекрыт: вампир получает 1d6 дробящего урона.";
                }
            }

        // ЛИЧ И МУМИЯ: ОБЩИЕ ПРОВЕРКИ
        }else{
            const harvest=kind==="harvest", name=harvest?HARVEST:SEAL, item=ability(a,name);
            if(!item||src?.documentName!=="Token"||!enemy(a,v)||(!harvest&&dead(a))) return tell(name+": требуется живой NPC-противник и способность.");
            const err=rangeError(s,t,harvest?RANGE:SEAL_RANGE);
            if(err) return tell(err);
            const dc=dcOf(a);
            if(!Number.isFinite(dc)) return tell(name+": не настроен КС класса.");

            // ЛИЧ: ЖАТВА ПОСЛЕДНЕГО ВЗДОХА
            if(harvest){
                if(!v.hitPoints||v.hitPoints.value>v.hitPoints.max/2) return tell("У цели больше половины ОЗ.");
                const combat=game.combat;
                let key;
                if(combat?.started&&(!combat.scene||(combat.scene.id??combat.scene)===s.parent.id)){
                    if(combat.combatant?.tokenId!==s.id) return tell("Жатва: только в свой ход.");
                    key=combat.id+":"+combat.round+":"+combat.turn;
                    if(flag(a,"necroHarvestTurn")===key) return tell("Жатва уже использована в этом ходу.");
                }
                if(!statistic(v,"fortitude")) return tell("Жатва: у цели отсутствует Стойкость.");
                if(!DR()||typeof v.applyDamage!=="function"||typeof a.applyDamage!=="function") return tell("Жатва: система урона недоступна.");
                const d=await save(t,a,"fortitude",dc,item);
                if(!validDegree(d)) return tell("Не удалось прочитать спасбросок.");
                if(key) await a.setFlag("world","necroHarvestTurn",key);
                result=name+": "+labels[d]+". ";
                if(d===3){
                    const r=await new Roll("2d6").evaluate(), n=r.total, before=v.hitPoints.value;
                    await show(r,a,"Обратный поток филактерия — 2d6");
                    await v.applyDamage({damage:-n,token:t,final:true});
                    result+="Цель восстановила "+(v.hitPoints.value-before)+" ОЗ. ";
                    const reserve=energy(a).value;
                    if(reserve>=HARVEST_LOSS){
                        await setEnergy(a,reserve-HARVEST_LOSS);result+="Лич потерял "+HARVEST_LOSS+" некроэнергии.";
                    }else{
                        await a.applyDamage({damage:n,token:s,final:true});result+="Недостаточно некроэнергии. Лич получил "+n+" урона.";
                    }
                }else{
                    const r=await damageRoll("{1d6[spirit]}"), n=Math.floor(r.total*[2,1,0.5][d]);
                    let gain=0;
                    await show(r,a,name+" — 1d6 духовного урона");
                    if(n>0){
                        await damage(t,await damageRoll("{"+n+"[spirit]}"));
                        if(dead(v)){gain=await drain(t,a,false,d===0?GAIN*2:GAIN);await settleSeal(t);}
                    }
                    result+="Урон до защиты: "+n+". Некроэнергия: +"+gain+".";
                }

            // МУМИЯ: ПЕЧАТЬ ПОГРЕБЕНИЯ
            }else{
                if(flag(v,"necroSealImmune")) return tell("Цель невосприимчива к Печати погребения.");
                const old=sealEffect(v);
                if(old){if(expired(sealState(old))) await old.delete();else return tell("На цели уже есть Печать.");}
                const d=await save(t,a,"will",dc,item);
                if(!validDegree(d)) return tell("Не удалось прочитать спасбросок Воли.");
                result=SEAL+": "+labels[d]+". ";
                if(d===3){
                    const applied=await addSeal(s,a,dc,"backlash",true);
                    result+=applied?"Обратное проклятие на мумии.":"Обратное проклятие уже действует.";
                }else if(d===2) result+="Печать не наложена.";
                else{
                    await addSeal(t,a,dc,"seal",d===0);
                    result+=d===0?"Печать и 1d6 периодического духовного урона.":"Печать наложена.";
                }
            }
        }
        const now=energy(a);
        await post(a,a.name+" → "+t.name+". "+result+" Некроэнергия: "+now.value+" / "+now.max);
    },async err=>{
        console.error("Некроэнергия:",err);
        try{await tell("Ошибка некроэнергии. GM: проверь консоль и состояние ресурса.");}catch(e){console.error(e);}
    });
});

startVows({on,enqueue,active,energy,setEnergy,canSpend,dead,damageRoll,damage,show});
}
