import {GRID,COLS,ROWS,PILLARS,BOSS,CAGES,hpDefault,waves,rage,fresh,activeCount,effects,canActivate,activate,deactivate,expireAfterBoss,rectOverlap,cellDistance} from "./rules.mjs";
import {phaseCue,warningCue,waveCue,inspectionCue,activationCue,bossCue,shortCircuitCue,whirlwindCue,pullCue,defeatCue} from "./narration.mjs";
import {ID,PATH,flags,flag,esc,hp,notify,isArenaCombat,getCombat,makeGMChat,managedConditions} from "../../scripts/core/services.mjs";
import {sceneForBoss,matchesBossDocument} from "../../scripts/core/registry.mjs";
const BOSS_ID="flesh-butcher";
const f=(role,more={})=>flags(role,{bossId:BOSS_ID,...more});
const actorRole=role=>game.actors.find(a=>flag(a,"role")===role&&matchesBossDocument(a,BOSS_ID));
const arena=()=>sceneForBoss(BOSS_ID,canvas?.scene);
const sceneState=s=>foundry.utils.deepClone(flag(s,"state")??fresh());
const save=(s,state)=>s.setFlag(ID,"state",state);
const bossToken=s=>s.tokens.find(t=>flag(t,"role")==="boss"&&matchesBossDocument(t,BOSS_ID));
const {say,gmRollMessage,rolled}=makeGMChat("Зал четырёх оков",BOSS_ID);
const rectangle=t=>({x:t.x/GRID,y:t.y/GRID,w:t.width,h:t.height});
const zoneRect=([x,y])=>({x,y,w:2,h:2});
const occupied=(s,x,y)=>s.tokens.some(t=>rectOverlap(rectangle(t),{x,y,w:1,h:1}));
const liveZombies=s=>s.tokens.filter(t=>flag(t,"role")==="zombie"&&(hp(t.actor)?.value??0)>0);
const formatRound=r=>r>=21?"Катастрофа":r>=18?"Rampage":r>=15?"Критическая ситуация":r>=11?"Нарастание угрозы":r>=6?"Противостояние":"Изучение";
let picked="",checkSkill="crafting";
function strike(name,bonus,damage,type,traits=[],range=null){
  return {name,type:"melee",img:"icons/svg/sword.svg",system:{bonus:{value:bonus},damageRolls:{main:{damage,damageType:type,category:null}},traits:{value:traits},attackEffects:{value:[]},range}};
}
function ability(name,actions,description,kind="action"){
  return {name,type:"action",img:"icons/svg/aura.svg",system:{actionType:{value:kind},actions:{value:kind==="action"?actions:null},description:{value:description},traits:{value:[]}}};
}
function npcData(role,name,level,health,ac,saves,traits,size,speed,items){
  return {name,type:"npc",img:PATH+(role==="boss"?"boss.webp":"zombie.webp"),flags:f(role),
    prototypeToken:{name,actorLink:role==="boss",width:role==="boss"?3:1,height:role==="boss"?3:1,texture:{src:PATH+(role==="boss"?"boss.webp":"zombie.webp")},disposition:-1,bar1:{attribute:"attributes.hp"},displayBars:40,displayName:20,sight:{enabled:false}},
    system:{details:{level:{value:level},alliance:"opposition",languages:{value:[]},publicNotes:role==="boss"?"Огромный скованный конструкт. Электрические оковы ослабляют его.":"Медленный мертвец из подвесной клетки.",privateNotes:role==="boss"?"Крюк 2 действия, вихрь 2 действия, обрушение автоматически. Действия контролирует мастер.":"Навсегда замедлен 1; без реакций. Первый ход в раунде после появления."},traits:{value:traits,size:{value:size},rarity:"unique"},abilities:{str:{mod:role==="boss"?5:3},dex:{mod:role==="boss"?0:-2},con:{mod:role==="boss"?5:2},int:{mod:-4},wis:{mod:0},cha:{mod:-2}},perception:{mod:role==="boss"?8:0,details:"",senses:[]},skills:{athletics:{base:role==="boss"?12:7}},attributes:{hp:{max:health,value:health,temp:0,details:""},ac:{value:ac,details:""},speed:{value:speed,otherSpeeds:[]},immunities:(role==="boss"?["bleed","disease","poison"]:["bleed","disease","poison","mental","death-effects"]).map(type=>({type,exceptions:[]})),weaknesses:role==="boss"?[]:[{type:"slashing",value:5,exceptions:[]},{type:"vitality",value:5,exceptions:[]}]},saves:{fortitude:{value:saves[0]},reflex:{value:saves[1]},will:{value:saves[2]}}},items};
}
async function makeActors(){
  let boss=actorRole("bossActor");
  if(!boss){
    const data=npcData("boss","Скованный Мясник",3,hpDefault,17,[11,5,7],["construct"],"huge",0,[
      strike("Сокрушительный кулак",11,"1d8+4","bludgeoning",["reach-10"]),
      strike("Крюк мясника (2 действия)",10,"1d6+3","piercing",["brutal"],{max:70,increment:null}),
      ability("Крюк мясника",2,"<p>Атака крюком из раздела атак. При попадании притяните цель на 20 фт., при критическом — 30 фт. Ярость добавляет 5 фт. Учитывайте укрытие и MAP. Используйте кнопку «Притянуть» на панели мастера.</p>"),
      ability("Вихрь цепей",2,"<p>Со 2-й фазы (с раунда 6). Все прочие существа в 10 фт. от босса: базовый Рефлекс КС 16; 1d6+3 дробящего, +2 при ярости 3.</p>"),
      ability("Короткое замыкание",1,"<p>Отключите одну активную колонну: базовый Рефлекс КС 15 в радиусе 5 фт., 1d6 электричеством. Механизм уходит на перезарядку. Панель мастера отмечает цели.</p>"),
      ability("Пир мертвецов",0,"<p>Пассивная механика арены: клетки обрушиваются в начале раунда; количество растёт. Предупреждение за раунд. Каждый новый мертвец входит в инициативу в следующем раунде.</p>","passive")
    ]);data.flags=f("bossActor");boss=await Actor.create(data);
  }
  let zombie=actorRole("zombieActor");
  if(!zombie){
    const data=npcData("zombie","Прогнивший заключённый",-1,15,12,[6,0,2],["undead","mindless","zombie"],"med",20,[
      strike("Гнилой кулак",6,"1d6+2","bludgeoning"),
      ability("Медленный мертвец",0,"<p>Постоянно замедлен 1, не использует реакции. Атакует ближайшее живое существо.</p>","passive")
    ]);data.flags=f("zombieActor");data.system.traits.rarity="common";zombie=await Actor.create(data);await managedConditions(zombie,{slowed:1});
  }
  return {boss,zombie};
}
async function tokenFor(actor,role,x,y,extra={}){
  const data=await actor.getTokenDocument({x:x*GRID,y:y*GRID,actorLink:role==="boss",width:role==="boss"?3:1,height:role==="boss"?3:1,disposition:-1,flags:f(role,extra)});
  const source=data.toObject();delete source._id;return source;
}
function wall(x1,y1,x2,y2){return {c:[x1*GRID,y1*GRID,x2*GRID,y2*GRID],move:20,sight:20,light:20,sound:20};}
async function createArena(s=arena()){
  if(game.system.id!=="pf2e")throw Error("Модуль рассчитан на Pathfinder 2e.");
  const {boss}=await makeActors();
  if(!s){
    s=await Scene.create({name:"Зал четырёх оков",width:COLS*GRID,height:ROWS*GRID,padding:0,background:{src:PATH+"arena.webp"},grid:{type:1,size:GRID,distance:5,units:"ft",alpha:0.25,color:"#d1c6b0",diagonals:4},tokenVision:false,fog:{exploration:false},navigation:true,flags:f("arena",{state:fresh()})});
    const walls=[wall(0,0,COLS,0),wall(COLS,0,COLS,ROWS),wall(COLS,ROWS,0,ROWS),wall(0,ROWS,0,0)];
    for(const [x,y] of PILLARS)walls.push(wall(x,y,x+2,y),wall(x+2,y,x+2,y+2),wall(x+2,y+2,x,y+2),wall(x,y+2,x,y));
    await s.createEmbeddedDocuments("Wall",walls);
  }
  if(!bossToken(s))await s.createEmbeddedDocuments("Token",[await tokenFor(boss,"boss",...BOSS)]);
  await s.view();notify("Арена открыта. Перетащите семерых героев в нижнюю часть зала.");return s;
}
async function syncChainTiles(s,state){
  const existing=s.tiles.filter(t=>flag(t,"role")==="liveChain");
  const remove=existing.filter(t=>!state.columns[flag(t,"column")]?.activeUntil).map(t=>t.id);
  if(remove.length)await s.deleteEmbeddedDocuments("Tile",remove);
  const added=state.columns.flatMap((col,i)=>col.activeUntil&&!existing.some(t=>flag(t,"column")===i)?[{x:0,y:0,width:COLS*GRID,height:ROWS*GRID,texture:{src:PATH+"chain-"+i+".webp"},locked:true,sort:5,flags:f("liveChain",{column:i})}]:[]);
  if(added.length)await s.createEmbeddedDocuments("Tile",added);
}
async function syncBoss(s,state,{force=false}={}){
  const a=bossToken(s)?.actor;if(!a)return;
  await syncChainTiles(s,state);
  const e=effects(state);
  const desired={};if(e.offGuard)desired["off-guard"]=0;if(e.enfeebled)desired.enfeebled=e.enfeebled;if(e.slowed)desired.slowed=e.slowed;if(e.stunned)desired.stunned=e.stunned;
  const key=JSON.stringify(desired);
  if(force||state.signature!==key){await managedConditions(a,desired);state.signature=key;}
  const weakness=(a._source.system.attributes.weaknesses??[]).filter(w=>w.type!=="all-damage");
  if(e.weakness)weakness.push({type:"all-damage",value:e.weakness,exceptions:[]});
  if(JSON.stringify(a._source.system.attributes.weaknesses)!==JSON.stringify(weakness))await a.update({"system.attributes.weaknesses":weakness});
  const fist=a.items.find(i=>i.type==="melee"&&i.name.startsWith("Сокрушительный"));
  const hook=a.items.find(i=>i.type==="melee"&&i.name.startsWith("Крюк мясника"));
  const updates=[];
  if(fist){const damage="1d8+"+(4+e.damageBonus);if(fist._source.system.damageRolls?.main?.damage!==damage||!fist._source.system.traits.value.includes("reach-"+e.reach))updates.push({_id:fist.id,"system.traits.value":["reach-"+e.reach],"system.damageRolls.main.damage":damage});}
  if(hook){const damage="1d6+"+(3+e.damageBonus);if(hook._source.system.damageRolls?.main?.damage!==damage)updates.push({_id:hook.id,"system.damageRolls.main.damage":damage});}
  if(updates.length)await a.updateEmbeddedDocuments("Item",updates);
  await save(s,state);
}
async function prepareCombat(s=arena()){
  if(!s)throw Error("Сначала создайте арену.");
  if(canvas.scene?.id!==s.id)await s.view();
  const heroes=s.tokens.filter(t=>t.actor?.type==="character");
  if(!heroes.length)throw Error("Перетащите персонажей в сцену.");
  let c=getCombat(s);
  if(!c)c=await Combat.create({scene:s.id,active:true});
  if(c.started||c.round>0)throw Error("Бой уже запущен.");
  const ts=[bossToken(s),...heroes].filter(Boolean).filter(t=>!c.combatants.some(x=>x.tokenId===t.id));
  if(ts.length)await c.createEmbeddedDocuments("Combatant",ts.map(t=>({tokenId:t.id,actorId:t.actorId,sceneId:s.id,hidden:t.hidden})));
  notify("Участники добавлены. Бросьте инициативу и нажмите «Начать бой» в стандартном трекере.");
}
function chooseZones(s,state,round){
  const n=waves(round),result=[];
  // Unpredictable choice, with a preference for unused positions and living heroes nearby.
  const available=CAGES.map((xy,i)=>({xy,i,random:Math.random()})).sort((a,b)=>a.random-b.random);
  for(let i=0;i<n;i++){const z=available[i%available.length];result.push({x:z.xy[0],y:z.xy[1],idx:i,round});}
  return result;
}
async function clearWarnings(s){
  const ids=s.tiles.filter(t=>flag(t,"role")==="warning").map(t=>t.id);
  if(ids.length)await s.deleteEmbeddedDocuments("Tile",ids);
}
async function markWarnings(s,state,forRound){
  await clearWarnings(s);
  state.pending=chooseZones(s,state,forRound);
  await save(s,state);
  const unique=[...new Map(state.pending.map(z=>[z.x+","+z.y,z])).values()];
  if(unique.length){
    await s.createEmbeddedDocuments("Tile",unique.map(z=>({x:z.x*GRID,y:z.y*GRID,width:2*GRID,height:2*GRID,texture:{src:PATH+"warning.webp"},alpha:.8,locked:true,sort:100,flags:f("warning",{round:forRound})})));
    await say("Предстоящая волна",`В начале раунда ${forRound} упадёт клеток: <b>${state.pending.length}</b>. Красные области — зоны падения. Покиньте их или приготовьтесь к спасброску.`,warningCue(forRound));
  }
}
async function addWaitingToCombat(s,c,round){
  const waiting=liveZombies(s).filter(t=>flag(t,"spawnRound")<round&&!c.combatants.some(x=>x.tokenId===t.id));
  if(!waiting.length)return;
  // Same initiative for all minions; once added their first normal turn is this round.
  const initiatives=c.combatants.map(x=>Number(x.initiative)).filter(Number.isFinite);
  const base=(initiatives.length?Math.min(...initiatives):0)-1;
  await c.createEmbeddedDocuments("Combatant",waiting.map(t=>({tokenId:t.id,actorId:t.actorId,sceneId:s.id,initiative:base})));
}
async function cageFall(s,z,round){
  const area={x:z.x,y:z.y,w:2,h:2};
  const names=s.tokens.filter(t=>hp(t.actor)?.value>0&&rectOverlap(rectangle(t),area)).map(t=>esc(t.name));
  const result=await rolled("1d6","Падение клетки: базовый Рефлекс КС 15, дробящий");
  if(names.length)await say("Клетка падает",`Цели: ${names.join(", ")}. Базовый Рефлекс КС 15 против ${result} дробящего. GM проводит спасброски и применяет урон штатными средствами PF2e.`);
  const old=s.tiles.filter(t=>flag(t,"role")==="rubble"&&t.x===z.x*GRID&&t.y===z.y*GRID).map(t=>t.id);
  if(old.length)await s.deleteEmbeddedDocuments("Tile",old);
  await s.createEmbeddedDocuments("Tile",[{x:z.x*GRID,y:z.y*GRID,width:2*GRID,height:2*GRID,texture:{src:PATH+"rubble.webp"},alpha:.8,locked:true,sort:10,flags:f("rubble",{round})}]);
  if(s.tokens.some(t=>flag(t,"role")==="zombie"&&flag(t,"spawnRound")===round&&flag(t,"spawnIndex")===z.idx))return;
  const zombie=actorRole("zombieActor");if(!zombie)throw Error("Актёр заключённого отсутствует.");
  let pos=null;
  for(let radius=0;radius<=Math.max(COLS,ROWS)&&!pos;radius++){
    for(let y=z.y-radius;y<=z.y+1+radius&&!pos;y++)for(let x=z.x-radius;x<=z.x+1+radius&&!pos;x++){
      if(x<0||y<0||x>=COLS||y>=ROWS||occupied(s,x,y)||PILLARS.some(p=>rectOverlap(zoneRect(p),{x,y,w:1,h:1})))continue;
      pos=[x,y];
    }
  }
  if(!pos){await say("Арена переполнена","Новый заключённый не смог выбраться на поле: свободных клеток нет.");return;}
  await s.createEmbeddedDocuments("Token",[await tokenFor(zombie,"zombie",...pos,{spawnRound:round,spawnIndex:z.idx})]);
}
async function runRound(s,c,state,r){
  if(state.defeated)return;
  state.lastRound=r;
  await addWaitingToCombat(s,c,r);
  let falling=state.pending.filter(z=>z.round===r);
  // In case GM skipped a round or restored a save, reconstruct missing scheduled cages.
  if(!falling.length&&waves(r))falling=chooseZones(s,state,r);
  await clearWarnings(s);
  if(r===1||[6,11,15,16,18,21].includes(r))await say("Раунд "+r,`<b>${formatRound(r)}</b>. Ярость: ${rage(r)}. Клеток в этом раунде: ${waves(r)}.`,phaseCue(r));
  for(const z of falling)await cageFall(s,z,r);
  if(falling.length)await say("Пир мертвецов",`Новых заключённых: ${falling.length}. Они получают первый ход со следующего раунда. Живых на поле: ${liveZombies(s).length}.`,waveCue(r));
  await markWarnings(s,state,r+1);
  await syncBoss(s,state);
}
async function stopIfDead(s,state){
  const b=bossToken(s)?.actor;if(!b||hp(b)?.value===undefined)return false;
  if(hp(b).value>0)return false;
  if(!state.defeated){
    state.defeated=true;state.pending=[];state.overloadUntil=0;state.columns.forEach(col=>col.activeUntil=0);
    await clearWarnings(s);await syncBoss(s,state,{force:true});
    await say("Скованный Мясник повержен","Поток клеток прекратился. Оставшиеся мертвецы остаются на поле, пока группа их не уничтожит.",defeatCue());
  }
  return true;
}
async function onCombat(c,s=arena()){
  if(!s||!matchesBossDocument(s,BOSS_ID)||!isArenaCombat(c,s)||!c.round||!c.combatants.some(x=>x.tokenId===bossToken(s)?.id))return;
  let state=sceneState(s);
  if(state.combatId&&state.combatId!==c.id){notify("Это новый бой в старой арене. Сначала сбросьте арену через панель.","warn");return;}
  if(await stopIfDead(s,state))return;
  state.combatId=c.id;
  const current=c.combatant,turnKey=c.round+":"+(current?.id??"none"),isBoss=current?.tokenId===bossToken(s)?.id;
  if(state.turnKey!==turnKey){
    if(state.wasBoss)expireAfterBoss(state,c.round-(state.lastRound<c.round?1:0));
    if(isBoss){state.bossTurns++;state.acted=false;}
    state.turnKey=turnKey;state.wasBoss=isBoss;
    await save(s,state);
  }
  if(c.round>state.lastRound){
    if(c.round-state.lastRound>5){notify("Большой скачок раундов: предыдущие пропущенные волны не восстанавливаются.","warn");await runRound(s,c,state,c.round);}
    else for(let r=state.lastRound+1;r<=c.round;r++)await runRound(s,c,state,r);
  } else await syncBoss(s,state);
  if(isBoss&&state.turnKey===turnKey&&!state.acted){
    state.acted=true;await save(s,state);
    const e=effects(state);
    await say("Ход Мясника",`Доступно действий: <b>${e.actions}</b>. Кулак ${e.reach} фт.; притягивание ${e.pull}/${e.criticalPull} фт.; активных оков ${e.count}/4.`,bossCue(e.count,e.full,state.lastRound));
  }
}
function selectedHero(s){
  const t=s.tokens.get(picked)??canvas.tokens?.controlled?.find(t=>t.actor?.type==="character")?.document;
  if(!t||t.parent.id!==s.id||t.actor?.type!=="character")throw Error("Выберите героя из списка панели.");
  return t;
}
function nearPillar(t,i){
  return cellDistance(rectangle(t),zoneRect(PILLARS[i]))<=5;
}
function skillModifier(actor,slug){
  if(slug==="perception")return actor.perception?.mod??actor.perception?.check?.mod??actor.system.perception?.mod;
  const stat=actor.skills?.[slug]??actor.getStatistic?.(slug);
  return stat?.mod??stat?.check?.mod??stat?.check?.modifier??stat?.modifier??stat?.totalModifier;
}
async function inspect(i,manual=false,s=arena()){
  const state=sceneState(s),t=selectedHero(s);
  if(!nearPillar(t,i))throw Error("Герой должен находиться рядом с колонной (5 фт.).");
  if(state.columns[i].known)return;
  const dc=({crafting:15,thievery:15,arcana:16,perception:17})[checkSkill];
  let success=manual,critical=false;
  if(!manual){
    const mod=skillModifier(t.actor,checkSkill);
    if(!Number.isFinite(mod))throw Error("Модификатор навыка недоступен. Бросьте штатную проверку и отметьте успех вручную.");
    let roll=await new Roll("1d20"+(mod>=0?"+":"")+mod).evaluate();await gmRollMessage(roll,{speaker:{alias:t.name},flavor:"Исследование колонны "+(i+1)+" — КС "+dc});
    const natural=roll.dice?.[0]?.total??0;let degree=roll.total>=dc+10?3:roll.total>=dc?2:roll.total<=dc-10?0:1;
    if(natural===20)degree=Math.min(3,degree+1);if(natural===1)degree=Math.max(0,degree-1);
    success=degree>=2;critical=degree===3;
  }
  if(success){state.columns[i].known=true;await save(s,state);await say("Механизм изучен",esc(t.name)+" понимает, как электричество проходит через "+(i+1)+"-ю цепь."+(critical?" Критический успех: синхронизация всех четырёх колонн вызывает полное усмирение.":""),inspectionCue(true,critical,checkSkill));}
  else await say("Исследование не удалось",esc(t.name)+" пока не разобрался в механизме.",inspectionCue(false,false,checkSkill));
}
async function activateColumn(i,s=arena()){
  const state=sceneState(s),t=selectedHero(s),a=bossToken(s)?.actor,c=getCombat(s);
  if(!c?.started||c.round<1)throw Error("Активация доступна после начала боя.");
  if(!nearPillar(t,i))throw Error("Герой должен находиться в 5 фт. от колонны.");
  if(!canActivate(state,i,c.round))throw Error("Колонну нельзя активировать.");
  const before=effects(state);
  activate(state,i,c.round);
  await save(s,state);
  // This scripted damage affects only the module's boss; no generic PC HP modifications.
  const amount=await rolled("2d6"+(before.weakness?"+3":""),"Разряд колонны "+(i+1)+" — электричество");
  const h=hp(a);const temp=h.temp??0;
  await a.update({"system.attributes.hp.temp":Math.max(0,temp-amount),"system.attributes.hp.value":Math.max(0,h.value-Math.max(0,amount-temp))});
  await syncBoss(s,state);
  await say("Оковы под напряжением",esc(t.name)+` активировал колонну ${i+1}. Электрический урон: ${amount}. Активно: ${activeCount(state)}/4.`+(state.overloadUntil?" <b>Полное усмирение!</b>":""),activationCue(activeCount(state),Boolean(state.overloadUntil)));
  await stopIfDead(s,state);
}
async function shortCircuit(i,s=arena()){
  const state=sceneState(s),c=getCombat(s);
  if(!state.columns[i].activeUntil)throw Error("Цепь не активна.");
  const p=zoneRect(PILLARS[i]);
  const names=s.tokens.filter(t=>hp(t.actor)?.value>0&&flag(t,"role")!=="boss"&&cellDistance(rectangle(t),p)<=5).map(t=>esc(t.name));
  deactivate(state,i,c?.round??state.lastRound);
  await syncBoss(s,state);
  const amount=await rolled("1d6","Короткое замыкание — электричество");
  await say("Короткое замыкание",`Колонна ${i+1} отключена. Базовый Рефлекс КС 15 против ${amount} электричеством. Цели: ${names.join(", ")||"нет"}. GM применяет урон.`,shortCircuitCue());
}
async function whirlwind(s=arena()){
  const state=sceneState(s),b=bossToken(s);
  if(state.lastRound<6)throw Error("Вихрь открывается с 6-го раунда.");
  const names=s.tokens.filter(t=>t.id!==b.id&&hp(t.actor)?.value>0&&cellDistance(rectangle(t),rectangle(b))<=10).map(t=>esc(t.name));
  const amount=await rolled("1d6+"+(3+effects(state).damageBonus),"Вихрь цепей — дробящий");
  await say("Вихрь цепей",`Базовый Рефлекс КС 16 против ${amount} дробящего. Цели: ${names.join(", ")||"нет"}. GM применяет урон.`,whirlwindCue());
}
async function pull(critical,s=arena()){
  const state=sceneState(s),b=bossToken(s),t=selectedHero(s),e=effects(state);
  if(canvas.scene?.id!==s.id)throw Error("Откройте арену.");
  if(cellDistance(rectangle(t),rectangle(b))>70)throw Error("Цель за пределами дальности крюка.");
  const max=critical?e.criticalPull:e.pull;
  const start=rectangle(t),br=rectangle(b);
  let pos={...start},spent=0,stepsDiagonal=0;
  // Follow the closest direct grid line. Never route around a pillar or through other tokens.
  for(let i=0;i<30&&spent<max;i++){
    const cx=pos.x+(pos.w-1)/2,cy=pos.y+(pos.h-1)/2;
    const targetX=Math.max(br.x,Math.min(cx,br.x+br.w-1)),targetY=Math.max(br.y,Math.min(cy,br.y+br.h-1));
    const dx=Math.sign(targetX-cx),dy=Math.sign(targetY-cy);if(!dx&&!dy)break;
    const next={...pos,x:pos.x+dx,y:pos.y+dy};const diagonal=dx&&dy;const cost=diagonal?(stepsDiagonal%2?10:5):5;
    if(spent+cost>max||next.x<0||next.y<0||next.x+next.w>COLS||next.y+next.h>ROWS||PILLARS.some(p=>rectOverlap(zoneRect(p),next))||s.tokens.some(other=>other.id!==t.id&&rectOverlap(rectangle(other),next)))break;
    // Do not cross wall corners on a diagonal.
    if(dx&&dy&&PILLARS.some(p=>rectOverlap(zoneRect(p),{...pos,x:pos.x+dx})||rectOverlap(zoneRect(p),{...pos,y:pos.y+dy})))break;
    pos=next;spent+=cost;if(diagonal)stepsDiagonal++;
  }
  if(spent)await t.update({x:pos.x*GRID,y:pos.y*GRID});
  await say("Крюк мясника",esc(t.name)+` притянут на ${spent} фт. После штатного попадания/критического попадания; препятствия ограничивают движение.`,pullCue(spent,critical));
}
async function removeDead(s=arena()){
  const ids=s.tokens.filter(t=>flag(t,"role")==="zombie"&&hp(t.actor)?.value===0).map(t=>t.id);if(ids.length)await s.deleteEmbeddedDocuments("Token",ids);
  notify("Убрано мёртвых заключённых: "+ids.length);
}
async function reset(s=arena()){
  if(!s)return;
  if(!window.confirm("Сбросить только этот бой? Зомби, клетки и состояние боя будут удалены; герои и записанная победа останутся без изменений."))return;
  const c=getCombat(s);if(c&&isArenaCombat(c,s))await c.delete();
  const tok=s.tokens.filter(t=>flag(t,"role")==="zombie").map(t=>t.id);if(tok.length)await s.deleteEmbeddedDocuments("Token",tok);
  const tiles=s.tiles.filter(t=>["rubble","warning","liveChain"].includes(flag(t,"role"))).map(t=>t.id);if(tiles.length)await s.deleteEmbeddedDocuments("Tile",tiles);
  const b=bossToken(s);const a=b?.actor;if(a){await a.update({"system.attributes.hp.value":hp(a).max,"system.attributes.hp.temp":0});await b.update({x:BOSS[0]*GRID,y:BOSS[1]*GRID});}
  const state=fresh();await save(s,state);await syncBoss(s,state,{force:true});notify("Бой сброшен. HP персонажей не изменено.");
}
function render(s,btn){
  const state=s?sceneState(s):fresh(),e=effects(state),b=s?bossToken(s):null,h=hp(b?.actor),c=s?getCombat(s):null,r=c?.round??state.lastRound,heroes=s?.tokens.filter(t=>t.actor?.type==="character")??[];
  if(!heroes.some(t=>t.id===picked))picked=heroes[0]?.id??"";
  const skills={crafting:"Ремесло",thievery:"Воровство",arcana:"Аркана",perception:"Восприятие"};
  return `    ${!s?'<p class="fm-small">Создаётся отдельная сцена, два NPC и токен босса. Перетащите героев на арену и начните бой обычным трекером.</p>':`
    <div class="fm-row"><div class="fm-stat"><b>Раунд ${r||0}</b><br>${formatRound(r||1)}</div><div class="fm-stat"><b>Ярость ${rage(r||1)}</b><br>${e.full?"Подавлена":"Действий босса: "+e.actions}</div><div class="fm-stat"><b>${liveZombies(s).length} мертвецов</b><br>След. волна: ${state.pending.length||waves((r||0)+1)}</div></div>
    <p>HP босса: <b>${h?.value??"?"}/${h?.max??"?"}</b> • КБ: ${b?.actor?.system?.attributes?.ac?.value??"?"} ${state.defeated?" • ПОВЕРЖЕН":""}</p>
    <div class="fm-hp"><span style="width:${h?.max?100*h.value/h.max:0}%"></span></div>
    <h3>Электрические оковы • ${e.count}/4</h3>
    <div class="fm-row"><label>Герой <select id="fm-hero">${heroes.map(t=>`<option value="${t.id}" ${t.id===picked?"selected":""}>${esc(t.name)}</option>`).join("")}</select></label><label>Навык <select id="fm-skill">${Object.entries(skills).map(([v,k])=>`<option value="${v}" ${v===checkSkill?"selected":""}>${k}</option>`).join("")}</select></label></div>
    <div class="fm-cols">${state.columns.map((col,i)=>`<div class="fm-col ${col.activeUntil?"on":""}"><b>Колонна ${i+1}</b><p>${!col.known?"Не изучена":col.activeUntil?"Под напряжением":r<col.readyRound?"Перезарядка до раунда "+col.readyRound:"Готова"}</p><div class="fm-row">${!col.known?btn("inspect","Осмотр ◆",{i,disabled:!heroes.length})+btn("known","Успех вручную",{i,disabled:!heroes.length}):col.activeUntil?btn("short","Замыкание ◆",{i}):btn("activate","Разряд ◆◆",{i,cls:"fm-blue",disabled:!c?.round||!canActivate(state,i,r)})}</div></div>`).join("")}</div>
    <p class="fm-small">${e.offGuard?"Off-guard. ":""}${e.enfeebled?"Enfeebled 2. ":""}${e.slowed?"Slowed 1. ":""}${e.stunned?"Stunned 2. ":""}${e.weakness?"Слабость 3 ко всему урону. ":""}Герой должен стоять в 5 фт. от колонны. Расход действий проверяет GM.</p>
    <h3>Действия босса</h3><div class="fm-row">${btn("pull","Притянуть "+e.pull+" фт.")}${btn("critpull","Крит. "+e.criticalPull+" фт.")}${btn("whirl","Вихрь ◆◆",{disabled:r<6})}</div>
    <p class="fm-small">Кулак и крюк: броски на листе NPC. Кнопки притягивания — после подтверждённого попадания по выбранному герою. Клетки и вихрь выводят список целей и урон в чат, спасброски/урон по героям разрешает GM. Пересечение активной цепи: 1d4 электричеством, не чаще раза за раунд (вручную). Обломки — трудная местность (вручную).</p>
    <div class="fm-row">${btn("remove","Убрать погибших")}${btn("reset","Сбросить бой")}</div>
    `}`;
}
const actions={
  inspect:(s,i)=>inspect(i,false,s),known:(s,i)=>inspect(i,true,s),
  activate:(s,i)=>activateColumn(i,s),short:(s,i)=>shortCircuit(i,s),
  whirl:s=>whirlwind(s),pull:s=>pull(false,s),critpull:s=>pull(true,s),
  remove:removeDead,reset
};
export const controller={
  id:BOSS_ID,title:"Скованный Мясник",arenaName:"Зал четырёх оков",
  createArena,prepareCombat,onCombat,render,actions,
  onChange(id,value){if(id==="fm-hero")picked=value;if(id==="fm-skill")checkSkill=value;},
  async onActorUpdate(a,s){if(bossToken(s)?.actor?.id===a.id&&hp(a)?.value===0&&!sceneState(s).defeated)await stopIfDead(s,sceneState(s));},
  preUpdateToken(t,changes){if(flag(t,"role")==="boss"&&(changes.x!==undefined||changes.y!==undefined)&&!game.user.isGM){notify("Мясник прикован.","warn");return false;}},
  status(s){const state=sceneState(s),c=getCombat(s);return state.defeated?"defeated":c?.round>0?"active":"ready";},
  completion(s){const state=sceneState(s);return state.defeated?{round:state.lastRound,combatId:state.combatId??null}:null;}
};
export {createArena,onCombat,activateColumn,shortCircuit,inspect,reset,prepareCombat,syncBoss,stopIfDead};
