let sequence=0;
// Keep the actual controls and canvas alive: no snapshot or data copy.
export function externalizeDialog(dialog,{title='TABULA AUGUSTODUNI',opened=()=>{}}={}){
 if(typeof window.open!=='function')return;
 const id='panel-'+(++sequence),nativeShow=dialog.showModal.bind(dialog),nativeClose=dialog.close.bind(dialog);let popup=null,moving=false,skipClose=0;
 const marker=document.createComment('detached '+id);dialog.before(marker);
 const bridge=window.tabulaDetachedDialogs??=(new Map());
 function restore(){if(!popup)return;const previous=popup;popup=null;moving=true;if(dialog.open){skipClose++;nativeClose();}marker.after(dialog);dialog.classList.remove('detached-panel');moving=false;try{if(!previous.closed)previous.close();}catch{}}
 bridge.set(id,{attach(child){if(!dialog.open){child.close();popup=null;return;}popup=child;moving=true;if(dialog.open){skipClose++;nativeClose();}child.document.body.append(dialog);dialog.classList.add('detached-panel');nativeShow();moving=false;child.addEventListener('pagehide',restore,{once:true});opened();},title});
 dialog.addEventListener('close',e=>{if(skipClose){skipClose--;e.stopImmediatePropagation();return;}if(!moving&&popup)restore();},true);
 dialog.showModal=()=>{if(popup&&!popup.closed){if(!dialog.open)nativeShow();popup.focus();return;}if(!dialog.open)nativeShow();popup=window.open('detached-window.html?id='+encodeURIComponent(id),'_blank','width=1250,height=900');};
 dialog.close=(...args)=>{nativeClose(...args);if(popup)restore();};
 window.addEventListener('pagehide',()=>{if(popup&&!popup.closed)popup.close();bridge.delete(id);},{once:true});
}
