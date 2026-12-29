// Movable, collapsible control panel for the active GM. Preferences are per browser/world/user.
export function clampPanelPosition(x,y,width,height,viewportWidth,viewportHeight,margin=8){
  const limitX=Math.max(0,viewportWidth-width),limitY=Math.max(0,viewportHeight-height);
  const minX=Math.min(margin,limitX/2),maxX=Math.max(minX,limitX-margin);
  const minY=Math.min(margin,limitY/2),maxY=Math.max(minY,limitY-margin);
  const safe=(n,d)=>Number.isFinite(n)?n:d;
  return {x:Math.min(maxX,Math.max(minX,safe(x,minX))),y:Math.min(maxY,Math.max(minY,safe(y,minY)))};
}
export function attachPanelMotion(root,storageKey){
  let loaded={};
  try{loaded=JSON.parse(window.localStorage.getItem(storageKey)??"{}")??{};}catch{}
  const state={x:Number.isFinite(loaded.x)?loaded.x:null,y:Number.isFinite(loaded.y)?loaded.y:null,collapsed:loaded.collapsed===true};
  let drag=null;
  function save(){
    try{window.localStorage.setItem(storageKey,JSON.stringify(state));}catch{}
  }
  function place(x,y){
    const rect=root.getBoundingClientRect();
    const p=clampPanelPosition(x,y,rect.width,rect.height,window.innerWidth,window.innerHeight);
    state.x=p.x;state.y=p.y;
    root.style.left=p.x+"px";root.style.top=p.y+"px";root.style.right="auto";
  }
  function layout(){
    root.classList.toggle("fm-collapsed",state.collapsed);
    const body=root.querySelector(".fm-body");if(body)body.hidden=state.collapsed;
    const rect=root.getBoundingClientRect();
    place(state.x??rect.left,state.y??rect.top);
  }
  function toggle(){state.collapsed=!state.collapsed;layout();save();return state.collapsed;}
  function start(ev){
    if(ev.button!==0||!ev.target.closest?.(".fm-head")||ev.target.closest?.("button,input,select,a,textarea"))return;
    const rect=root.getBoundingClientRect();
    drag={id:ev.pointerId,offsetX:ev.clientX-rect.left,offsetY:ev.clientY-rect.top};
    root.classList.add("fm-dragging");
    root.setPointerCapture?.(ev.pointerId);
    ev.preventDefault();
  }
  function move(ev){
    if(!drag||ev.pointerId!==drag.id)return;
    place(ev.clientX-drag.offsetX,ev.clientY-drag.offsetY);
    ev.preventDefault();
  }
  function stop(ev){
    if(!drag||ev.pointerId!==drag.id)return;
    const id=drag.id;drag=null;root.classList.remove("fm-dragging");
    if(root.hasPointerCapture?.(id))root.releasePointerCapture(id);
    save();
  }
  function resize(){layout();save();}
  root.addEventListener("pointerdown",start);
  root.addEventListener("pointermove",move);
  root.addEventListener("pointerup",stop);
  root.addEventListener("pointercancel",stop);
  root.addEventListener("lostpointercapture",stop);
  window.addEventListener("resize",resize);
  function dispose(){
    if(drag)stop({pointerId:drag.id});
    root.removeEventListener("pointerdown",start);
    root.removeEventListener("pointermove",move);
    root.removeEventListener("pointerup",stop);
    root.removeEventListener("pointercancel",stop);
    root.removeEventListener("lostpointercapture",stop);
    window.removeEventListener("resize",resize);
    save();
  }
  return {get collapsed(){return state.collapsed;},layout,toggle,dispose};
}
