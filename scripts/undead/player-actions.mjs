import {activeVow,activateVow} from "./vows.mjs";
export async function feed(actor) {
// Поглощение мозга — Script / PF2e Toolbelt
const a = (typeof actor !== "undefined" ? actor : null)
    ?? canvas.tokens.controlled[0]?.actor ?? game.user.character;
const targets = [...game.user.targets];
const t = targets[0], v = t?.actor;

if (!a?.isOwner || a.type !== "character" || !a.getResource?.("necro-energy"))
    return ui.notifications.warn("Выбери персонажа с некроэнергией.");

if (targets.length !== 1 || v?.type !== "npc" ||
    !(v.isDead || v.hitPoints?.value <= 0))
    return ui.notifications.warn("Отметь один мёртвый NPC (T).");

const gm = game.users.activeGM;
if (!gm) return ui.notifications.warn("Необходим активный GM.");

await ChatMessage.create({
    speaker:ChatMessage.getSpeaker({actor:a}),
    content:"<p>Активация Поглощения мозга.</p>",
    whisper:[gm.id],
    flags:{world:{necroFeedRequest:{
        zombie:a.uuid,corpse:t.document.uuid
    }}}
});

}

export async function power(actor) {
// Похищенная власть — резервный ручной Script
const a = (typeof actor !== "undefined" ? actor : null)
    ?? canvas.tokens.controlled[0]?.actor ?? game.user.character;
const targets = [...game.user.targets];
const t = targets[0];
const COST = 20;
if (!a?.isOwner || a.type !== "character")
    return ui.notifications.warn("Выбери своего персонажа.");
if (targets.length !== 1 || !t?.actor || a.uuid === t.actor.uuid)
    return ui.notifications.warn("Отметь одну другую цель (T).");

const e = a.getResource?.("necro-energy");
if (!e || e.value < COST) return;
if (!game.users.activeGM)
    return ui.notifications.warn("Необходим активный GM.");

const choice = await foundry.applications.api.DialogV2.wait({
    window:{title:"Узурпация: Похищенная власть"},
    content:`<p>Только после попадания заклинанием или провала спасброска цели,
        если реакция доступна и способность ещё не применена.</p>
        <p>Потратить ${COST} некроэнергии и нанести 1d8 урона пустотой?</p>`,
    buttons:[
        {action:"apply",label:"Применить"},
        {action:"cancel",label:"Отмена",default:true}
    ],
    rejectClose:false
});

const gm = game.users.activeGM;
if (choice !== "apply" || !gm || (a.getResource("necro-energy")?.value ?? 0)<COST)
    return;

await ChatMessage.create({
    speaker:ChatMessage.getSpeaker({actor:a}),
    content:"<p>Активация Похищенной власти.</p>",
    whisper:[gm.id],
    flags:{world:{necroPowerRequest:{
        caster:a.uuid,target:t.document.uuid,mode:"flesh"
    }}}
});

}

export async function harvest(actor) {
// Жатва последнего вздоха — PF2e Toolbelt, Script
const a = (typeof actor !== "undefined" ? actor : null)
    ?? canvas.tokens.controlled[0]?.actor ?? game.user.character;

if (!a?.isOwner || !a.getResource?.("necro-energy"))
    return ui.notifications.warn("Выбери персонажа с филактерией.");

const ownTokens = canvas.tokens.placeables.filter(t => t.actor?.uuid === a.uuid);
const source = canvas.tokens.controlled.find(t => t.actor?.uuid === a.uuid)
    ?? (ownTokens.length === 1 ? ownTokens[0] : null);
const targets = [...game.user.targets];

if (!source || targets.length !== 1 || !targets[0]?.actor)
    return ui.notifications.warn("Выбери токен лича и отметь одну цель (T).");

if (targets[0].actor.uuid === a.uuid)
    return ui.notifications.warn("Нельзя применять Жатву на себя.");

const gm = game.users.activeGM;
if (!gm) return ui.notifications.warn("Необходим активный GM.");

await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({actor: a, token: source.document}),
    content: "<p>Активация Жатвы последнего вздоха.</p>",
    whisper: [gm.id],
    flags: {world: {necroHarvestRequest: {
        caster: source.document.uuid,
        target: targets[0].document.uuid
    }}}
});

}

export async function seal(actor) {
// Печать погребения — 2 действия, PF2e Toolbelt / Script
const a=(typeof actor!=="undefined"?actor:null)
    ?? canvas.tokens.controlled[0]?.actor ?? game.user.character;
if (!a?.isOwner || !a.getResource?.("necro-energy"))
    return ui.notifications.warn("Выбери мумию.");
const tokens=canvas.tokens.placeables.filter(t=>t.actor?.uuid===a.uuid);
const s=canvas.tokens.controlled.find(t=>t.actor?.uuid===a.uuid)
    ?? (tokens.length===1?tokens[0]:null);
const targets=[...game.user.targets], t=targets[0];
if (!s || targets.length!==1 || !t?.actor || t.actor.uuid===a.uuid)
    return ui.notifications.warn("Выбери токен мумии и отметь одного противника (T).");
const gm=game.users.activeGM;
if (!gm) return ui.notifications.warn("Необходим активный GM.");
await ChatMessage.create({
    speaker:ChatMessage.getSpeaker({actor:a,token:s.document}),
    content:"<p>Активация Печати погребения.</p>",whisper:[gm.id],
    flags:{world:{necroSealRequest:{caster:s.document.uuid,target:t.document.uuid}}}
});

}

export async function kiss(actor) {
// Кровавый поцелуй — 1 действие
const a=(typeof actor!=="undefined"?actor:null)
    ?? canvas.tokens.controlled[0]?.actor ?? game.user.character;
if(!a?.isOwner||!a.getResource?.("necro-energy")) return ui.notifications.warn("Выбери вампира.");
if(activeVow(a)) return ui.notifications.warn("Кровавый поцелуй недоступен во время обета.");
const tokens=canvas.tokens.placeables.filter(t=>t.actor?.uuid===a.uuid);
const s=canvas.tokens.controlled.find(t=>t.actor?.uuid===a.uuid)??(tokens.length===1?tokens[0]:null);
const targets=[...game.user.targets],t=targets[0],gm=game.users.activeGM;
if(!s||targets.length!==1||!t?.actor||t.actor.uuid===a.uuid)
    return ui.notifications.warn("Выбери токен вампира и отметь одну цель (T).");
if(!gm) return ui.notifications.warn("Необходим активный GM.");
const helpless=["grabbed","restrained","immobilized","unconscious"].some(k=>t.actor.hasCondition?.(k));
const choice=await foundry.applications.api.DialogV2.wait({
    window:{title:"Кровавый поцелуй"},
    content:helpless?"<p>Выбери штраф атаки или укажи согласие цели.</p>"
        :"<p>Цель не обездвижена. Укус возможен только с её согласия.</p>",
    buttons:[
        ...(helpless?[0,1,2].map(map=>({action:"map"+map,label:["Первая (0)","Вторая (−5)","Третья (−10)"][map],
            callback:()=>({map,willing:false})})):[]),
        {action:"willing",label:"Цель согласна — критическое попадание",callback:()=>({map:0,willing:true})},
        {action:"cancel",label:"Отмена",default:true}
    ],
    rejectClose:false
});
if(!choice||typeof choice.map!=="number") return;
await ChatMessage.create({
    speaker:ChatMessage.getSpeaker({actor:a,token:s.document}),
    content:"<p>Активация Кровавого поцелуя.</p>",whisper:[gm.id],
    flags:{world:{necroKissRequest:{caster:s.document.uuid,target:t.document.uuid,...choice}}}
});

}

export async function ghost(actor) {
// Одержимость — макрос игрока
const NAME="Одержимость", gm=game.users.activeGM;
if(!gm) return ui.notifications.warn("Нужен подключённый GM.");
const controlled=canvas.tokens.controlled.filter(t=>t.actor?.type==="character"&&t.actor.items.some(i=>["action","feat"].includes(i.type)&&i.name===NAME));
const assigned=canvas.tokens.placeables.filter(t=>t.actor?.id===game.user.character?.id);
const s=controlled.length===1?controlled[0]:!controlled.length&&assigned.length===1?assigned[0]:null;
if(!s?.actor?.isOwner||!s.actor.items.some(i=>["action","feat"].includes(i.type)&&i.name===NAME))
    return ui.notifications.warn("Выберите токен призрака со способностью «Одержимость».");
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
const a=s.actor,c=combatFor(s.document);
if(!c) return ui.notifications.warn("Выбранный токен призрака не найден в начатом бою.");
if(!sameCombatToken(currentCombatant(c),s.document)) return ui.notifications.warn("Сейчас ход другого участника: "+(currentCombatant(c)?.name??"не определён"));
if(a.getFlag("world","necroGhostTurn")===c.id+":"+c.round+":"+c.turn) return ui.notifications.warn("Вы уже использовали свой ход.");
const st=a.items.find(i=>i.type==="effect"&&i.getFlag("world","necroGhost"))?.getFlag("world","necroGhost");
const send=async(req)=>ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:a,token:s.document}),content:"<p>Активация Одержимости.</p>",whisper:[gm.id],flags:{world:{necroGhostRequest:{caster:s.document.uuid,...req}}}});
const target=()=>game.user.targets.size===1?[...game.user.targets][0].document:null;
if(!st){
    const t=target();
    if(!t||t.id===s.id) return ui.notifications.warn("Выберите одного врага клавишей T.");
    return send({mode:"enter",target:t.uuid});
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const Dialog=foundry.applications.api.DialogV2;
const mode=await Dialog.wait({
    window:{title:NAME+" — "+st.hostName},
    content:"<p>Выберите одно действие носителя. Оно займёт весь ваш ход.</p><p>Скорость носителя: "+st.speed+" футов.</p>",
    buttons:[
        ...(st.strikes.length?[{action:"strike",label:"Удар"}]:[]),
        {action:"step",label:"Шаг"},
        {action:"stride",label:"Перемещение"},
        ...(st.specials.length?[{action:"special",label:"Особое действие"}]:[]),
        {action:"manual",label:"Другое действие"},
        {action:"exit",label:"Выйти из тела (3 действия)"},
        {action:"cancel",label:"Отмена",default:true}
    ],rejectClose:false
});
if(!mode||mode==="cancel") return;
if(mode==="exit") return send({mode});
const ask=(title,content)=>Dialog.wait({window:{title},content,buttons:[
    {action:"apply",label:"Применить",callback:(_,button)=>Object.fromEntries(new FormData(button.form))},
    {action:"cancel",label:"Отмена",default:true}
],rejectClose:false});
let opt;
if(mode==="strike"){
    const t=target();
    if(!t||[s.document.uuid,st.target].includes(t.uuid)) return ui.notifications.warn("Выберите другую цель атаки клавишей T.");
    opt=await ask("Удар носителя",'<label>Атака <select name="strike">'+st.strikes.map(x=>'<option value="'+x.index+'">'+esc(x.label)+'</option>').join("")+'</select></label><p>Цель: '+esc(t.name)+'</p>');
    if(opt&&typeof opt==="object") return send({mode,strike:Number(opt.strike),target:t.uuid});
}else if(mode==="step"||mode==="stride"){
    opt=await ask("Перемещение носителя",'<label>Направление <select name="direction">'+Object.entries({n:"Север",ne:"Северо-восток",e:"Восток",se:"Юго-восток",s:"Юг",sw:"Юго-запад",w:"Запад",nw:"Северо-запад"}).map(([v,n])=>'<option value="'+v+'">'+n+'</option>').join("")+'</select></label><label>Дистанция, футы <input name="distance" type="number" min="5" max="'+(mode==="step"?5:st.speed)+'" step="5" value="5" '+(mode==="step"?"readonly":"")+'></label>');
    if(opt&&typeof opt==="object") return send({mode,direction:opt.direction,distance:Number(opt.distance)});
}else if(mode==="special"){
    opt=await ask("Особое действие",'<label>Действие <select name="item">'+st.specials.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.label)+'</option>').join("")+'</select></label>');
    if(opt&&typeof opt==="object") return send({mode,item:opt.item});
}else if(mode==="manual"){
    opt=await ask("Другое действие",'<label>Одно действие носителя <input name="description" type="text" maxlength="200" placeholder="Например: бросить оружие"></label>');
    if(opt&&typeof opt==="object"&&opt.description.trim()) return send({mode,description:opt.description});
}

}

export async function flesh() { return activate("flesh", "Совершенствование плоти"); }

export async function ward() { return activate("ward", "Укрепление сущности"); }

export async function mind() { return activate("mind", "Корректировка разума"); }

async function activate(KIND, NAME) {
    const tokens = canvas.tokens.controlled;
    if (tokens.length !== 1)
        return ui.notifications.warn("Выделите токен Альхазреда.");
    const s = tokens[0], a = s.actor;
    if (!a?.isOwner || !a.items.some(i => ["action", "feat"].includes(i.type) && i.name.trim() === NAME))
        return ui.notifications.warn("Этот эксперимент ещё не открыт.");
    if (game.user.targets.size !== 1)
        return ui.notifications.warn("Укажите одного союзника клавишей T.");
    const t = [...game.user.targets][0];
    if (t.actor?.uuid === a.uuid)
        return ui.notifications.warn("Нельзя экспериментировать на себе.");
    const r = a.getResource?.("necro-energy");
    const value = Number(r?.value) + Math.min(0, Number(a.getFlag("world", "necroEnergyDebt")) || 0);
    if (!r || !Number.isFinite(value) || value < 20)
        return ui.notifications.warn("Нужно 20 некроэнергии.");
    const gm = game.users.activeGM;
    if (!gm) return ui.notifications.warn("Нет активного ГМа.");
    await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({actor: a}),
        content: "<p>Активация: " + NAME + ".</p>",
        whisper: [gm.id],
        flags: {world: {necroCorrectionRequest: {
            kind: KIND, caster: s.document.uuid, target: t.document.uuid
        }}}
    });
}

export const vowAttack=a=>activateVow("vowAttack",a);
export const vowGuard=a=>activateVow("vowGuard",a);
export const actions=Object.freeze({feed,power,harvest,seal,kiss,ghost,flesh,ward,mind,vowAttack,vowGuard});
