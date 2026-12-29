export const gmRecipients=()=>game.users.filter(u=>u.isGM).map(u=>u.id);
export async function privateRoll(roll,metadata){
  const data=await roll.toMessage(metadata,{create:false});
  return ChatMessage.create({...data,whisper:gmRecipients(),blind:false});
}
