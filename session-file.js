import {openNativeGTStream} from './gt-json-stream.js';

const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const types={Float32Array,Float64Array,Int32Array,Uint32Array,Uint8Array};
const marker='$tabulaSessionArray',scoreSource=Symbol.for('tabula.session.scores');
export class SessionScores{
 constructor(length,at){this[scoreSource]=true;this.length=length;this.at=at;}
}

function* records(state,format){
 const queue=[],arrays=new WeakMap();
 function pack(value){
  if(value===null||typeof value!=='object')return value;
  if(value[scoreSource]===true||ArrayBuffer.isView(value)||Array.isArray(value)&&value.length>64){
   if(!arrays.has(value)){
    const index=queue.length;
    const ref={[marker]:index,length:value.length,type:value[scoreSource]===true?'Float32Array':Array.isArray(value)?'array':value.constructor.name};
    if(ref.type!=='array'&&!Object.hasOwn(types,ref.type))throw Error('Type de données non pris en charge.');
    arrays.set(value,ref);queue.push({value,ref});
   }
   return arrays.get(value);
  }
  if(Array.isArray(value))return value.map(pack);
  return Object.fromEntries(Object.entries(value).filter(([,v])=>typeof v!=='function').map(([key,v])=>[key,pack(v)]));
 }
 yield JSON.stringify({format,version:1,createdAt:new Date().toISOString(),state:pack(state)});
 for(let id=0;id<queue.length;id++){
  const {value,ref}=queue[id],step=ref.type==='array'?32:16384;
  for(let start=0;start<ref.length;start+=step){
   const end=Math.min(start+step,ref.length);
   if(ref.type==='array'){
    const data=new Array(end-start);
    for(let i=start;i<end;i++)data[i-start]=pack(value[i]);
    yield JSON.stringify({id,start,data});
   }else{
    let block;
    if(value[scoreSource]===true){
     block=new Float32Array(end-start);
     for(let i=start;i<end;i++)block[i-start]=value.at(i);
    }else block=value.subarray(start,end);
    const bytes=new Uint8Array(block.buffer,block.byteOffset,block.byteLength);
    let text='';
    for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
    yield JSON.stringify({id,start,binary:btoa(text)});
   }
  }
 }
}

export async function saveSessionFile(state,{stream,progress=()=>{},bridge,picker=globalThis.window?.showSaveFilePicker?.bind(globalThis.window),
 name='tabula-session.json',format='tabula-session'}={}){
 stream??=await openNativeGTStream(bridge,name);
 if(!stream&&picker){const handle=await picker({suggestedName:name});stream=await handle.createWritable();}
 if(!stream)throw Error('Utilisez l’application Mac ou un navigateur compatible avec l’écriture directe pour sauvegarder une session.');
 const encode=new TextEncoder();
 let bytes=0,index=0,pending='';
 async function flush(){
  if(!pending)return;
  const data=pending;pending='';
  if(stream.writeText)await stream.writeText(data);
  else await stream.write(data);
  bytes+=encode.encode(data).length;
 }
 async function write(value){
  for(let start=0;start<value.length;){
   let end=Math.min(value.length,start+64000);
   if(/[\uD800-\uDBFF]/.test(value[end-1]))end--;
   const part=value.slice(start,end);
   if(pending.length+part.length>64000)await flush();
   pending+=part;start=end;
  }
 }
 try{
  await write('[\n');
  for(const record of records(state,format)){
   await write((index===0?'':',')+record+'\n');
   if(++index%64===0){progress(bytes);await tick();}
  }
  await write(']\n');await flush();await stream.close();progress(bytes);
 }catch(error){await stream.abort?.().catch(()=>{});throw error;}
}

export async function loadSessionFile(file,{progress=()=>{},format='tabula-session',acceptState=state=>Boolean(state?.workshop)}={}){
 const targets=new Map(),decoder=new TextDecoder('utf-8',{fatal:true});
 let state=null,stage=0,offset=0,buffer='',lastPaint=0,scheduled=0;
 function unpack(value){
  if(value===null||typeof value!=='object')return value;
  if(Array.isArray(value))return value.map(unpack);
  if(Object.hasOwn(value,marker)){
   const {length,type}=value,id=value[marker];
   if(!Number.isSafeInteger(id)||id<0||!Number.isSafeInteger(length)||length<0||length>file.size||
      type!=='array'&&!Object.hasOwn(types,type))throw Error('Bloc de session invalide.');
   if(!targets.has(id)){
    scheduled+=length;
    if(id!==targets.size||scheduled>file.size)throw Error('Dimensions des blocs de session invalides.');
    targets.set(id,{data:type==='array'?new Array(length):new types[type](length),type,next:0});
   }
   const target=targets.get(id);
   if(target.type!==type||target.data.length!==length)throw Error('Type ou dimensions de session incohérents.');
   return target.data;
  }
  return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,unpack(item)]));
 }
 function line(text){
  const value=text.trim();
  if(!value)return;
  if(stage===0){if(value!=='[')throw Error('Fichier de session Tabula incompatible.');stage=1;return;}
  if(stage===1){
   const header=JSON.parse(value);
   if(header.format!==format||header.version!==1)throw Error('Version de session Tabula incompatible.');
   state=unpack(header.state);stage=2;return;
  }
  if(stage===2&&value===']'){stage=3;return;}
  if(stage!==2||!value.startsWith(','))throw Error('Fichier de session incomplet ou invalide.');
  const row=JSON.parse(value.slice(1)),target=targets.get(row.id);
  if(!target||row.start!==target.next)throw Error('Bloc de session manquant ou dupliqué.');
  if(target.type==='array'){
   if(!Array.isArray(row.data)||!row.data.length||row.start+row.data.length>target.data.length)
    throw Error('Bloc de session incomplet.');
   for(const value of row.data)target.data[target.next++]=unpack(value);
  }else{
   if(typeof row.binary!=='string'||row.binary.length>175000)throw Error('Bloc numérique invalide.');
   const decoded=atob(row.binary),width=target.data.BYTES_PER_ELEMENT;
   if(!decoded.length||decoded.length%width||row.start+decoded.length/width>target.data.length)
    throw Error('Taille du bloc numérique invalide.');
   const dest=new Uint8Array(target.data.buffer,target.data.byteOffset+row.start*width,decoded.length);
   for(let i=0;i<dest.length;i++)dest[i]=decoded.charCodeAt(i);
   target.next+=decoded.length/width;
  }
 }
 try{
  while(offset<file.size){
   const count=Math.min(file.size-offset,1048576);
   if(file.readTextChunk){
    const part=await file.readTextChunk(offset,count);
    if(!part.bytes)throw Error('Fichier de session tronqué.');
    offset+=part.bytes;buffer+=part.text;
   }else{
    const bytes=file.readChunk?await file.readChunk(offset,count):new Uint8Array(await file.slice(offset,offset+count).arrayBuffer());
    if(!bytes.length)throw Error('Fichier de session tronqué.');
    offset+=bytes.length;buffer+=decoder.decode(bytes,{stream:true});
   }
   let from=0,end;
   while((end=buffer.indexOf('\n',from))>=0){line(buffer.slice(from,end));from=end+1;}
   buffer=buffer.slice(from);
   if(buffer.length>8*1048576)throw Error('Bloc de session trop volumineux.');
   if(Date.now()-lastPaint>=75){progress(offset,file.size);lastPaint=Date.now();await tick();}
  }
  line(buffer+decoder.decode());
  if(stage!==3||!acceptState(state)||[...targets.values()].some(({data,next})=>data.length!==next))throw Error('Fichier de session incomplet.');
  progress(file.size,file.size);return state;
 }finally{await file.close?.();}
}

export function cameraState(camera,controls){
 return {position:camera.position.toArray(),up:camera.up.toArray(),target:controls.target.toArray(),near:camera.near,far:camera.far};
}
export function restoreCamera(saved,camera,controls){
 if(!saved||!['position','up','target'].every(key=>saved[key]?.length===3&&saved[key].every(Number.isFinite)))return;
 camera.position.fromArray(saved.position);camera.up.fromArray(saved.up);controls.target.fromArray(saved.target);
 if(saved.near>0&&saved.far>saved.near){camera.near=saved.near;camera.far=saved.far;}
 camera.updateProjectionMatrix();controls.update();
}
