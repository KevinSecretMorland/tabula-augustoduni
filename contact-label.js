import * as THREE from 'three';
const placements=new WeakMap();
function draggable(label){
 if(placements.has(label))return placements.get(label);
 const state={x:0,y:0,drag:null};placements.set(label,state);label.tabIndex=0;label.setAttribute('aria-description','Glissez pour déplacer cette étiquette. Double-clic pour réinitialiser. Flèches du clavier pour ajuster.');
 label.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.stopPropagation();e.preventDefault();state.drag={id:e.pointerId,x:e.clientX,y:e.clientY,offsetX:state.x,offsetY:state.y};label.setPointerCapture(e.pointerId);label.classList.add('dragging');label.focus({preventScroll:true});});
 label.addEventListener('pointermove',e=>{if(state.drag?.id!==e.pointerId)return;e.stopPropagation();e.preventDefault();state.x=state.drag.offsetX+e.clientX-state.drag.x;state.y=state.drag.offsetY+e.clientY-state.drag.y;});
 const end=e=>{if(state.drag?.id!==e.pointerId)return;e.stopPropagation();state.drag=null;label.classList.remove('dragging');};
 for(const event of ['pointerup','pointercancel','lostpointercapture'])label.addEventListener(event,end);
 label.addEventListener('click',e=>e.stopPropagation());
 label.addEventListener('dblclick',e=>{e.stopPropagation();e.preventDefault();state.x=state.y=0;});
 label.addEventListener('keydown',e=>{if(!e.key.startsWith('Arrow'))return;e.stopPropagation();e.preventDefault();const step=e.shiftKey?1:10;state.x+=e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0;state.y+=e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0;});
 return state;
}
export function positionContactLabel(label,anchor,root,camera,viewport,enabled){
 const state=draggable(label);
 if(!enabled||!anchor||!viewport.clientWidth||!viewport.clientHeight){label.hidden=true;return;}
 root.updateWorldMatrix(true,false);camera.updateMatrixWorld();const p=new THREE.Vector3(...anchor).applyMatrix4(root.matrixWorld).project(camera);
 label.hidden=![p.x,p.y,p.z].every(Number.isFinite)||Math.abs(p.x)>1||Math.abs(p.y)>1||Math.abs(p.z)>1;
 if(!label.hidden){const x=(p.x+1)*viewport.clientWidth/2+14+state.x,y=(1-p.y)*viewport.clientHeight/2-label.offsetHeight/2+state.y;label.style.left=Math.max(4,Math.min(Math.max(4,viewport.clientWidth-label.offsetWidth-4),x))+'px';label.style.top=Math.max(4,Math.min(Math.max(4,viewport.clientHeight-label.offsetHeight-4),y))+'px';}
}
