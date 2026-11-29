import {fragmentIdentity} from './gt-learning-data.js';
import {saveSmallJSON} from './zone-weight-preset.js';

const format='tabula-assembly-reference';
export const referenceKey=row=>JSON.stringify([row.fragments.map(fragmentIdentity).sort(),row.profile]);

export function mergeReferences(existing,incoming){
 const unique=new Map(existing.map(row=>[referenceKey(row),row]));
 for(const row of incoming)unique.set(referenceKey(row),row);
 return [...unique.values()];
}

export function readReferenceCollection(value){
 if(value?.format!==format||value.version!==1||!Array.isArray(value.examples)||value.examples.length>5000)
  throw Error('Fichier de référence des assemblages incompatible.');
 return value.examples.map(row=>{
  if(!Array.isArray(row?.fragments)||row.fragments.length!==2||row.fragments.some(f=>typeof f!=='string'||!f||f.length>256)||
   fragmentIdentity(row.fragments[0])===fragmentIdentity(row.fragments[1])||![0,1].includes(row.label)||
   typeof row.profile!=='string'||!row.profile||row.profile.length>2048||!Number.isFinite(row.score)||row.score<0||row.score>100)
   throw Error('Une référence d’assemblage est invalide.');
  return {fragments:row.fragments.slice(),profile:row.profile,label:row.label,score:row.score};
 });
}
export async function loadReferenceCollection(file){
 try{
  if(!Number.isSafeInteger(file.size)||file.size<1||file.size>8*1048576)throw Error('Fichier de référence absent ou trop volumineux.');
  let data;try{data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));}
  catch{throw Error('Impossible de lire les références d’assemblage.');}
  return readReferenceCollection(data);
 }finally{await file.close?.();}
}
export function saveReferenceCollection(examples,options){
 const data={format,version:1,examples};
 readReferenceCollection(data);
 return saveSmallJSON(data,'tabula-references-assemblages.json',options);
}
