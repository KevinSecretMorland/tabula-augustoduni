import {saveSessionFile,loadSessionFile} from './session-file.js?v=cross-v1';
import {comparisonFrameFromSave,legacyLeveledComparisonFrame} from './correspondence-leveling.js?v=shared-z-reference';

const format='tabula-cross-session';
const name='tabula-correspondances-croisees.json';
const acceptState=state=>Boolean(state?.version===1&&state?.settings&&state?.fields&&state?.catalog);

// The saved state is bounded by the number of fragment pairs. The GT remains
// in its own file, which can be orders of magnitude larger than the matrix.
export async function saveCrossSession(state,options={}){
 const {picker=null,bridge=globalThis.window?.webkit?.messageHandlers?.gtFileStream}=options;
 if(options.stream||picker||bridge)return saveSessionFile(state,{...options,picker,bridge,name,format});
 const chunks=[];
 const stream={writeText:text=>chunks.push(text),close(){}};
 await saveSessionFile(state,{...options,stream,name,format});
 const url=URL.createObjectURL(new Blob(chunks,{type:'application/json'}));
 const link=document.createElement('a');link.href=url;link.download=name;link.click();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
}

export const loadCrossSession=(file,options)=>loadSessionFile(file,{...options,format,acceptState});

export function crossSessionFrame(state){
 // Old matrices with no field had an implicit leveling transform.
 return state.coordinateFrame===undefined?legacyLeveledComparisonFrame:comparisonFrameFromSave(state.coordinateFrame);
}

export function crossGTReference(file){
 const native=file.reference;
 return {name:file.name,size:file.size,modified:Number.isFinite(native?.modified)?native.modified:
  Number.isFinite(file.lastModified)?file.lastModified/1000:null,...(native?.bookmark?{bookmark:native.bookmark}:{})};
}

export function sameCrossGT(a,b){
 return Boolean(a&&b&&a.name===b.name&&a.size===b.size&&
  (a.modified==null||b.modified==null||Math.abs(a.modified-b.modified)<1));
}

export function restoreCrossMatrix(state,available){
 const catalogByFile=new Map(available.map(entry=>[entry.file,entry]));
 const files=new Set();
 const catalog=state.catalog.map(saved=>{
  const entry=catalogByFile.get(saved?.file);
  if(!entry||entry.name!==saved.name||entry.count!==saved.count||
     Boolean(entry.imported)!==Boolean(saved.imported)||JSON.stringify(entry.bounds)!==JSON.stringify(saved.bounds))
   throw Error(`Fragment source indisponible ou modifié · ${saved?.name??'nom inconnu'}`);
  if(files.has(entry.file)||typeof saved.shortName!=='string')throw Error('Catalogue du calcul incohérent.');
  files.add(entry.file);
  return {...entry,shortName:saved.shortName};
 });
 const n=catalog.length,total=n*(n-1)/2;
 const {scores,pairCodes,overlapThresholds,activeMs}=state;
 if(n<2||!(scores instanceof Float64Array)||!(pairCodes instanceof Uint8Array)||!(overlapThresholds instanceof Uint8Array)||
    [scores,pairCodes,overlapThresholds].some(array=>array.length!==total)||!Number.isFinite(activeMs)||activeMs<0)
  throw Error('Dimensions ou durée de la matrice incompatibles.');
 const rowBest=new Float64Array(n).fill(-Infinity);
 let completed=0,measured=0,missing=0,failed=0,index=0;
 for(let b=1;b<n;b++)for(let a=0;a<b;a++,index++){
  const code=pairCodes[index],score=scores[index],threshold=overlapThresholds[index];
  if(!(code<=2&&threshold<=100&&(code===1||threshold===0)&&
    (Number.isNaN(score)||code===1&&Number.isFinite(score)&&score>=0&&score<=100)))
   throw Error('Score, statut ou seuil de recouvrement invalide dans la matrice.');
  if(code)completed++;
  if(code===2)failed++;
  else if(code===1){
   if(Number.isFinite(score)){
    measured++;rowBest[a]=Math.max(rowBest[a],score);rowBest[b]=Math.max(rowBest[b],score);
   }else missing++;
  }
 }
 if(!Array.isArray(state.errors))throw Error('Liste des erreurs de calcul invalide.');
 const errors=new Map();
 for(const pair of state.errors){
  if(!Array.isArray(pair)||pair.length!==2)throw Error('Erreur de calcul invalide.');
  const [id,reason]=pair;
  if(!Number.isSafeInteger(id)||pairCodes[id]!==2||typeof reason!=='string')throw Error('Erreur de calcul invalide.');
  errors.set(id,reason);
 }
 return {catalog,scores,pairCodes,overlapThresholds,rowBest,errors,activeMs,completed,measured,missing,failed};
}
