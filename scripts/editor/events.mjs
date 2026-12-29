import {gm,esc,makeGMChat} from "../core/services.mjs";
import {CATEGORIES,SKILLS,normalizeEvent} from "./model.mjs";
const chat=makeGMChat("Ролка-рогалик — события","campaign-events");
const nl=s=>esc(s).replace(/\n/g,"<br>");
export function checkLabel(event){
  return event.skill==="none"?"Без проверки":SKILLS[event.skill]+" · КС "+event.dc;
}
export async function publishEvent(raw){
  if(!gm())throw Error("Разыгрывать события может только активный GM.");
  const e=normalizeEvent(raw);
  if(!e.enabled)throw Error("Событие отключено.");
  const body='<p><b>'+esc(CATEGORIES[e.category])+'</b> · '+esc(checkLabel(e))+'</p>'+
    (e.success?'<p><b>Успех:</b> '+nl(e.success)+'</p>':"")+
    (e.failure?'<p><b>Провал:</b> '+nl(e.failure)+'</p>':"")+
    '<p>Проверку и последствия применяет GM вручную.</p>';
  return chat.say(e.title,body,{narration:e.description,hint:e.hint});
}
