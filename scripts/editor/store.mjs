import {ID,flags,flag,gm} from "../core/services.mjs";
import {defaultContent,normalizeContent,clone} from "./model.mjs";
// Private JournalEntry rather than a world setting containing GM secrets.
const ROLE="campaignContent",KEY="content";
function requireGM(write=false){
  if(!game.user?.isGM||(write&&!gm()))throw Error(write?"Сохранять контент может только активный GM.":"Редактор доступен только GM.");
}
function journal(){
  const found=game.journal.filter(j=>flag(j,"role")===ROLE);
  if(found.length>1)throw Error("Обнаружены две базы редактора. Не удаляйте их без резервной копии; требуется восстановление вручную.");
  const j=found[0];if(!j)return null;
  // Do not display or modify the database if somebody has shared it.
  const ownership=j.ownership??{};
  if(ownership.default!==0||Object.entries(ownership).some(([id,level])=>id!=="default"&&Number(level)>0&&!game.users.find(u=>u.id===id)?.isGM))
    throw Error("База редактора открыта другим пользователям. В Journal → Configure Ownership установите для всех игроков None.");
  return j;
}
export function loadContent(){
  requireGM();const j=journal();
  if(!j)return defaultContent();
  const data=flag(j,KEY);if(data==null)throw Error("База редактора повреждена: данные не найдены.");
  return normalizeContent(data);
}
let writeQueue=Promise.resolve();
export function saveContent(content,expectedRevision){
  // Serialize writes from this client, then compare live revisions.
  const incoming=normalizeContent(content);
  const operation=writeQueue.then(async()=>{
    requireGM(true);
    const j=journal(),current=j?loadContent():defaultContent();
    if(current.revision!==expectedRevision)throw Error("Данные изменились после открытия редактора. Сохраните черновик отдельно и нажмите «Обновить».");
    const next=normalizeContent({...incoming,revision:current.revision+1});
    if(j){
      await j.setFlag(ID,KEY,next);
    }else{
      const cls=globalThis.JournalEntry??globalThis.foundry?.documents?.JournalEntry;
      if(!cls?.create)throw Error("Foundry JournalEntry API недоступен.");
      const created=await cls.create({name:"Ролка-рогалик — база редактора (GM)",ownership:{default:0},pages:[],flags:flags(ROLE,{[KEY]:next})});
      if(!created)throw Error("Не удалось создать базу редактора.");
    }
    return clone(next);
  });
  writeQueue=operation.catch(()=>{});
  return operation;
}
