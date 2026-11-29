export function installGTTableResize(){
 const table=document.getElementById('icpTable'),scene=table?.closest('.comparison-scene');if(!scene)return;
 const handle=document.createElement('div');handle.id='gtTableResize';handle.tabIndex=0;handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','horizontal');handle.setAttribute('aria-label','Hauteur du tableau Ground Truth');handle.setAttribute('aria-controls','icpTable');handle.title='Glisser vers le haut pour agrandir le tableau · flèches ↑/↓ au clavier';table.prepend(handle);
 let height=null,drag=null;
 function bounds(){const toolbar=scene.querySelector('.toolbar'),panel=document.getElementById('icpPanel'),mobile=matchMedia('(max-width:560px)').matches;const available=scene.clientHeight-(toolbar?.offsetHeight??0)-(mobile?panel?.offsetHeight??0:0);const max=Math.max(140,available-140);return {min:Math.min(230,max),max};}
 function apply(value){const {min,max}=bounds();height=Math.max(min,Math.min(max,value));scene.style.setProperty('--gt-table-height',height+'px');handle.setAttribute('aria-valuemin',Math.round(min));handle.setAttribute('aria-valuemax',Math.round(max));handle.setAttribute('aria-valuenow',Math.round(height));}
 handle.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();drag={y:e.clientY,height:table.getBoundingClientRect().height};handle.setPointerCapture(e.pointerId);document.body.classList.add('gt-table-resizing');});
 handle.addEventListener('pointermove',e=>{if(drag)apply(drag.height+drag.y-e.clientY);});
 const end=e=>{drag=null;document.body.classList.remove('gt-table-resizing');if(handle.hasPointerCapture(e.pointerId))handle.releasePointerCapture(e.pointerId);};handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);
 handle.addEventListener('keydown',e=>{const current=table.getBoundingClientRect().height;if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){e.preventDefault();const {min,max}=bounds();apply(e.key==='Home'?min:e.key==='End'?max:current+(e.key==='ArrowUp'?30:-30));}});
 const update=()=>{if(!table.hidden&&document.body.classList.contains('icp-mode'))apply(height??window.innerHeight*.46);};
 new ResizeObserver(update).observe(scene);new MutationObserver(update).observe(document.body,{attributes:true,attributeFilter:['class']});update();
}
