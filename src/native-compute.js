import {encodeBytes} from './native-predictions.js';
const tick=ms=>new Promise(r=>setTimeout(r,ms));
let active=0;const waiting=[];
export const hasNativeCompute=()=>Boolean(globalThis.window?.webkit?.messageHandlers?.computeCPU);
export async function nativeCompute(payload,{progress=()=>{},cancelled=()=>false,priority=0}={}){
 const bridge=globalThis.window?.webkit?.messageHandlers?.computeCPU;if(!bridge)return null;
 if(active<2)active++;else await new Promise(resolve=>{const at=waiting.findIndex(w=>w.priority<priority);const waiter={resolve,priority};if(at<0)waiting.push(waiter);else waiting.splice(at,0,waiter);});let id;
 try{
  if(cancelled())throw Error('Calcul natif annulé');const input=new TextEncoder().encode(JSON.stringify(payload));if(input.length>128*1048576)throw Error('Données trop volumineuses pour ce lot natif');
  const begin=await bridge.postMessage({op:'begin'});id=begin.id;if(!id)throw Error('Tâche C++ indisponible');
  for(let offset=0;offset<input.length;offset+=1048576){if(cancelled())throw Error('Calcul natif annulé');const bytes=input.subarray(offset,offset+1048576),r=await bridge.postMessage({op:'upload',id,offset,data:encodeBytes(bytes)});if(r.bytes!==offset+bytes.length)throw Error('Transfert natif incomplet');await tick(0);}
  await bridge.postMessage({op:'run',id,priority});let status,polls=0;
  while(true){if(cancelled())throw Error('Calcul natif annulé');status=await bridge.postMessage({op:'status',id});if(status.state>=2)break;progress(status.done,status.total,status);await tick(polls++<4?0:8);}
  const decoder=new TextDecoder(),parts=[];let offset=0;
  while(true){if(cancelled())throw Error('Calcul natif annulé');const r=await bridge.postMessage({op:'result',id,offset});if(!r.bytes)break;const text=atob(r.data),bytes=new Uint8Array(text.length);for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i);parts.push(decoder.decode(bytes,{stream:true}));offset+=r.bytes;await tick(0);}
  parts.push(decoder.decode());const result=JSON.parse(parts.join(''));if(status.state===3)throw Error(result);progress(status.total,status.total);return result;
 }finally{if(id)await bridge.postMessage({op:'release',id}).catch(()=>{});const next=waiting.shift();if(next)next.resolve();else active--;}
}
export async function nativeOrFallback(payload,options={}){try{return await nativeCompute(payload,options);}catch(error){if(options.cancelled?.())throw error;options.progress?.(0,1,`Repli JavaScript : ${error.message}`);return null;}}
export function nativeSlicePoints(raw,indices,axis){const dims=[0,1,2].filter(d=>d!==axis);return Array.from(indices,i=>[raw[i*3+dims[0]],raw[i*3+dims[1]],raw[i*3+axis],i]);}
export function nativePatchLinks(sets,raws,options={}){if(!hasNativeCompute())return Promise.resolve(null);return nativeOrFallback({op:'links',sets:sets.map((s,f)=>s.map(p=>({id:p.id,anchor:p.anchor,x:raws[f][p.anchor*3],y:raws[f][p.anchor*3+1],layer:p.layer,step:p.step,indices:p.pieces?.find(x=>x.layer===p.layer)?.indices??p.indices})))},options).then(result=>result?.map(list=>new Map(list.map(([id,previous,next])=>[id,{previous,next}]))));}
export function nativeSliceGeometry(raw,indices,axis,step,count,stride=1,required=[],options={}){if(!hasNativeCompute())return Promise.resolve(null);return nativeOrFallback({op:'geometry',points:nativeSlicePoints(raw,indices,axis),axis,step,count,stride,required,limits:options.limits??null},options);}
export function nativePatchFits(raw,indices,axis,groups,options={}){if(!hasNativeCompute())return Promise.resolve(null);return nativeOrFallback({op:'fits',points:nativeSlicePoints(raw,indices,axis),axis,groups,normals:Boolean(options.normals)},options);}
export async function nativeElementaryDistances(a,b,test,scales,inverseCovariances,weights,profiles,{cancelled=()=>false,progress=()=>{}}={}){
 if(!hasNativeCompute())return null;const groups=new Map(),out=new Float64Array(test.length*49),inverse=Array(48).fill(0);for(let g=0;g<3;g++)for(let i=0;i<(inverseCovariances[g]?.length??0);i++)for(let j=0;j<inverseCovariances[g][i].length;j++)inverse[g*16+i*4+j]=inverseCovariances[g][i][j];
 for(let i=0;i<test.length;i++){const r=test[i],ap=profiles(a[r.i]).map(x=>Array.from(x)),bp=profiles(b[r.j]).map(x=>Array.from(x)),anchored=Boolean(a[r.i].anchorFeatures&&b[r.j].anchorFeatures),key=`${ap.length}|${anchored}`;if(!groups.has(key))groups.set(key,[]);groups.get(key).push({i,ap,bp,anchored});}
 let done=0;for(const group of groups.values())for(let start=0;start<group.length;start+=512){const list=group.slice(start,start+512),native=await nativeOrFallback({op:'elementary',a:list.map(r=>r.ap),b:list.map(r=>r.bp),anchored:list[0].anchored,scales:Array.from(scales),inverse,weights},{cancelled});if(!native)return null;if(native.length!==list.length*49)throw Error('Distances élémentaires natives incomplètes');for(let n=0;n<list.length;n++)out.set(native.slice(n*49,n*49+49),list[n].i*49);done+=list.length;progress(done,test.length);}
 return out;
}
