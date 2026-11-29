import {openNativeGTStream} from './gt-json-stream.js';
import {defaultZonePriorities,minimumSuggestedZoneWeight,normalizeZoneWeights} from './zone-priorities.js';

const format='tabula-gt-zone-weights',filename='tabula-poids-zones-GT.json',maxSize=65536;
const limitedText=value=>typeof value==='string'?value.slice(0,4096):'';

export function readZoneWeightPreset(data){
 if(data?.format!==format||data.version!==1||data.calibration!=='percentile-midrank')
  throw Error('Ce fichier ne contient pas une suggestion de poids GT compatible.');
 const weights=defaultZonePriorities.map(key=>data.weights?.[key]);
 normalizeZoneWeights(weights);
 if(weights.some(w=>w<minimumSuggestedZoneWeight)||Math.abs(weights.reduce((sum,w)=>sum+w,0)-100)>1e-8)
  throw Error('La suggestion doit totaliser 100 % et utiliser les cinq critères.');
 let validation=null;
 if(data.validation){
  const {hits,folds,total,top,tested,coverage}=data.validation;
  if(![hits,folds,total,top,tested].every(Number.isSafeInteger)||hits<0||hits>folds||folds<2||folds>total||top<1||tested<1)
   throw Error('Rapport de validation GT invalide.');
  validation={hits,folds,total,top,tested,coverage:limitedText(coverage)};
 }
 const s=data.settings??{};
 const settings={
  method:limitedText(s.method),familyMethods:Array.isArray(s.familyMethods)?s.familyMethods.slice(0,3).map(limitedText):[],
  tolerance:Number.isFinite(s.tolerance)&&s.tolerance>0?s.tolerance:null,
  minSize:Number.isSafeInteger(s.minSize)&&s.minSize>=3?s.minSize:null,
  excludedFragments:Array.isArray(s.excludedFragments)?s.excludedFragments.slice(0,2).map(limitedText):[],
  trainingFragments:Array.isArray(s.trainingFragments)&&s.trainingFragments.length<=500&&s.trainingFragments.every(value=>typeof value==='string'&&value.length<=250)?[...new Set(s.trainingFragments)]:[]
 };
 return {format,version:1,calibration:'percentile-midrank',createdAt:limitedText(data.createdAt),
  weights:Object.fromEntries(defaultZonePriorities.map((key,i)=>[key,weights[i]])),
  validation,settings,legacyReport:limitedText(data.legacyReport)};
}

export function createZoneWeightPreset(weights,{validation,settings,legacyReport}={}){
 return readZoneWeightPreset({format,version:1,calibration:'percentile-midrank',createdAt:new Date().toISOString(),
  weights:Object.fromEntries(defaultZonePriorities.map((key,i)=>[key,weights[i]])),validation,settings,legacyReport});
}

export async function loadZoneWeightPreset(file){
 try{
  if(!Number.isSafeInteger(file.size)||file.size<1||file.size>maxSize)throw Error('Le fichier de suggestion GT doit faire moins de 64 Kio.');
  let data;
  try{data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));}
  catch{throw Error('Impossible de lire le fichier JSON de suggestion GT.');}
  return readZoneWeightPreset(data);
 }finally{await file.close?.();}
}

export async function saveZoneWeightPreset(preset,options){
 return saveSmallJSON(readZoneWeightPreset(preset),filename,options);
}

export async function saveSmallJSON(data,filename,{bridge,picker=globalThis.window?.showSaveFilePicker?.bind(globalThis.window),download}={}){
 const text=JSON.stringify(data,null,2)+'\n';
 let stream=await openNativeGTStream(bridge,filename);
 if(!stream&&picker){
  const handle=await picker({suggestedName:filename,types:[{description:'Données Tabula JSON',accept:{'application/json':['.json']}}]});
  stream=await handle.createWritable();
 }
 if(stream)try{
  if(stream.writeText){
   for(let offset=0;offset<text.length;){
    let end=Math.min(text.length,64000);
    if(/[\uD800-\uDBFF]/.test(text[end-1]))end--;
    await stream.writeText(text.slice(offset,end));offset=end;
   }
  }else await stream.write(text);
  await stream.close();return true;
 }catch(error){await stream.abort?.().catch(()=>{});throw error;}
 const blob=new Blob([text],{type:'application/json'});
 if(download)download(blob,filename);
 else{
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
 }
 return false;
}
