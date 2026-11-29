import {fragmentIdentity} from './gt-learning-data.js';
import {createGTRawLoader} from './gt-patch-source.js';
import {prepareGTNeighborhood} from './zone-priority-gt.js';
import {analyzePatchCandidates,calibrationContacts,probabilityCurve,predictedProbability} from './confidence-analysis.js';

const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
export const confidenceCalibrationLimits={pairs:4,patchExamples:20};

export function calibrationReport(input,{excluded=[],minExamples=4,minPairs=confidenceCalibrationLimits.pairs}={}){
 const blocked=new Set(excluded.map(fragmentIdentity)),groups=new Map();
 for(const row of input){
  const ids=row.fragments.map(fragmentIdentity).sort();
  if(ids.some(id=>blocked.has(id))||![0,1].includes(row.label)||!Number.isFinite(row.score)||row.score<0||row.score>100)continue;
  const key=JSON.stringify(ids);
  if(!groups.has(key))groups.set(key,{ids,rows:[]});
  groups.get(key).rows.push({score:row.score,label:row.label});
 }
 const pairs=[...groups.values()],samples=pairs.flatMap(pair=>pair.rows.map(row=>({...row,weight:1/pair.rows.length})));
 const positive=samples.filter(row=>row.label===1).length,negative=samples.length-positive;
 const base={pairs:pairs.length,examples:samples.length,positive,negative,validatedPairs:0,brier:null,curve:[]};
 if(pairs.length<minPairs||samples.length<minExamples||!positive||!negative)return base;
 let validatedPairs=0,error=0;const testedClasses=new Set();
 for(const held of pairs){
  const training=pairs.filter(pair=>!pair.ids.some(id=>held.ids.includes(id)));
  const curve=probabilityCurve(training.flatMap(pair=>pair.rows.map(row=>({...row,weight:1/pair.rows.length}))));
  const checks=held.rows.map(row=>({prediction:predictedProbability(curve,row.score),trueLabel:row.label})).filter(row=>row.prediction!==null);
  if(!checks.length)continue;
  validatedPairs++;
  for(const row of checks)testedClasses.add(row.trueLabel);
  error+=checks.reduce((sum,row)=>sum+(row.prediction-row.trueLabel)**2,0)/checks.length;
 }
 return {...base,validatedPairs,brier:validatedPairs?error/validatedPairs:null,
  curve:validatedPairs>=2&&testedClasses.size===2?probabilityCurve(samples):[]};
}

export async function patchCalibrationFromGT(bank,settings,options){
 const {weights,tolerance,zoneLimit,pairLimit,minSize,excluded,cancelled=()=>false,progress=()=>{}}=options;
 const blocked=new Set(excluded.map(fragmentIdentity)),seen=new Set(),samples=[],loadRaw=createGTRawLoader();
 let unavailable=0;
 for(const [i,gt] of bank.slice().reverse().entries()){
  if(cancelled())throw Error('Calibration annulée.');
  const fragments=gt.fragments.map(f=>fragmentIdentity(f.name)),key=JSON.stringify(fragments.slice().sort());
  if(seen.has(key)||fragments.some(name=>blocked.has(name)))continue;
  const status=text=>progress(`GT ${i+1} / ${bank.length} · ${text}`);
  try{
   status('Reconstruction des candidats annotés…');
   const ctx=await prepareGTNeighborhood(gt,settings,{minSize,tolerance,cancelled,progress:status,loadRaw});
   if(!ctx?.result.blocks.length)continue;
   const blocks=ctx.result.blocks.slice(0,zoneLimit);
   const analysis=await analyzePatchCandidates(blocks,ctx,{weights,limit:pairLimit,tolerance,cancelled,
    progress:(n,t)=>status(`Géométrie des candidats ${n} / ${t}`)});
   const data=calibrationContacts(analysis.evaluated,ctx.labels,ctx.models[1].state.center,2*tolerance,analysis.selected);
   if(data.length){seen.add(key);for(const sample of data)samples.push({...sample,fragments});}
  }catch(error){if(cancelled())throw error;unavailable++;}
  await tick();
 }
 return {...calibrationReport(samples,{excluded,minExamples:confidenceCalibrationLimits.patchExamples}),unavailable};
}
