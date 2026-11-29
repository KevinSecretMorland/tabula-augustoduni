import {predictionPointLabels} from './correspondence-geometry.js';
const tick=()=>new Promise(resolve=>{if(typeof MessageChannel==='undefined'){setTimeout(resolve,0);return;}const channel=new MessageChannel();channel.port1.onmessage=()=>{channel.port1.close();channel.port2.close();resolve();};channel.port2.postMessage(0);});
// Shared by inference and streamed prediction-file loading. No model is needed
// to rebuild the small per-fragment indexes from already computed scores.
export function createPredictionSummary(aCount,bCount,threshold=.5,scores=null){
 const count=aCount*bCount,bestA=new Float32Array(aCount).fill(NaN),bestB=new Float32Array(bCount).fill(NaN),minA=new Float32Array(aCount).fill(NaN),minB=new Float32Array(bCount).fill(NaN),unknownA=new Uint8Array(aCount),unknownB=new Uint8Array(bCount),candidateK=3,candidateA={k:candidateK,ids:new Int32Array(aCount*candidateK).fill(-1),scores:new Float32Array(aCount*candidateK).fill(NaN)},candidateB={k:candidateK,ids:new Int32Array(bCount*candidateK).fill(-1),scores:new Float32Array(bCount*candidateK).fill(NaN)};
 let positive=0,negative=0,unknown=0;
 function candidate(list,index,id,value){const at=index*candidateK;if(list.ids[at+candidateK-1]!==-1&&value<=list.scores[at+candidateK-1])return;let slot=0;while(slot<candidateK&&list.ids[at+slot]!==-1&&list.scores[at+slot]>=value)slot++;if(slot===candidateK)return;for(let j=candidateK-1;j>slot;j--){list.ids[at+j]=list.ids[at+j-1];list.scores[at+j]=list.scores[at+j-1];}list.ids[at+slot]=id;list.scores[at+slot]=value;}
 return {add(i,value){const a=Math.floor(i/bCount),b=i%bCount;if(scores)scores[i]=value;if(Number.isFinite(value)){candidate(candidateA,a,b,value);candidate(candidateB,b,a,value);if(!Number.isFinite(minA[a])||value<minA[a])minA[a]=value;if(!Number.isFinite(minB[b])||value<minB[b])minB[b]=value;if(!Number.isFinite(bestA[a])||value>bestA[a])bestA[a]=value;if(!Number.isFinite(bestB[b])||value>bestB[b])bestB[b]=value;if(value>=threshold)positive++;else negative++;}else{unknown++;unknownA[a]=1;unknownB[b]=1;}},finish(){return {count,bCount,scores,candidateA,candidateB,bestA,bestB,minA,minB,unknownA,unknownB,positive,negative,unknown,threshold};}};
}
export async function globalPredictions({aCount,bCount,pairAt,score,threshold=.5,cancelled=()=>false,progress=()=>{},maxStoredBytes=128*1024*1024,batchAt=null,onCount=()=>{}}){
 const count=aCount*bCount;let scores=null;if(count*4<=maxStoredBytes)try{scores=new Float32Array(count);}catch{}
 const summary=createPredictionSummary(aCount,bCount,threshold,scores);
 onCount(0,count);
 if(batchAt){for(let start=0;start<count;start+=65536){if(cancelled())throw Error('Prédictions globales annulées');const size=Math.min(65536,count-start),values=await batchAt(start,size);if(values.length!==size)throw Error('Lot de prédictions incomplet.');for(let i=0;i<size;i++)summary.add(start+i,values[i]);onCount(start+size,count);progress(`Prédictions globales ${Math.min(start+size,count)}/${count} · indépendantes du paquet affiché`);await tick();}return summary.finish();}
 for(let i=0;i<count;i++){if(cancelled())throw Error('Prédictions globales annulées');summary.add(i,Math.fround(score(pairAt(i))));if(i%512===0){onCount(i+1,count);progress(`Prédictions globales ${i}/${count} · indépendantes du paquet affiché`);await tick();}}
 onCount(count,count);
 return summary.finish();
}
export function globalFragmentLabels(sets,predictions,threshold){return predictionPointLabels(sets.map((patches,f)=>{const best=f?predictions.bestB:predictions.bestA,unknown=f?predictions.unknownB:predictions.unknownA;return patches.map((patch,i)=>({patch,label:Number.isFinite(best[i])&&best[i]>=threshold?1:unknown?.[i]?-1:Number.isFinite(best[i])?0:-1}));}));}
