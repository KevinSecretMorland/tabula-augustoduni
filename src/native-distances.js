import {descriptorProfiles,complementarityError,complementarityScore} from './correspondence-analysis.js';
import {prepareDistancePlan,gpuMethodCodes,decodeFloat32} from './prediction-distance-plan.js';
import {encodeBytes,decodeDoubles} from './native-predictions.js';
const tick=()=>new Promise(r=>setTimeout(r,0));
let cache=null,queue=Promise.resolve();
function serialized(fn){const task=queue.then(async()=>{try{return await fn();}catch(e){await cache?.close();cache=null;throw e;}});queue=task.catch(()=>{});return task;}
export function releaseNativeDistances(){return serialized(async()=>{await cache?.close();cache=null;});}
async function session(a,b,scales,weights,method,progress,cancelled){
 const bridge=globalThis.window?.webkit?.messageHandlers?.distanceCPU;if(!bridge)return null;
 if(cancelled())throw Error('Calcul annulé');
 if(cache&&cache.a===a&&cache.b===b&&cache.scales===scales&&cache.key===JSON.stringify([weights,method])&&cache.bridge===bridge)return cache;
 await cache?.close();cache=null;
 const allAnchor=a.every(p=>p.anchorFeatures)&&b.every(p=>p.anchorFeatures),noAnchor=a.every(p=>!p.anchorFeatures)||b.every(p=>!p.anchorFeatures);
 if(!allAnchor&&!noAnchor)return null;
 const plan=prepareDistancePlan([a,b],{scales,weights,method});if(plan.layers>512)return null;
 const inverse=Array(48).fill(0);for(let g=0;g<3;g++){const m=scales.inverseCovariances?.[g];if(m)for(let i=0;i<m.length;i++)for(let j=0;j<m.length;j++)inverse[g*16+i*4+j]=m[i][j];}
 let id;
 try{
  const reply=await bridge.postMessage({op:'begin',distanceOnly:true,anchored:Boolean(allAnchor),aCount:a.length,bCount:b.length,layers:plan.layers,scales:Array.from(scales),methods:plan.methods.map(m=>m==='dtw'?14:gpuMethodCodes[m]),inverse,globalMethod:{mixed:0,rms:1,absolute:2,robust:3,worst:4}[method],modelCount:0,k:0,mean:[0,0,0],std:[1,1,1],weights});id=reply.id;if(!id)throw Error('Session de distances C++ indisponible.');
  const total=plan.tables.reduce((n,t)=>n+t.byteLength,0);let done=0;
  for(let f=0;f<2;f++){const t=plan.tables[f],bytes=new Uint8Array(t.buffer,t.byteOffset,t.byteLength);for(let offset=0;offset<bytes.length;offset+=1048576){if(cancelled())throw Error('Calcul annulé');const part=bytes.subarray(offset,offset+1048576),r=await bridge.postMessage({op:'upload',id,key:f?'b':'a',offset,data:encodeBytes(part)});if(r.bytes!==offset+part.length)throw Error('Transfert des distances incomplet.');done+=part.length;progress(0,a.length,{text:`Distances C++ · transfert en mémoire ${Math.round(done/total*100)} %`});}}
  if(cancelled())throw Error('Calcul annulé');const ready=await bridge.postMessage({op:'finish',id});if(!ready.ready)throw Error('Distances C++ indisponibles.');
  cache={a,b,scales,key:JSON.stringify([weights,method]),bridge,id,async close(){await bridge.postMessage({op:'release',id}).catch(()=>{});},async call(op,args){return bridge.postMessage({op,id,...args});}};
  return cache;
 }catch(e){if(id)await bridge.postMessage({op:'release',id}).catch(()=>{});throw e;}
}
function check(a,b,scales,weights,method,groups,inc){const exact=complementarityError(a,b,scales,weights,method);for(let d=0;d<4;d++){const v=d===3?inc:groups[d],e=d===3?exact.incompatibility:exact.groups[d];if(!Number.isFinite(v)||Math.abs(v-e)>2e-6*(1+Math.abs(e)))throw Error('Contrôle numérique des distances C++ non concluant.');}}
export function nativeBestCorrespondences(a,b,k,scales,weights,method,progress,cancelled){return serialized(async()=>{
 const engine=await session(a,b,scales,weights,method,progress,cancelled);if(!engine)return null;
 const pairs=[],bs=Math.min(8192,b.length),rows=Math.min(128,Math.max(1,Math.floor(65536/bs)));let completed=0;
 for(let start=0;start<a.length;start+=rows){const count=Math.min(rows,a.length-start),best=Array.from({length:count},()=>[]);
  for(let targetStart=0;targetStart<b.length;targetStart+=bs){if(cancelled())throw Error('Calcul annulé');const targetCount=Math.min(bs,b.length-targetStart),r=await engine.call('search',{start,count,targetStart,targetCount,k});if(r.count!==count)throw Error('Recherche C++ incomplète.');const data=decodeDoubles(r.data);if(data.length!==count*k*6)throw Error('Candidats C++ incomplets.');
   for(let row=0;row<count;row++)for(let n=0;n<k;n++){const at=(row*k+n)*6,j=data[at];if(j===-1)continue;if(!Number.isInteger(j)||j<targetStart||j>=targetStart+targetCount||!Number.isFinite(data[at+5]))throw Error('Indice de candidat C++ invalide.');const item={j,groups:Array.from(data.subarray(at+1,at+4)),incompatibility:data[at+4],rank:data[at+5]},list=best[row];let pos=list.findIndex(p=>p.rank>item.rank||p.rank===item.rank&&p.j>j);if(pos<0)pos=list.length;if(pos<k){list.splice(pos,0,item);if(list.length>k)list.pop();}}
   completed+=count*targetCount;progress(start,a.length,{text:`Correspondances C++ · ${completed.toLocaleString('fr-FR')} / ${(a.length*b.length).toLocaleString('fr-FR')} paires`,backend:'cpp',completed,total:a.length*b.length});await tick();
  }
  for(let row=0;row<count;row++){for(let n=0;n<best[row].length;n++){const p=best[row][n];if(row===0&&n===0)check(a[start],b[p.j],scales,weights,method,p.groups,p.incompatibility);pairs.push({a:a[start+row],b:b[p.j],groups:p.groups,incompatibility:p.incompatibility,score:complementarityScore(p.incompatibility),targetIndex:p.j,rank:n+1});}}
 }
 if(cancelled())throw Error('Calcul annulé');progress(a.length,a.length,{text:'Correspondances C++ terminées.',backend:'cpp'});return {pairs:pairs.sort((x,y)=>x.a.id-y.a.id||x.rank-y.rank),scales,method,backend:'cpp'};
});}
export function nativeFeatureDistances(a,b,scales,weights,method,progress,cancelled,start,end){return serialized(async()=>{
 const engine=await session(a,b,scales,weights,method,(_n,_total,info)=>progress(0,end-start,info),cancelled);if(!engine)return null;
 const output=new Float32Array((end-start)*4);
 for(let index=start;index<end;index+=65536){if(cancelled())throw Error('Calcul annulé');const count=Math.min(65536,end-index),r=await engine.call('features',{start:index,count});if(r.count!==count)throw Error('Distances C++ incomplètes.');const values=decodeFloat32(r.data);if(values.length!==count*4)throw Error('Distances C++ incomplètes.');for(const i of new Set([0,Math.floor(count/2),count-1])){const pair=index+i;check(a[Math.floor(pair/b.length)],b[pair%b.length],scales,weights,method,values.subarray(i*4,i*4+3),values[i*4+3]);}output.set(values,(index-start)*4);progress(index+count-start,end-start,{backend:'cpp'});await tick();}
 if(cancelled())throw Error('Calcul annulé');output.backend='cpp';return output;
});}
