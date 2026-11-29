// Keep the scene and table inside the workspace, regardless of the settings panel.
export function installNeighborhoodTableResize(dialog,table,handle){
 const host=()=>dialog.ownerDocument?.defaultView??window;
 const workspace=table.parentElement,overview=workspace.querySelector('.neighbor-overview');
 let preference=null,drag=null;
 function bounds(){
  const available=Math.max(0,workspace.clientHeight-overview.offsetHeight-handle.offsetHeight);
  const min=Math.min(140,Math.floor(available*.42));
  return {min,max:Math.max(min,available-120)};
 }
 function update(){
  if(!dialog.open||!workspace.clientHeight)return;
  const {min,max}=bounds(),desired=preference??workspace.clientHeight*.34;
  const height=Math.round(Math.max(min,Math.min(max,desired)));
  workspace.style.setProperty('--neighbor-table-height',height+'px');
  handle.setAttribute('aria-valuemin',String(min));
  handle.setAttribute('aria-valuemax',String(max));
  handle.setAttribute('aria-valuenow',String(height));
 }
 function setHeight(value){
  preference=value;
  update();
 }
 handle.addEventListener('pointerdown',event=>{
  if(event.button!==0)return;
  event.preventDefault();event.stopPropagation();
  drag={y:event.clientY,height:table.getBoundingClientRect().height};
  handle.focus({preventScroll:true});
  handle.setPointerCapture(event.pointerId);
  handle.ownerDocument.body.classList.add('gt-table-resizing');
 });
 handle.addEventListener('pointermove',event=>{
  if(!drag)return;
  event.preventDefault();
  const {min,max}=bounds();
  setHeight(Math.max(min,Math.min(max,drag.height+drag.y-event.clientY)));
 });
 function end(event){
  drag=null;
  handle.ownerDocument.body.classList.remove('gt-table-resizing');
  if(handle.hasPointerCapture(event.pointerId))handle.releasePointerCapture(event.pointerId);
 }
 handle.addEventListener('pointerup',end);
 handle.addEventListener('pointercancel',end);
 handle.addEventListener('keydown',event=>{
  if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
  event.preventDefault();event.stopPropagation();
  const {min,max}=bounds(),current=table.getBoundingClientRect().height;
  const height=event.key==='Home'?min:event.key==='End'?max:current+(event.key==='ArrowUp'?30:-30);
  setHeight(Math.max(min,Math.min(max,height)));
 });
 const observer=new ResizeObserver(update);
 observer.observe(workspace);observer.observe(overview);
 host().addEventListener('resize',update);
 dialog.addEventListener('close',()=>{
  drag=null;
  handle.ownerDocument.body.classList.remove('gt-table-resizing');
 });
 return {setHeight,getHeight:()=>preference??(Number(handle.getAttribute('aria-valuenow'))||null)};
}
