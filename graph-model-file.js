import {openNativeGTStream,jsonTokens,boundedJSONChunks,writeJSONChunks} from './gt-json-stream.js';
export async function saveGraphLearning(content,{bridge=globalThis.window?.webkit?.messageHandlers?.gtFileStream,picker=globalThis.window?.showSaveFilePicker?.bind(globalThis.window),download=null}={}){
 const name=content.format==='tabula-tree-refinement'?'tabula-affinement-arbres.json':content.model?.format==='tabula-gt-knn-model'?'tabula-apprentissage-base-GT.json':'tabula-apprentissage-graphe.json';
 let stream=await openNativeGTStream(bridge,name);
 if(!stream&&picker){const handle=await picker({suggestedName:name,types:[{description:'Apprentissage du graphe JSON',accept:{'application/json':['.json']}}]});stream=await handle.createWritable();}
 const blob=await writeJSONChunks(boundedJSONChunks(jsonTokens(content)),{stream});
 if(stream)return true;
 if(download)download(blob,name);else{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
 return false;
}
