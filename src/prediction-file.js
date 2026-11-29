import {openNativeGTStream} from './gt-json-stream.js?v=direct-text-20261110';
import {createPredictionSummary} from './global-predictions.js?v=metal-20261110';
const tick=()=>new Promise(r=>setTimeout(r,0));
export function predictionFingerprint(sets){
 // Content/order fingerprint of all descriptors, including anchor and Z profiles.
 let a=2166136261,b=5381;const buffer=new ArrayBuffer(8),view=new DataView(buffer);
 function number(v){view.setFloat64(0,v,true);for(let i=0;i<8;i++){const x=view.getUint8(i);a=Math.imul(a^x,16777619)>>>0;b=(Math.imul(b,33)^x)>>>0;}}
 for(const list of sets){number(list.length);for(const p of list){for(const x of [p.id,p.anchor,p.layer,p.step])number(x);for(const row of [p.features,p.anchorFeatures,...(p.profileData?[p.profileData]:p.profiles??[])]){number(row?.length??0);for(const x of row??[])number(x);}}}
 return [a,b].map(v=>v.toString(16).padStart(8,'0')).join('');
}
function predictionHeader(header){return JSON.stringify({...header,format:'tabula-predictions',version:1,createdAt:new Date().toISOString()}).slice(0,-1)+',"chunks":[\n';}
function predictionRecord(header,scoreAt,start){
 const count=Math.min(4096,header.count-start),scores=new Array(count);
 for(let i=0;i<count;i++){const value=Math.fround(scoreAt(start+i));if(!Number.isFinite(value))scores[i]=null;else{if(value<0||value>1)throw Error('Score de prédiction invalide.');scores[i]=value;}}
 return(start?',':'')+JSON.stringify({start,scores})+'\n';
}
// Synchronous iterator for tests and callers. The production writer below uses
// ordinary counted loops: WebKit crash reports implicated async-generator JIT.
export function* predictionChunks(header,scoreAt,{cancelled=()=>false,progress=()=>{}}={}){
 yield predictionHeader(header);
 for(let start=0;start<header.count;start+=4096){if(cancelled())throw Error('Sauvegarde des prédictions annulée.');yield predictionRecord(header,scoreAt,start);progress(Math.min(start+4096,header.count),header.count);}
 yield ']}\n';
}
export async function savePredictionFile(header,scoreAt,{bridge=globalThis.window?.webkit?.messageHandlers?.gtFileStream,picker=globalThis.window?.showSaveFilePicker?.bind(globalThis.window),stream=null,download=null,cancelled=()=>false,progress=()=>{}}={}){
 const name='tabula-predictions.json';stream??=await openNativeGTStream(bridge,name);
 if(!stream&&picker){const handle=await picker({suggestedName:name,types:[{description:'Prédictions TABULA JSON',accept:{'application/json':['.json']}}]});stream=await handle.createWritable();}
 // Never fall back to building a giant in-memory download for a large export.
 if(!stream&&header.count>1000000)throw Error('Pour cette sauvegarde volumineuse, utilisez l’application Mac ou un navigateur permettant l’écriture directe dans un fichier. Aucun téléchargement géant n’a été créé.');
 const parts=[];
 async function write(text){if(cancelled())throw Error('Sauvegarde des prédictions annulée.');if(stream?.writeText)await stream.writeText(text);else if(stream)await stream.write(text);else parts.push(text);}
 try{
  await write(predictionHeader(header));
  for(let start=0;start<header.count;start+=4096){
   if(cancelled())throw Error('Sauvegarde des prédictions annulée.');
   await write(predictionRecord(header,scoreAt,start));
   if(start%32768===0){progress(Math.min(start+4096,header.count),header.count);await tick();}
  }
  await write(']}\n');
  if(stream){await stream.close();progress(header.count,header.count);return true;}
  const blob=new Blob(parts,{type:'application/json'});if(download)download(blob,name);else{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}progress(header.count,header.count);return false;
 }catch(error){await stream?.abort?.().catch(()=>{});throw error;}
}

async function scanLines(file,consume,cancelled,onChunk){
 let pending='',decoder=new TextDecoder(),offset=0,iterator=null;
 if(!file.readTextChunk&&!file.readChunk&&!file.slice&&file.chunks)iterator=file.chunks()[Symbol.asyncIterator]();
 while(true){
  if(cancelled())throw Error('Chargement des prédictions annulé.');let text;
  if(iterator){const next=await iterator.next();if(next.done)break;offset+=next.value.length;text=decoder.decode(next.value,{stream:true});}
  else{if(offset>=file.size)break;const length=Math.min(1048576,file.size-offset);
   if(file.readTextChunk){const part=await file.readTextChunk(offset,length);if(!part.bytes)throw Error('Fichier de prédictions tronqué.');offset+=part.bytes;text=part.text;}
   else{const bytes=file.readChunk?await file.readChunk(offset,length):new Uint8Array(await file.slice(offset,offset+length).arrayBuffer());if(!bytes.length)throw Error('Fichier de prédictions tronqué.');offset+=bytes.length;text=decoder.decode(bytes,{stream:true});}
  }
  pending+=text;let cursor=0,end;
  while((end=pending.indexOf('\n',cursor))>=0){const wait=consume(pending.slice(cursor,end));cursor=end+1;if(wait)await wait;}
  // Keep only the incomplete last record, once per block, not once per line.
  pending=pending.slice(cursor);
  if(pending.length>8*1024*1024)throw Error('Bloc de prédictions trop volumineux ou format incompatible.');
  await onChunk(offset,file.size);
 }
 pending+=decoder.decode();if(pending.trim())await consume(pending);
}

export async function readPredictionFile(file,{context,identity,aCount,bCount,progress=()=>{},cancelled=()=>false}={}){
 let header=null,summary=null,offset=0,finished=false,lastPaint=0;const report=(bytes,totalBytes,force=false)=>{const now=Date.now();if(force||now-lastPaint>=50){lastPaint=now;progress(offset,header?.count??aCount*bCount,{bytes,totalBytes,phase:force?'complete':'reading'});return tick();}};
 try{await scanLines(file,line=>{if(cancelled())throw Error('Chargement des prédictions annulé.');line=line.trim().replace(/^\uFEFF/,'');if(!line)return;
  if(!header){if(!line.endsWith(',"chunks":['))throw Error('Fichier de prédictions TABULA incompatible.');header=JSON.parse(line.slice(0,-11)+'}');if(header.format!=='tabula-predictions'||header.version!==1||header.aCount!==aCount||header.bCount!==bCount||header.count!==aCount*bCount||!Number.isSafeInteger(header.count)||header.count<1||!Number.isFinite(header.threshold)||header.threshold<0||header.threshold>1)throw Error('Dimensions ou seuil du fichier de prédictions incompatibles.');if(JSON.stringify(header.context)!==JSON.stringify(context)||header.identity!==identity)throw Error('Les fragments, l’ordre des patchs ou les paramètres diffèrent des prédictions sauvegardées. Reprenez les mêmes paramètres et calculez leurs caractéristiques.');let scores;try{scores=new Float32Array(header.count);}catch{throw Error(`Mémoire insuffisante pour ${header.count.toLocaleString('fr-FR')} scores Float32 (${Math.ceil(header.count*4/1048576)} Mo).`);}summary=createPredictionSummary(aCount,bCount,header.threshold,scores);return;}
  if(line===']}'){if(finished)throw Error('Fin du fichier dupliquée.');finished=true;return;}if(finished)throw Error('Données après la fin du fichier.');const record=JSON.parse(line.replace(/^,/,''));if(record.start!==offset||!Array.isArray(record.scores)||!record.scores.length||record.scores.length>4096||offset+record.scores.length>header.count)throw Error('Bloc de prédictions manquant ou incohérent.');for(const value of record.scores){if(value!==null&&(!Number.isFinite(value)||value<0||value>1))throw Error('Score de prédiction invalide.');summary.add(offset++,value===null?NaN:Math.fround(value));}
 },cancelled,(bytes,total)=>report(bytes,total));if(!header||!finished||offset!==header.count)throw Error('Fichier de prédictions incomplet.');await report(file.size,file.size,true);return {header,global:summary.finish()};}finally{await file.close?.();}
}

// Read only the small header before preparing descriptors or touching scores.
export async function predictionFileHeader(file){
 let text='',offset=0,iterator=null;const decoder=new TextDecoder();
 if(!file.readTextChunk&&!file.readChunk&&!file.slice&&file.chunks)iterator=file.chunks()[Symbol.asyncIterator]();
 try{while(offset<Math.min(file.size??1048576,1048576)){
  const length=Math.min(16384,(file.size??1048576)-offset);let part;
  if(file.readTextChunk){const chunk=await file.readTextChunk(offset,length);if(!chunk.bytes)break;offset+=chunk.bytes;part=chunk.text;}
  else{let bytes;if(iterator){const next=await iterator.next();if(next.done)break;bytes=next.value;}else bytes=file.readChunk?await file.readChunk(offset,length):new Uint8Array(await file.slice(offset,offset+length).arrayBuffer());if(!bytes.length)break;offset+=bytes.length;part=decoder.decode(bytes,{stream:true});}
  text+=part;const end=text.indexOf('\n');if(end>=0){const line=text.slice(0,end).trim().replace(/^\uFEFF/,'');if(!line.endsWith(',"chunks":['))throw Error('Fichier de prédictions TABULA incompatible.');const header=JSON.parse(line.slice(0,-11)+'}');if(header.format!=='tabula-predictions'||header.version!==1)throw Error('Fichier de prédictions TABULA incompatible.');return header;}
 }throw Error('En-tête de prédictions absent ou trop volumineux.');}finally{await iterator?.return?.();}
}
