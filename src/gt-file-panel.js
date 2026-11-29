import {loadGTDetails} from './gt-stream-json.js';
import {chooseNativeGTFile,readGTJSON} from './gt-file-read.js';
import {parseGTCollection} from './gt-import.js';
export function installGroundTruthFile({loadPair,addToCollection}){const $=id=>document.getElementById(id);let items=[],loading=false,reference=null;
 async function load(){if(loading)return;loading=true;$('gtLoadUse').disabled=true;try{const gt=items[Number($('gtLoadPair').value)];if(!gt)throw Error('Choisissez une paire.');$('gtLoadStatus').textContent='Restauration des fragments, du recalage et des étiquettes…';await loadPair(await loadGTDetails(gt,(bytes,total)=>$('gtLoadStatus').textContent='Chargement de la paire GT, veuillez patienter… '+(bytes/1048576).toFixed(0)+' Mo parcourus'));$('gtLoadStatus').textContent='GT restaurée avec ses poses ICP, ses étiquettes et les caractéristiques enregistrées.';}catch(e){$('gtLoadStatus').textContent=e.message;}finally{loading=false;$('gtLoadUse').disabled=false;}}
 $('gtLoadFileButton').onclick=async()=>{try{if(!window.webkit?.messageHandlers?.gtFileStream){$('gtLoadFile').click();return;}const file=await chooseNativeGTFile();if(file&&!file.cancelled)await $('gtLoadFile').onchange({target:{files:[file],value:''}});}catch(error){$('gtLoadStatus').textContent=error.message;}};$('gtLoadUse').onclick=load;
 async function indexFile(file,{autoLoad=true}={}){
  const parsed=parseGTCollection(await readGTJSON(file,(bytes,total,info={})=>$('gtLoadStatus').textContent=`Chargement de la GT${info.backend==='cpp'?' · lecteur C++':''} · ${total?(100*bytes/total).toFixed(1):0} %`));
  items=parsed;reference=file.reference??{name:file.name,size:file.size};addToCollection(items);
  $('gtLoadPair').replaceChildren(...items.map((gt,i)=>{const option=document.createElement('option');option.value=i;option.textContent=gt.fragments.map(f=>f.name).join(' ↔ ');return option;}));
  $('gtLoadChoice').hidden=false;
  $('gtLoadStatus').textContent=`${items.length} GT indexée(s). Les détails sont lus depuis le fichier original.`;
  if(autoLoad&&items.length===1)await load();
 }
 $('gtLoadFile').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  $('gtLoadFileButton').disabled=true;$('gtLoadStatus').textContent='Chargement de la GT en cours, veuillez patienter…';
  try{await new Promise(r=>setTimeout(r,0));await indexFile(file);}
  catch(error){await file.close?.().catch(()=>{});$('gtLoadStatus').textContent=error.message;}
  finally{e.target.value='';$('gtLoadFileButton').disabled=false;}
 };
 return {get reference(){return reference;},find(pair){return items.find(gt=>gt.fragments.every((f,i)=>f.name===pair[i]));},
  async restoreReference(saved){
   if(saved&&items.length&&reference?.name===saved.name&&reference?.size===saved.size&&reference?.modified===saved.modified)return true;
   items=[];reference=saved??null;$('gtLoadChoice').hidden=true;$('gtLoadStatus').textContent='';
   if(!saved?.bookmark)return false;
   const file=await chooseNativeGTFile(undefined,saved);
   if(!file||file.cancelled)return false;
   try{await indexFile(file,{autoLoad:false});}catch(error){await file.close?.().catch(()=>{});throw error;}
   return true;
  }
 };
}
