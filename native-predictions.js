import {gpuMethodCodes,decodeFloat32} from './prediction-distance-plan.js';
export function encodeBytes(bytes){let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);}
export function decodeDoubles(text){const s=atob(text),b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);if(b.length%8)throw Error('Lot C++ incomplet.');return new Float64Array(b.buffer);}
export async function prepareNativePredictions(plan,spec,{bridge=globalThis.window?.webkit?.messageHandlers?.predictionCPU,cancelled=()=>false,progress=()=>{}}={}){
 if(!bridge||!spec||!plan.gpuSupported)return null;
 const inverse=Array(48).fill(0);for(let g=0;g<3;g++){const m=plan.scales.inverseCovariances?.[g];if(m)for(let i=0;i<m.length;i++)for(let j=0;j<m.length;j++)inverse[g*16+i*4+j]=m[i][j];}
 const config={op:'begin',aCount:plan.aCount,bCount:plan.bCount,layers:plan.layers,scales:Array.from(plan.scales),methods:plan.methods.map(m=>gpuMethodCodes[m]),inverse,globalMethod:{mixed:0,rms:1,absolute:2,robust:3,worst:4}[plan.method],modelCount:spec.values.length,k:spec.k,mean:spec.mean,std:spec.std,weights:spec.weights,bank:spec.bank};
 let id;
 try{
  const reply=await bridge.postMessage(config);id=reply.id;if(!id)throw Error('Session C++ indisponible.');
  const tables={a:plan.tables[0],b:plan.tables[1],points:spec.points,values:spec.values};
  const total=Object.values(tables).reduce((n,a)=>n+a.byteLength,0);let done=0;
  for(const [key,values]of Object.entries(tables)){
   const bytes=new Uint8Array(values.buffer,values.byteOffset,values.byteLength);
   for(let offset=0;offset<bytes.length;offset+=1048576){if(cancelled())throw Error('Prédictions annulées.');const part=bytes.subarray(offset,offset+1048576);const result=await bridge.postMessage({op:'upload',id,key,offset,data:encodeBytes(part)});if(result.bytes!==offset+part.length)throw Error('Transfert C++ incomplet.');done+=part.length;progress(`Moteur C++ · transfert en mémoire ${Math.round(done/total*100)} %`);}
  }
  if(cancelled())throw Error('Prédictions annulées.');progress('Moteur C++ · indexation des voisins…');const ready=await bridge.postMessage({op:'finish',id});if(!ready.ready)throw Error('Index C++ indisponible.');
  return {async batch(start,count,groups=false){if(cancelled())throw Error('Prédictions annulées.');const r=await bridge.postMessage({op:'batch',id,start,count,groups});if(r.count!==count)throw Error('Lot C++ incomplet.');const scores=decodeFloat32(r.data),features=groups?decodeDoubles(r.groups):null;if(scores.length!==count||features&&features.length!==count*3)throw Error('Lot C++ incomplet.');return {scores,groups:features};},async close(){await bridge.postMessage({op:'release',id}).catch(()=>{});}};
 }catch(error){if(id)await bridge.postMessage({op:'release',id}).catch(()=>{});throw error;}
}
