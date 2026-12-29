import {gmRecipients,privateRoll} from "./privacy.mjs";
import {macroCommand} from "./migration.mjs";

export async function startBook() {
// Некрономикон v7 — единое меню — автозапуск на GM и игроках. Дополнение к Некроэнергии v13.
const NAMES={harvest:"Жатва последнего вздоха",flesh:"Совершенствование плоти",ward:"Укрепление сущности",mind:"Корректировка разума"};
const COST=20,RANGE=30,NE="necro-energy",FLAG="necroCorrection",MAX=100,MIN=-100;
for(const [e,id] of globalThis.necroBookHooks??[]) Hooks.off(e,id);
globalThis.necroBookHooks=[];
for(const p of globalThis.necroBookPatches??[]){
    if(p.proto[p.key]===p.wrapper) p.proto[p.key]=p.original;
}
globalThis.necroBookPatches=[];
const on=(e,f)=>globalThis.necroBookHooks.push([e,Hooks.on(e,f)]);
const gm=()=>game.user.isGM&&game.users.activeGM?.id===game.user.id;
const queue=f=>{
    globalThis.necroCoreQueue??=Promise.resolve();
    return globalThis.necroCoreQueue=globalThis.necroCoreQueue.then(f).catch(e=>console.error("Некрономикон:",e));
};
const flag=i=>i?.getFlag?.("world",FLAG);
const effect=a=>a?.items.find(i=>i.type==="effect"&&flag(i));
const BOOK="necroBookMenu",BOOK_LINK="necroBookMenuLink";
const bookOf=a=>a?.items?.find(i=>i.type==="action"&&i.getFlag("world",BOOK)?.version===1);
function ability(a,k){
    const b=bookOf(a);
    if(b){const entries=b.getFlag("world",BOOK)?.entries;return Array.isArray(entries)?entries.find(e=>e.kind===k):null;}
    return a?.items.find(i=>["action","feat"].includes(i.type)&&i.name.trim()===NAMES[k]);
}
const hp=a=>a?.hitPoints?.value??a?.system?.attributes?.hp?.value;
const dead=a=>!a||a.isDead===true||(Number.isFinite(hp(a))&&hp(a)<=0);
const energy=a=>{
    const r=a?.getResource?.(NE);
    if(!r) return null;
    return Math.max(MIN,Math.min(MAX,Number(r.value)+Math.min(0,Number(a.getFlag("world","necroEnergyDebt"))||0)));
};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const post=(a,text,to)=>ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:a}),content:"<p>"+esc(text)+"</p>",whisper:to??gmRecipients()});
async function doc(ref){
    if(ref?.documentName) return ref;
    if(ref?.document?.documentName) return ref.document;
    try{return typeof ref==="string"?await fromUuid(ref):ref?.uuid?await fromUuid(ref.uuid):null;}catch{return null;}
}
const actorOf=d=>d?.documentName==="Actor"?d:d?.actor;
const tokenOf=d=>d?.documentName==="Token"?d:d?.token;
const usable=i=>{
    const s=flag(i);
    if(!s||i.system?.expired) return false;
    if(s.combat){const c=game.combats?.get(s.combat)??(game.combat?.id===s.combat?game.combat:null);return !!c?.started;}
    return game.time.worldTime<s.expires;
};
const degree=x=>({0:0,1:1,2:2,3:3,criticalfailure:0,failure:1,success:2,criticalsuccess:3})[String(x).replace(/[-_ ]/g,"").toLowerCase()];
const DR=()=>CONFIG.Dice.rolls.find(c=>c.name==="DamageRoll");
const show=(r,a,flavor)=>privateRoll(r,{speaker:ChatMessage.getSpeaker({actor:a}),flavor,flags:{pf2e:{suppressDamageButtons:true}}});

// ===== ЕДИНАЯ КНИГА: МЕНЮ И ОТКРЫТИЯ =====
const CATALOG={
    harvest:{kind:"harvest",name:NAMES.harvest,img:"icons/svg/skull.svg",desc:"Жатва филактерия: NPC-противник с половиной ОЗ или меньше, спасбросок Стойкости. Некроэнергия при добивании; возможен обратный поток.",cost:0,actions:1},
    flesh:{kind:"flesh",name:NAMES.flesh,img:"icons/svg/sword.svg",desc:"Следующая успешная атака: +1d6 духовного урона; при критическом попадании удвоение.",cost:COST},
    ward:{kind:"ward",name:NAMES.ward,img:"icons/svg/shield.svg",desc:"Следующий полученный урон уменьшается на 1d6 + модификатор Интеллекта.",cost:COST},
    mind:{kind:"mind",name:NAMES.mind,img:"icons/svg/eye.svg",desc:"+1 бонус обстоятельства к следующей атаке, проверке навыка или спасброску.",cost:COST}
};
const Dialog=()=>foundry.applications.api.DialogV2;
const notice=text=>ui.notifications.warn(text);
const formOf=(b,d)=>b.form??d.element?.querySelector("form");
const getEntries=b=>{const x=b?.getFlag("world",BOOK)?.entries;return Array.isArray(x)?x:[];};
const entryId=e=>e.kind?"kind:"+e.kind:"macro:"+e.macroUuid;
const builtin=(k,old)=>{
    const e={...CATALOG[k],...(old?.img?{img:old.img}:{})};
    if(k==="harvest"){
        const n=old?.system?.actions?.value??old?.actions;
        if(Number.isInteger(n)&&n>=1&&n<=3)e.actions=n;
    }
    return e;
};
async function ensureBookMacro(){
    const command=macroCommand("book");
    let m=game.macros.find(x=>x.getFlag("world",BOOK_LINK)===true);
    if(!m)m=await Macro.create({name:"Открыть Некрономикон",type:"script",img:"icons/svg/book.svg",command,ownership:{default:2},flags:{world:{[BOOK_LINK]:true}}});
    // Existing macro ID, command and ownership are managed by explicit migration.
    return m;
}
function legacyItems(a){
    return a.items.filter(i=>["action","feat"].includes(i.type)&&Object.values(NAMES).includes(i.name.trim()));
}
async function createBook(a){
    const old=legacyItems(a);
    const movable=old.filter(i=>i.type==="action"&&!(i.system?.rules?.length)&&!i.flags?.pf2e?.grantedBy);
    const choice=await Dialog().wait({window:{title:"Создание Некрономикона"},content:"<p>Персонаж: <b>"+esc(a.name)+"</b></p><p>Перенести изученные эксперименты в одну книгу?</p><p>Будут перенесены: "+(old.map(i=>esc(i.name)).join(", ")||"пока нет изученных экспериментов")+".</p><p>Старые простые действия будут убраны из чарника после сохранения их копий в книге. Предметы в Items и способности с Rule Elements не удаляются.</p>",buttons:[{action:"create",label:"Создать и перенести"},{action:"cancel",label:"Отмена",default:true}],rejectClose:false});
    if(choice!=="create"||!game.user.isGM)return null;
    if(bookOf(a))return bookOf(a);
    const m=await ensureBookMacro();
    const entries=Object.keys(CATALOG).filter(k=>k==="harvest"||old.some(i=>i.name.trim()===NAMES[k])).map(k=>builtin(k,old.find(i=>i.name.trim()===NAMES[k])));
    const archive=movable.map(i=>i.toObject());
    const description="<p><b>Книга открытий Альхазреда.</b></p><p>@UUID["+m.uuid+"]{Открыть Некрономикон}</p><p>Выберите изученную способность в меню. Действия и стоимость определяются самой способностью.</p>";
    const [b]=await a.createEmbeddedDocuments("Item",[{name:"Некрономикон",type:"action",img:m.img,system:{actionType:{value:"action"},actions:{value:1},description:{value:description},rules:[],traits:{value:[]}},flags:{world:{[BOOK]:{version:1,entries,archive}}}}]);
    if(!b)return notice("Не удалось создать книгу. Старые способности сохранены.");
    if(movable.length)await a.deleteEmbeddedDocuments("Item",movable.map(i=>i.id));
    ui.notifications.info("Некрономикон создан. Изучено способностей: "+entries.length+".");
    return b;
}
// ===== ИКОНКИ В УПРАВЛЕНИИ ОТКРЫТИЯМИ =====
function iconControl(field,img,label){
    return '<div style="display:flex;align-items:center;gap:8px;flex-shrink:0">'+
        '<button type="button" class="necro-icon-picker" data-field="'+esc(field)+'" title="Изменить иконку: '+esc(label)+'" aria-label="Изменить иконку: '+esc(label)+'" style="width:48px;height:48px;padding:2px;flex:0 0 48px">'+
        '<img src="'+esc(img||"icons/svg/book.svg")+'" style="width:42px;height:42px;object-fit:contain;border:0"></button>'+
        '<input type="hidden" name="'+esc(field)+'" value="'+esc(img||"")+'"></div>';
}
function bindIconPickers(root,candidates){
    if(!root?.querySelectorAll)return;
    const fieldFor=name=>Array.from(root.querySelectorAll('input[type="hidden"]')).find(el=>el.name===name);
    const newSelect=root.querySelector('select[name="extra"]');
    const newField=fieldFor("img-extra-new");
    const newButton=root.querySelector('button[data-field="img-extra-new"]');
    const defaultNew=()=>candidates.find(m=>m.uuid===newSelect?.value)?.img||"icons/svg/book.svg";

    if(newSelect&&!newSelect.dataset.necroBound){
        newSelect.dataset.necroBound="1";
        newSelect.addEventListener("change",()=>{
            if(newField)newField.value="";
            const preview=newButton?.querySelector("img");
            if(preview)preview.src=defaultNew();
        });
    }

    for(const button of root.querySelectorAll("button.necro-icon-picker")){
        if(button.dataset.necroBound)continue;
        button.dataset.necroBound="1";
        button.addEventListener("click",async ev=>{
            ev.preventDefault();ev.stopPropagation();
            if(!game.user.isGM)return;
            const field=fieldFor(button.dataset.field),preview=button.querySelector("img");
            if(!field)return;
            try{
                const Picker=foundry.applications.apps.FilePicker.implementation;
                const current=field.value||(field.name==="img-extra-new"?defaultNew():"icons/svg/book.svg");
                const picker=new Picker({
                    type:"image",current,
                    callback:path=>{
                        if(!path||!field.isConnected)return;
                        field.value=path;
                        if(preview)preview.src=path;
                    }
                });
                await picker.render({force:true});
            }catch(e){
                console.error("Иконки Некрономикона:",e);
                notice("Не удалось открыть выбор изображения.");
            }
        });
    }
}
// ===== РЕДАКТИРОВАНИЕ ОПИСАНИЙ =====
function descriptionEditor(id,summary,rules,expanded=false){
    const fields='<label style="display:block;margin:6px 0">Краткое описание<textarea name="summary-'+esc(id)+'" rows="2" placeholder="Краткое описание в таблице">'+esc(summary||"")+'</textarea></label>'+
        '<label style="display:block;margin:6px 0">Правила способности<textarea name="rules-'+esc(id)+'" rows="7" style="resize:vertical" placeholder="Цель, дальность, эффект, ограничения...">'+esc(rules||"")+'</textarea></label>';
    return expanded?fields:'<details style="margin-top:5px"><summary style="cursor:pointer">Редактировать описание и правила</summary>'+fields+'</details>';
}
async function manageBook(b){
    if(!game.user.isGM)return;
    const data=b.getFlag("world",BOOK);
    const current=getEntries(b);
    const extras=current.filter(e=>!e.kind&&e.macroUuid&&e.name!==NAMES.harvest);
    const knownIcon=k=>current.find(e=>e.kind===k)?.img||data?.icons?.[k]||CATALOG[k].img;
    const knownSummary=k=>data?.summaries?.[k]||CATALOG[k].desc;
    const knownRules=k=>data?.ruleTexts?.[k]||defaultRuleText(k);
    const editor=k=>descriptionEditor(k,knownSummary(k),knownRules(k));
    const row=(icon,body)=>'<div style="display:flex;align-items:flex-start;gap:10px;padding:8px 0">'+icon+'<div style="flex:1;min-width:0">'+body+'</div></div>';
    const first=row(iconControl("img-harvest",knownIcon("harvest"),NAMES.harvest),
        '<b>'+esc(NAMES.harvest)+'</b><p style="margin:2px 0">Изучено</p>'+editor("harvest"));
    const known=Object.keys(CATALOG).filter(k=>k!=="harvest").map(k=>{
        const checked=current.some(e=>e.kind===k)?" checked":"";
        return row(iconControl("img-"+k,knownIcon(k),NAMES[k]),
            '<label><input type="checkbox" name="builtin" value="'+esc(k)+'"'+checked+'> '+esc(NAMES[k])+'</label>'+editor(k));
    }).join("");
    const extraChecks=extras.map((e,i)=>row(iconControl("img-extra-"+i,e.img,e.name),
        '<label><input type="checkbox" name="keep" value="'+i+'" checked> '+esc(e.name)+'</label>'+
        descriptionEditor("extra-"+i,e.summary??"",e.desc??"")
    )).join("");
    const candidates=game.macros.filter(m=>m.type==="script"&&!m.getFlag("world",BOOK_LINK)&&!m.getFlag("world","necroCorrectionKind")&&m.name!==NAMES.harvest&&!/^(Некроэнергия|Некрономикон|Установка Некрономикона)(?:\s|$)/i.test(m.name)&&!extras.some(e=>e.macroUuid===m.uuid)).sort((a,b)=>a.name.localeCompare(b.name));
    const opts=candidates.map(m=>'<option value="'+esc(m.uuid)+'">'+esc(m.name)+'</option>').join("");
    const content=document.createElement("div");
    content.innerHTML='<div style="max-height:62vh;overflow:auto;padding-right:6px">'+
        '<p>Нажмите на изображение, чтобы сменить иконку, или раскройте редактор текста. Пустое поле стандартной способности восстанавливает исходное описание. Изменение текста не меняет игровые механики.</p>'+
        '<h3>Первое открытие</h3>'+first+
        '<h3>Запретная корректировка</h3>'+known+
        '<h3>Другие способности</h3>'+(extraChecks||'<p>Пока нет других открытий.</p>')+
        '<h3>Добавить готовый макрос</h3>'+
        row(iconControl("img-extra-new","","Новая способность"),'<label>Способность<select name="extra"><option value="">Не добавлять</option>'+opts+'</select></label>')+
        descriptionEditor("extra-new","","",true)+'</div>';
    const result=await Dialog().wait({
        window:{title:"Управление открытиями"},
        position:{width:Math.min(720,(globalThis.innerWidth??1024)-32)},
        content,modal:false,
        render:(_event,dialog)=>bindIconPickers(dialog.element,candidates),
        buttons:[
            {action:"save",label:"Сохранить",default:true,callback:(_e,button,dialog)=>{
                const f=new FormData(formOf(button,dialog));
                return {
                    built:f.getAll("builtin"),keep:f.getAll("keep"),
                    extra:f.get("extra"),extraDesc:f.get("rules-extra-new"),
                    extraSummary:f.get("summary-extra-new"),
                    descs:extras.map((_,i)=>f.get("rules-extra-"+i)),
                    extraSummaries:extras.map((_,i)=>f.get("summary-extra-"+i)),
                    icons:Object.fromEntries(Object.keys(CATALOG).map(k=>[k,f.get("img-"+k)])),
                    summaries:Object.fromEntries(Object.keys(CATALOG).map(k=>[k,f.get("summary-"+k)])),
                    ruleTexts:Object.fromEntries(Object.keys(CATALOG).map(k=>[k,f.get("rules-"+k)])),
                    extraIcons:extras.map((_,i)=>f.get("img-extra-"+i)),
                    newIcon:f.get("img-extra-new")
                };
            }},
            {action:"cancel",label:"Отмена"}
        ],
        rejectClose:false
    });
    if(!result||!Array.isArray(result.built)||!Array.isArray(result.keep))return;
    const icons={...data?.icons},summaries={...data?.summaries},ruleTexts={...data?.ruleTexts};
    for(const k of Object.keys(CATALOG)){
        icons[k]=String(result.icons?.[k]??knownIcon(k)).trim()||knownIcon(k);
        const summary=String(result.summaries?.[k]??knownSummary(k)).trim();
        const rules=String(result.ruleTexts?.[k]??knownRules(k)).trim();
        // Пустой или стандартный текст восстанавливает исходное описание.
        summaries[k]=summary===CATALOG[k].desc?"":summary;
        ruleTexts[k]=rules===defaultRuleText(k)?"":rules;
    }
    const make=k=>builtin(k,{...current.find(e=>e.kind===k),img:icons[k]});
    const entries=[make("harvest"),...result.built.filter(k=>k!=="harvest"&&Object.hasOwn(CATALOG,k)).map(make)];
    for(const i of result.keep){
        const e=extras[Number(i)];
        if(e&&!entries.some(x=>x.macroUuid===e.macroUuid))entries.push({
            ...e,
            img:String(result.extraIcons?.[Number(i)]??e.img??"").trim()||"icons/svg/book.svg",
            summary:String(result.extraSummaries?.[Number(i)]??e.summary??"").trim(),
            desc:String(result.descs?.[Number(i)]??e.desc??"").trim()||"Правила определяются макросом."
        });
    }
    const m=candidates.find(x=>x.uuid===result.extra);
    if(m)entries.push({
        macroUuid:m.uuid,name:m.name,
        img:String(result.newIcon??"").trim()||m.img||"icons/svg/book.svg",
        summary:String(result.extraSummary??"").trim(),
        desc:String(result.extraDesc??"").trim()||"Отдельная способность Некрономикона"
    });
    await b.setFlag("world",BOOK,{...b.getFlag("world",BOOK),entries,icons,summaries,ruleTexts});
    ui.notifications.info("Открытия, иконки и описания сохранены. Изучено: "+entries.length+".");
}
function actorForBook(hint){
    if(hint?.documentName==="Actor")return hint;
    const selected=canvas.tokens?.controlled??[];
    if(selected.length===1)return selected[0].actor;
    if(selected.length>1)return null;
    return game.user.character??null;
}
function sourceForBook(a){
    const same=t=>t?.actor?.uuid===a.uuid;
    const selected=(canvas.tokens?.controlled??[]).filter(same);
    if(selected.length===1)return selected[0];
    const tokens=(canvas.tokens?.placeables??[]).filter(same);
    return tokens.length===1?tokens[0]:null;
}
async function upgradeHarvest(a,b){
    if(!game.user.isGM||!b)return;
    const current=getEntries(b),old=current.find(e=>e.kind==="harvest");
    const legacy=a.items.filter(i=>["action","feat"].includes(i.type)&&i.name.trim()===NAMES.harvest);
    const first=builtin("harvest",old??legacy[0]);
    const entries=[first,...current.filter(e=>e.kind!=="harvest"&&!(e.macroUuid&&e.name===NAMES.harvest))];
    const movable=legacy.filter(i=>i.type==="action"&&!(i.system?.rules?.length)&&!i.flags?.pf2e?.grantedBy);
    const data=b.getFlag("world",BOOK),archive=[...(Array.isArray(data.archive)?data.archive:[])];
    for(const i of movable)if(!archive.some(x=>x._id===i.id))archive.push(i.toObject());
    if(movable.length||JSON.stringify(current)!==JSON.stringify(entries))await b.setFlag("world",BOOK,{...data,entries,archive});
    if(movable.length)await a.deleteEmbeddedDocuments("Item",movable.map(i=>i.id));
}
async function upgradeBooks(){
    const seen=new Set();
    for(const a of [...game.actors,...Array.from(game.scenes).flatMap(s=>Array.from(s.tokens).map(t=>t.actor))]){
        if(!a||seen.has(a.uuid))continue;seen.add(a.uuid);
        const b=bookOf(a);if(b)await upgradeHarvest(a,b);
    }
}
// ===== СПРАВОЧНИК СПОСОБНОСТЕЙ =====
const COMMON=[
    ["Цель","Один другой действующий союзник. Игровые персонажи считаются союзниками; для NPC требуется дружественное отношение."],
    ["Дальность",RANGE+" футов."],
    ["Условия","Только в свой ход в бою. На цели не должно быть другого действующего эксперимента Альхазреда."],
    ["Длительность","До срабатывания или до конца ближайшего хода цели; вне боя — 6 секунд игрового времени."]
];
const DETAILS={
    harvest:[
        ["Цель","Один живой NPC-противник, у которого осталось не более половины максимальных ОЗ."],
        ["Дальность","По настройке RANGE в макросе «Некроэнергия» (по умолчанию 30 футов)."],
        ["Условия","Только в свой ход, не более одного раза за ход. При активации некроэнергия не расходуется. Допустимо применение с нулевым или отрицательным запасом."],
        ["Проверка","Цель совершает спасбросок Стойкости против КС класса Альхазреда."],
        ["Критический провал","Двойной духовный урон (2 × 1d6). При добивании — до +40 некроэнергии."],
        ["Провал","1d6 духовного урона. При добивании — до +20 некроэнергии."],
        ["Успех","Половина от 1d6 духовного урона с округлением вниз. При добивании — до +20 некроэнергии."],
        ["Критический успех","Цель восстанавливает 2d6 ОЗ. Альхазред теряет 20 некроэнергии, если её хватает. Иначе он сам получает урон, равный выброшенному 2d6."],
        ["Поглощение","Энергия начисляется только при добивании и наличии жизненной энергии цели. Уже поглощённую энергию нельзя получить повторно."]
    ],
    flesh:[...COMMON,
        ["Эффект","Следующая успешная атака союзника наносит дополнительно 1d6 духовного урона. При критическом попадании дополнительный урон удваивается."],
        ["Ограничение","Срабатывает на успешный бросок атаки, а не на спасбросок против заклинания. После срабатывания эффект снимается."]
    ],
    ward:[...COMMON,
        ["Эффект","Создаёт запас защиты, равный 1d6 + модификатор Интеллекта Альхазреда (минимум 0). Следующий полученный урон уменьшается на этот запас после расчёта сопротивлений и слабостей."],
        ["Ограничение","Защита одноразовая. Снимается после срабатывания, даже если запас защиты был больше полученного урона."]
    ],
    mind:[...COMMON,
        ["Эффект","+1 бонус обстоятельства к следующему броску атаки, проверке навыка или спасброску."],
        ["Ограничение","Действует на одну соответствующую проверку. Не складывается с другими бонусами обстоятельства."]
    ]
};
const defaultRuleText=k=>(DETAILS[k]??[]).map(([label,description])=>label+": "+description).join("\n");
function displayRules(text){
    return String(text??"").split(/\r?\n/).map(line=>{
        if(!line.trim())return '<p style="height:5px;margin:0"></p>';
        const m=line.match(/^([^:]{1,48}):\s*(.*)$/);
        return '<p style="margin:5px 0;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere">'+
            (m?'<b>'+esc(m[1])+':</b> '+esc(m[2]):esc(line))+'</p>';
    }).join("");
}
function bookTable(entries,reserve,available,data={}){
    if(!entries.length)return "<p>Пока нет изученных способностей.</p>";
    const first=entries.find(available);
    const rows=entries.map(e=>{
        const can=available(e),id=entryId(e),n=e.kind?NAMES[e.kind]:e.name;
        const actions=e.kind==="harvest"?e.actions??1:e.kind?1:"—";
        const cost=e.kind==="harvest"?0:e.kind?COST:"—";
        const short=e.kind?(data.summaries?.[e.kind]||CATALOG[e.kind]?.desc):
            (e.summary||(e.desc?.length>120?e.desc.slice(0,117)+"…":e.desc));
        const text=e.kind?(data.ruleTexts?.[e.kind]||defaultRuleText(e.kind)):
            (e.desc||"Правила и стоимость определяются отдельным макросом.");
        const details=displayRules(text);
        const status=!e.kind?"По макросу":reserve===null?"Нет ресурса":can?(e.kind==="harvest"?"Без расхода":"Хватает"):"Не хватает";
        return '<tr><td style="text-align:center;vertical-align:middle"><input type="radio" name="entry" value="'+esc(id)+'" aria-label="'+esc(n||e.name)+'"'+(can?'':' disabled')+(e===first?' checked':'')+'></td>'
            +'<td><div style="display:flex;gap:8px;align-items:center"><img src="'+esc(e.img||"icons/svg/book.svg")+'" style="width:42px;height:42px;object-fit:contain;flex:0 0 42px;border:0"><div><b>'+esc(n||e.name)+'</b><div style="font-size:.9em;line-height:1.35">'+esc(short||"")+'</div></div></div></td>'
            +'<td style="text-align:center;white-space:nowrap">'+esc(actions)+'</td><td style="text-align:center;white-space:nowrap">'+esc(cost)+'</td>'
            +'<td style="font-size:.85em;text-align:center;line-height:1.25">'+esc(status)+'</td></tr>'
            +'<tr><td colspan="5" style="padding:3px 8px 10px"><details><summary style="cursor:pointer;font-weight:600;padding:5px 0">Читать правила: '+esc(n||e.name)+'</summary><div style="margin:2px 0 0;padding:8px 12px;border-left:2px solid currentColor">'+details+'</div></details></td></tr>';
    }).join("");
    return '<div style="max-height:58vh;overflow:auto"><table style="width:100%;margin:0;border-collapse:collapse;font-size:13px"><thead><tr><th scope="col" style="width:34px">Выбор</th><th scope="col">Открытие</th><th scope="col">Действия</th><th scope="col">НЭ</th><th scope="col">Доступность</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
}

async function openBook(hint){
    const a=actorForBook(hint);
    if(!a||a.type!=="character"||!a.isOwner)return notice("Выберите токен Альхазреда или откройте его чарник.");
    let b=bookOf(a);
    if(!b){
        if(!game.user.isGM)return notice("ГМ ещё не выдал Некрономикон.");
        b=await createBook(a);if(!b)return;
    }
    const entries=getEntries(b),reserve=energy(a);
    const available=e=>!e.kind||(Object.hasOwn(CATALOG,e.kind)&&Number.isFinite(reserve)&&reserve>=(e.kind==="harvest"?MIN:COST));
    const table=bookTable(entries,reserve,available,b.getFlag("world",BOOK)??{});
    const buttons=[{action:"apply",label:"Применить выбранную",disabled:!entries.some(available),callback:(_e,button,dialog)=>{
        const selected=formOf(button,dialog)?.querySelector('input[name="entry"]:checked:not(:disabled)');
        return {apply:selected?.value};
    }}];
    if(game.user.isGM)buttons.push({action:"manage",label:"Управление открытиями"});
    buttons.push({action:"cancel",label:"Закрыть",default:true});
    const choice=await Dialog().wait({
        window:{title:"Некрономикон — "+a.name},
        position:{width:Math.min(760,(globalThis.innerWidth??1024)-32)},
        content:'<p style="margin-bottom:4px"><b>Некроэнергия: '+esc(reserve??"—")+' / '+MAX+'</b> · Изучено: '+entries.length+'</p><p style="margin:0 0 8px">Раскройте «Читать правила» для подробного описания. Для чтения не нужно выбирать цель. Столбец НЭ — стоимость применения.</p>'+table,
        buttons,rejectClose:false
    });
    if(choice==="manage"&&game.user.isGM)return manageBook(b);
    if(!choice?.apply)return;
    const e=getEntries(bookOf(a)).find(e=>entryId(e)===choice.apply);
    if(!e)return notice("Это открытие больше не доступно.");
    if(!available(e))return notice("Недостаточно некроэнергии для применения.");
    const s=sourceForBook(a);
    if(!s)return notice("Выделите токен Альхазреда на текущей сцене.");
    if(e.kind){
        if(!Object.hasOwn(CATALOG,e.kind)||!ability(a,e.kind))return notice("Эксперимент ещё не открыт.");
        const harvest=e.kind==="harvest";
        if(harvest){if(energy(a)===null)return notice("У персонажа нет некроэнергии.");}
        else if((energy(a)??-Infinity)<COST)return notice("Нужно "+COST+" некроэнергии.");
        if(game.user.targets.size!==1)return notice(harvest?"Укажите одного противника клавишей T.":"Укажите одного союзника клавишей T.");
        const t=[...game.user.targets][0];
        if(!t?.actor||t.actor.uuid===a.uuid)return notice("Нельзя применять на себе.");
        const activeGM=game.users.activeGM;
        if(!activeGM)return notice("Нет активного ГМа.");
        const request=harvest?{necroHarvestRequest:{caster:s.document.uuid,target:t.document.uuid}}:{necroCorrectionRequest:{kind:e.kind,caster:s.document.uuid,target:t.document.uuid}};
        return ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:a}),content:"<p>Активация: "+esc(NAMES[e.kind])+".</p>",whisper:[activeGM.id],flags:{world:request}});
    }
    const m=await doc(e.macroUuid);
    if(m?.documentName!=="Macro"||m.type!=="script")return notice("Макрос способности не найден.");
    if(typeof m.canUserExecute==="function"&&!m.canUserExecute(game.user))return notice("У игрока нет прав на макрос этой способности.");
    return m.execute({actor:a,token:s});
}
globalThis.openNecronomicon=async hint=>{try{return await openBook(hint);}catch(e){console.error("Меню Некрономикона:",e);notice("Ошибка Некрономикона. Проверьте F12 → Console.");}};
// Кнопка в строке книги, если текущая версия листа предоставляет data-item-id.
// Ссылка в описании предмета действует и без этого оформления.
function renderBook(app,html){
    const a=app.actor??app.document,b=bookOf(a),root=html?.[0]??html;
    if(!a?.isOwner||!b||!root?.querySelectorAll)return;
    for(const row of root.querySelectorAll("[data-item-id]")){
        if(row.dataset.itemId!==b.id||row.querySelector("[data-necro-book-open]"))continue;
        const name=row.querySelector(".item-name");
        if(!name)continue;
        const btn=document.createElement("button");btn.type="button";btn.dataset.necroBookOpen="true";btn.textContent="Открыть";btn.style.cssText="width:auto;flex:0 0 auto;margin-left:6px;padding:0 8px;";
        btn.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();globalThis.openNecronomicon(a);});
        name.after(btn);
    }
}
on("renderActorSheet",renderBook);
on("renderActorSheetV2",renderBook);

// Укрепление сущности: уменьшение уже рассчитанного урона перед ОЗ/временными ОЗ.
// Системный calculateHealthDelta используется только внутри защищённого applyDamage.
const wards=new WeakMap(),tails=new WeakMap(),used=new Set();
function installWard(){
    const base=CONFIG.Actor?.documentClass?.prototype;
    const find=(p,k)=>{while(p&&!Object.prototype.hasOwnProperty.call(p,k))p=Object.getPrototypeOf(p);return typeof p?.[k]==="function"?p:null;};
    const roots=[base,...(game.actors??[]).map(a=>Object.getPrototypeOf(a))].filter(Boolean);
    let ok=false;
    const patched=(p,k)=>globalThis.necroBookPatches.some(x=>x.proto===p&&x.key===k);
    const patch=(p,key,wrap)=>{if(patched(p,key))return;const original=p[key],wrapper=wrap(original);p[key]=wrapper;globalThis.necroBookPatches.push({proto:p,key,original,wrapper});};
    for(const root of roots){
        const calc=find(root,"calculateHealthDelta"),apply=find(root,"applyDamage");
        if(!calc||!apply) continue;
        ok=true;
        patch(calc,"calculateHealthDelta",original=>function(args,...rest){
            const ctx=wards.get(this);
            if(!ctx||ctx.actual!==null||!Number.isFinite(args?.delta)||args.delta<=0)return original.call(this,args,...rest);
            ctx.actual=Math.min(args.delta,ctx.amount);
            return original.call(this,{...args,delta:args.delta-ctx.actual},...rest);
        });
        patch(apply,"applyDamage",original=>async function(...args){
            if(flag(effect(this))?.kind!=="ward"&&!tails.has(this))return original.apply(this,args);
            const prev=tails.get(this)??Promise.resolve();
            const job=prev.catch(()=>{}).then(async()=>{
                const i=effect(this),s=flag(i);
                if(s?.kind!=="ward"||!usable(i)||used.has(i.uuid)||!this.isOwner)
                    return original.apply(this,args);
                const ctx={amount:Math.max(0,Number(s.amount)||0),actual:null};
                // Помечаем даже если защиту исчерпает удар на 0 после снижения.
                wards.set(this,ctx);
                let result;
                try{result=await original.apply(this,args);}finally{wards.delete(this);}
                if(ctx.actual!==null){
                    used.add(i.uuid);
                    try{if(this.items.get(i.id))await i.delete();}
                    catch(e){console.error("Не удалось удалить исчерпанную защиту",e);ui.notifications.warn("Снимите эффект «Укрепление сущности» вручную.");}
                    try{await post(this,NAMES.ward+": предотвращено "+ctx.actual+" урона.");}catch(e){console.error(e);}
                }
                return result;
            });
            tails.set(this,job);
            try{return await job;}finally{if(tails.get(this)===job)tails.delete(this);}
        });
        break; // PF2e: общий базовый прототип; не оборачиваем дочерние переопределения дважды.
    }
    return ok;
}
const wardReady=installWard();
if(!wardReady&&game.user.isGM) ui.notifications.warn("Некрономикон: автоматическое уменьшение урона недоступно в этой версии PF2e.");
if(!game.user.isGM) return;

// Все запросы GМ проходят через очередь Некроэнергии v13.
// В этой кампании все игровые персонажи (character) считаются союзниками.
// Для NPC учитываем принадлежность, дружественное отношение токена или владение игроком.
function ally(a,v,s,t){
    if(v.type==="character")return true;
    return v.hasPlayerOwner===true||a.isAllyOf?.(v)===true||Number(t.disposition)>0;
}
function combatFor(t){const c=game.combat;return c?.started&&((c.scene?.id??c.scene)===t.parent?.id||(!c.scene&&c.combatants.some(x=>x.tokenId===t.id)))?c:null;}
function durationFor(t){
    const c=combatFor(t),included=c?.combatants.some(x=>x.tokenId===t.id);
    return {combat:included?c.id:null,expires:game.time.worldTime+6};
}
async function applyCorrection(msg,userId,req){
    const p=game.users.get(userId),k=req?.kind;
    const say=text=>post(null,text,[...new Set([userId,game.user.id])]);
    if(!p||k==="harvest"||!Object.hasOwn(NAMES,k)||typeof req.caster!=="string"||typeof req.target!=="string") return;
    const s=await doc(req.caster),t=await doc(req.target),a=s?.actor,v=t?.actor;
    if(s?.documentName!=="Token"||!a)return say("Не удалось найти выбранный токен Альхазреда.");
    if(t?.documentName!=="Token"||!v)return say("Не удалось найти токен цели. Выберите цель через T повторно.");
    if(a.type!=="character")return say("Источник должен быть игровым персонажем.");
    if(!p.isGM&&!a.testUserPermission(p,"OWNER"))return say("У игрока нет прав владельца Альхазреда.");
    if(!["character","npc"].includes(v.type))return say("Цель не является персонажем или NPC.");
    if(a.uuid===v.uuid)return say("Нельзя экспериментировать на себе.");
    if(t.hidden&&!p.isGM)return say("Цель скрыта от игрока.");
    if(dead(a))return say("Альхазред недееспособен: "+a.name+" (ОЗ: "+(hp(a)??"неизвестно")+").");
    if(dead(v))return say("Цель недееспособна: "+v.name+" (ОЗ: "+(hp(v)??"неизвестно")+").");
    if(!ally(a,v,s,t))return say("Цель "+t.name+" не считается дружественным NPC. Установите Friendly в настройках токена.");
    const item=ability(a,k),reserve=energy(a);
    if(!item) return say("Этот эксперимент ещё не открыт.");
    if(reserve===null||reserve<COST) return say("Недостаточно некроэнергии (нужно "+COST+").");
    if(s.parent?.id!==t.parent?.id||!s.object||!t.object)return say("GM должен открыть ту же сцену, что и игрок.");
    const dist=s.object.distanceTo?.(t.object)??canvas.grid.measurePath([s.object.center,t.object.center]).distance;
    if(!Number.isFinite(dist)||dist>RANGE)return say("Цель дальше "+RANGE+" футов.");
    const c=combatFor(s);
    if(c&&c.combatant?.tokenId!==s.id)return say("Эксперимент можно применить только в свой ход.");
    const old=effect(v);
    if(old&&usable(old))return say("На цели уже действует эксперимент Альхазреда.");
    if(old)await old.delete();
    if(k==="ward"&&!wardReady)return say("Укрепление сущности недоступно: GM проверь консоль.");
    if(k==="flesh"&&!DR())return say("Система урона недоступна.");
    let amount=null,roll=null;
    if(k==="ward"){
        const mod=a.system.abilities?.int?.mod;
        if(!Number.isFinite(mod))return say("Не удалось прочитать модификатор Интеллекта.");
        roll=await new Roll("1d6"+(mod>=0?"+":"")+mod).evaluate();amount=Math.max(0,roll.total);
    }
    const desc={flesh:"Следующая успешная атака наносит 1d6 духовного урона дополнительно; при критическом попадании удвоить.",ward:"Следующий полученный урон уменьшается на "+amount+".",mind:"+1 бонус обстоятельства к следующей атаке, проверке навыка или спасброску."};
    const rules=k==="mind"?[{key:"FlatModifier",selector:["attack","saving-throw","skill-check"],type:"circumstance",value:1,removeAfterRoll:true,slug:"necro-correction-mind"}]:[];
    const data={name:NAMES[k],type:"effect",img:item.img,system:{description:{value:"<p>"+desc[k]+"</p>"},duration:{value:-1,unit:"unlimited",expiry:null,sustained:false},tokenIcon:{show:true},rules,level:{value:1},traits:{value:[]}},flags:{world:{[FLAG]:{kind:k,source:a.uuid,target:t.uuid,amount,...durationFor(t)}}}};
    const [created]=await v.createEmbeddedDocuments("Item",[data]);
    if(!created)return say("Не удалось создать эффект; ресурс не потрачен.");
    // Расход положительного запаса. Отрицательный ресурс остаётся недоступным для траты.
    try{
        await a.updateResource(NE,reserve-COST);
        if((a.getFlag("world","necroEnergyDebt")??0)!==0)await a.setFlag("world","necroEnergyDebt",0);
    }catch(e){await created.delete();throw e;}
    if(roll)await show(roll,a,NAMES.ward+" — запас защиты: "+amount);
    await post(a,`${NAMES[k]} → ${t.name}. −${COST} некроэнергии. Осталось ${energy(a)} / ${MAX}.`);
}

// Совершенствование плоти: один успешный бросок атаки, без повторного урона от чата.
async function attack(msg){
    const f=msg.flags?.pf2e??{},c=f.context;
    if(!c||!(["attack-roll","spell-attack-roll","strike-attack-roll"].includes(c.type)))return;
    const d=degree(c.outcome??msg.rolls?.[0]?.degreeOfSuccess??msg.rolls?.[0]?.options?.degreeOfSuccess);
    if(![2,3].includes(d))return;
    const a=actorOf(msg.actor)??actorOf(await doc(f.origin?.actor))??actorOf(await doc(c.origin?.actor));
    const i=effect(a),s=flag(i);
    if(s?.kind!=="flesh"||!usable(i))return;
    const t=tokenOf(await doc(c.target?.token))??tokenOf(await doc(msg.target?.token))??tokenOf(await doc(msg.target));
    if(!t?.actor||t.actor.uuid===a.uuid||!DR()||typeof t.actor.applyDamage!=="function")return;
    // Сначала удаляем эффект, чтобы повторный пакет чата его не использовал.
    await i.delete();
    if(dead(t.actor))return;
    const r=await new (DR())(d===3?"{(2 * 1d6)[spirit]}":"{1d6[spirit]}").evaluate();
    await t.actor.applyDamage({damage:r,token:t,skipIWR:false,rollOptions:new Set(["item:trait:magical"])});
    await show(r,a,NAMES.flesh+" — дополнительный духовный урон");
}
on("createChatMessage",(msg,_,userId)=>{
    if(!gm())return;
    const req=msg.getFlag("world","necroCorrectionRequest");
    if(req)queue(()=>applyCorrection(msg,userId,req));
    else if(msg.flags?.pf2e?.context)queue(()=>attack(msg));
});

// Срок: конец следующего хода цели; вне боя — 6 секунд игрового времени.
async function clearExpired(){
    const seen=new Set();
    for(const a of [...game.actors,...Array.from(game.scenes).flatMap(s=>Array.from(s.tokens).map(t=>t.actor))]){
        if(!a||seen.has(a.uuid))continue;seen.add(a.uuid);
        const i=effect(a);if(i&&(!usable(i)||dead(a)))await i.delete();
    }
}
on("combatTurnChange",(c,p,n)=>{
    if(!gm()||p.round<1||p.turn==null||n.turn==null||n.round<p.round||(n.round===p.round&&n.turn<=p.turn))return;
    const t=c.combatants.get(p.combatantId)?.token??c.scene?.tokens.get(p.tokenId);
    if(t)queue(async()=>{const i=effect(t.actor),s=flag(i);if(s?.combat===c.id&&s.target===t.uuid)await i.delete();});
});
for(const e of ["canvasReady","updateWorldTime","deleteCombat","combatEnd"])on(e,()=>{if(gm())queue(clearExpired);});
if(gm())queue(clearExpired);
// No automatic conversion of existing books or deletion of legacy actor items.

}
