// JSON tokens are consumed into bounded text blocks. Never stringify an entire
// geometry dictionary or collection at once; the final Blob holds UTF-8 bytes.
export function* jsonTokens(value){
 if(value===null||typeof value!=='object'){yield JSON.stringify(value)??'null';return;}
 if(Array.isArray(value)||ArrayBuffer.isView(value)){yield '[';for(let i=0;i<value.length;i++){if(i)yield ',';yield* jsonTokens(value[i]);}yield ']';return;}
 yield '{';let first=true;for(const key of Object.keys(value)){const v=value[key];if(v===undefined||typeof v==='function'||typeof v==='symbol')continue;if(!first)yield ',';first=false;yield JSON.stringify(key)+':';yield* jsonTokens(v);}yield '}';
}
export function* boundedJSONChunks(tokens,limit=65536){let buffer='';for(const token of tokens){if(buffer.length+token.length<=limit){buffer+=token;continue;}let position=0;if(buffer){yield buffer;buffer='';}while(position+limit<=token.length){let end=position+limit;const code=token.charCodeAt(end-1);if(code>=0xD800&&code<=0xDBFF)end--;yield token.slice(position,end);position=end;}buffer=token.slice(position);}if(buffer)yield buffer;}
export async function writeJSONChunks(chunks,{stream=null,progress=()=>{},cancelled=()=>false}={}){const parts=[];let bytes=0,count=0;try{for(const chunk of chunks){if(cancelled())throw Error('Sauvegarde annulée');const part=new Blob([chunk],{type:'application/json'});bytes+=part.size;if(stream)await stream.write(part);else parts.push(part);if(++count%8===0){progress(bytes);await new Promise(resolve=>setTimeout(resolve,0));}}if(stream){await stream.close();progress(bytes);return null;}progress(bytes);return new Blob(parts,{type:'application/json'});}catch(error){if(stream?.abort)await stream.abort().catch(()=>{});throw error;}}

export async function openNativeGTStream(bridge=globalThis.window?.webkit?.messageHandlers?.gtFileStream,name='tabula-GT.json'){
 if(!bridge)return null;const result=await bridge.postMessage({op:'begin',name});if(result?.cancelled){const error=new Error('Enregistrement annulé');error.name='AbortError';throw error;}const id=result?.id;if(!id)throw Error('Impossible d’ouvrir le fichier GT.');return {writeText:async text=>bridge.postMessage({op:'append',id,text}),write:async blob=>bridge.postMessage({op:'append',id,text:await blob.text()}),close:async()=>bridge.postMessage({op:'close',id}),abort:async()=>bridge.postMessage({op:'abort',id})};
}
