import {registerGTDeferred} from './gt-stream-json.js';
const tick=()=>new Promise(r=>setTimeout(r,0));
let active=0;const waiting=[];
async function limited(fn){if(active<4)active++;else await new Promise(resolve=>waiting.push(resolve));try{return await fn();}finally{const next=waiting.shift();if(next)next();else active--;}}
// Only projected, decoded values cross the bridge. The source JSON never
// enters JavaScript and no complete-file text or secondary disk cache exists.
export function readNativeGT(file,bridge,fileID,progress=()=>{},mode='index',start=0,end=file.size,learning=false){return limited(()=>decodeGT(file,bridge,fileID,progress,mode,start,end,learning));}
async function decodeGT(file,bridge,fileID,progress,mode,start,end,learning){
 const opened=await bridge.postMessage({op:'beginNativeGT',fileID,start,end,mode,learning});if(!opened.id)throw Error('Lecteur GT C++ indisponible.');
 const stack=[];let root,hasRoot=false,lastOffset=start;const textBuffer=[];
 function attach(value,pathNeeded=false){if(!stack.length){if(hasRoot)throw Error('Plusieurs racines GT.');root=value;hasRoot=true;return [];}const parent=stack.at(-1);if(parent.array){if(!parent.latest)parent.value.push(value);return pathNeeded?[...parent.path,'*']:null;}const key=parent.key;if(key==='__proto__')Object.defineProperty(parent.value,key,{value,writable:true,enumerable:true,configurable:true});else parent.value[key]=value;return pathNeeded?[...parent.path,key]:null;}
 function strings(view,pos,units){textBuffer.length=0;for(let offset=0;offset<units;offset+=16384){const n=Math.min(16384,units-offset),part=new Uint16Array(n);for(let i=0;i<n;i++)part[i]=view.getUint16(pos+(offset+i)*2,true);textBuffer.push(String.fromCharCode(...part));}return textBuffer.join('');}
 try{
  while(true){const reply=await bridge.postMessage({op:'nextNativeGT',id:opened.id});if(!Number.isSafeInteger(reply.offset)||reply.offset<lastOffset||reply.offset>end)throw Error('Progression GT native invalide.');lastOffset=reply.offset;
   const binary=atob(reply.data),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);const view=new DataView(bytes.buffer);let pos=0;
   const need=n=>{if(n<0||pos+n>bytes.length)throw Error('Bloc GT C++ incomplet.');},u32=()=>{need(4);const n=view.getUint32(pos,true);pos+=4;return n;},u64=()=>{need(8);const n=Number(view.getBigUint64(pos,true));pos+=8;if(!Number.isSafeInteger(n))throw Error('Offset GT trop grand.');return n;};
   while(pos<bytes.length){const op=bytes[pos++];
    if(op===1||op===2){const value=op===1?{}:[],path=attach(value,true),frame={value,path,array:op===2,key:null};if(frame.array&&path.length===1&&path[0]==='groundTruths'&&root.revisionPolicy==='last-record-per-pair')frame.latest=new Map();stack.push(frame);}
    else if(op===3||op===4){const units=u32();need(units*2);const text=strings(view,pos,units);pos+=units*2;if(op===3){const parent=stack.at(-1);if(!parent||parent.array)throw Error('Clé GT inattendue.');parent.key=text;}else attach(text);}
    else if(op===6||op===7||op===8)attach(op===8?null:op===6);
    else if(op===9){const frame=stack.pop();if(!frame)throw Error('Fin GT inattendue.');if(frame.latest)for(const value of frame.latest.values())frame.value.push(value);const parent=stack.at(-1);if(parent?.latest)parent.latest.set(JSON.stringify(frame.value.fragments?.map(f=>f.name)),frame.value);}
    else if(op===10||op===11){need(1);const kind=bytes[pos++],range={start:u64(),end:u64()},count=u64(),parent=stack.at(-1);if(!parent||parent.array||range.start<start||range.end>end||range.start>range.end)throw Error('Géométrie GT différée invalide.');const key=parent.key;if(op===11)attach(kind===1?{}:[]);registerGTDeferred(parent.value,key,{file,range,count});}
    else if(op===12){const count=u32();need(count*8);const values=new Float64Array(count);for(let i=0;i<count;i++)values[i]=view.getFloat64(pos+i*8,true);pos+=count*8;const parent=stack.at(-1);if(!parent||parent.array)throw Error('Profil GT inattendu.');attach([]);parent.value.profileData=values;}
    else if(op===13){const count=u32();need(count*8);const parent=stack.at(-1);if(parent?.array&&!parent.latest){for(let i=0;i<count;i++)parent.value.push(view.getFloat64(pos+i*8,true));}else for(let i=0;i<count;i++)attach(view.getFloat64(pos+i*8,true));pos+=count*8;}
    else throw Error('Événement GT C++ inconnu.');
   }
   if(!reply.done)progress?.(Math.min(reply.offset,Math.max(start,end-1)),file.size,{backend:'cpp',phase:'reading'});await tick();if(reply.done)break;
  }
  if(stack.length||!hasRoot)throw Error('JSON GT natif incomplet.');if(start===0&&end===file.size){if(!root||typeof root!=='object'||Array.isArray(root))throw Error('Collection GT invalide.');if(root.revisionPolicy==='last-record-per-pair'&&Array.isArray(root.groundTruths)){const latest=new Map();for(const gt of root.groundTruths)latest.set(JSON.stringify(gt.fragments?.map(f=>f.name)),gt);root.groundTruths=[...latest.values()];}for(const gt of root.groundTruths??[])gt.deferredGeometry=true;}
  progress?.(end,file.size,{backend:'cpp',phase:'complete'});return root;
 }finally{await bridge.postMessage({op:'endNativeGT',id:opened.id}).catch(()=>{});}
}
