import {createPredictionSummary} from './global-predictions.js';
const tick=()=>new Promise(r=>setTimeout(r,0));
export function sparsePredictionView(aCount,bCount,values,threshold=.5){const count=aCount*bCount,summary=createPredictionSummary(aCount,bCount,threshold);const seenA=new Uint32Array(aCount),seenB=new Uint32Array(bCount);for(const [i,v]of values){summary.add(i,v);if(Number.isFinite(v)){seenA[Math.floor(i/bCount)]++;seenB[i%bCount]++;}}const result=summary.finish();result.unknown=count-seenA.reduce((a,b)=>a+b,0);for(let i=0;i<aCount;i++)result.unknownA[i]= +(seenA[i]<bCount);for(let i=0;i<bCount;i++)result.unknownB[i]= +(seenB[i]<aCount);const scores=new Proxy({length:count,subarray(start,end){const a=new Float32Array(end-start).fill(NaN);for(let i=start;i<end;i++)if(values.has(i))a[i-start]=values.get(i);return a;}},{get(target,key){if(typeof key==='string'&&/^\d+$/.test(key))return values.get(Number(key))??NaN;return target[key];}});const displayIndices=[...values.keys()].filter(i=>Number.isFinite(values.get(i))).sort((a,b)=>values.get(b)-values.get(a)||a-b);return {...result,scores,refined:true,evaluated:displayIndices.length,displayIndices};}
function selectByBudget(top, borderline, cap){
 const ranked=[...top.values()].sort((a,b)=>b.score-a.score||a.id-b.id);
 const near=[...borderline].filter(Boolean).sort((a,b)=>a.distance-b.distance||a.id-b.id);
 const selected=new Set(),topLimit=near.length?Math.max(1,Math.floor(cap*.8)):cap;
 for(const {id} of ranked){if(selected.size>=topLimit)break;selected.add(id);}
 for(const {id} of near){if(selected.size>=cap)break;selected.add(id);}
 for(const {id} of ranked){if(selected.size>=cap)break;selected.add(id);}
 return [...selected];
}

// Oversized calculations already retain the best pairs in each direction.
// The threshold reserve can only rank pairs represented in those indexes.
function selectFromSummary(global,{k,cap,floor,threshold}){
 const top=new Map(),borderline=[],scores=new Map();
 const {candidateA,candidateB,bCount}=global;
 for(const [fragment,candidates] of [candidateA,candidateB].entries()){
  for(let offset=0;offset<candidates.ids.length;offset+=candidates.k){
   const own=offset/candidates.k;
   let nearest=null;
   for(let rank=0;rank<candidates.k;rank++){
    const other=candidates.ids[offset+rank],score=candidates.scores[offset+rank];
    if(other<0||!Number.isFinite(score)||score<floor)continue;
    const id=fragment?other*bCount+own:own*bCount+other;
    scores.set(id,score);
    if(rank<k)top.set(id,{id,score});
    const distance=Math.abs(score-threshold);
    if(!nearest||distance<nearest.distance)nearest={id,distance};
   }
   if(nearest)borderline.push(nearest);
  }
 }
 return {indices:selectByBudget(top,borderline,cap),scoreAt:i=>scores.get(i)??NaN,summaryLimit:Math.min(candidateA.k,candidateB.k)};
}

// Select in both directions independently of feature-space packets.
export async function refinementCandidates(global,{k=3,cap=2000,floor=.15,threshold=.5,cancelled=()=>false,progress=()=>{}}={}){
 if(cancelled())throw Error('Affinement annulé.');
 if(!global?.scores){
  if(!global?.candidateA||!global.candidateB)throw Error('Calculez ou chargez les prédictions du premier modèle pour la paire courante.');
  return selectFromSummary(global,{k,cap,floor,threshold});
 }
 const {scores,bCount,count}=global,aCount=count/bCount;
 const A=Array.from({length:aCount},()=>[]),B=Array.from({length:bCount},()=>[]);
 const borderA=new Array(aCount),borderB=new Array(bCount);
 function insert(list,id,score){
  let pos=0;
  while(pos<list.length&&list[pos].score>=score)pos++;
  if(pos<k){list.splice(pos,0,{id,score});if(list.length>k)list.pop();}
 }
 for(let i=0;i<count;i++){
  const score=scores[i];
  if(Number.isFinite(score)&&score>=floor){
   const a=Math.floor(i/bCount),b=i%bCount,distance=Math.abs(score-threshold);
   insert(A[a],i,score);insert(B[b],i,score);
   if(!borderA[a]||distance<borderA[a].distance)borderA[a]={id:i,distance};
   if(!borderB[b]||distance<borderB[b].distance)borderB[b]={id:i,distance};
  }
  if(i%65536===0){if(cancelled())throw Error('Affinement annulé.');progress(i,count);await tick();}
 }
 const top=new Map();
 for(const list of [...A,...B])for(const row of list)top.set(row.id,row);
 return {indices:selectByBudget(top,[...borderA,...borderB],cap),scoreAt:i=>scores[i],summaryLimit:null};
}
