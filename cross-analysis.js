import {levelComparisonState} from './correspondence-leveling.js?v=shared-z-reference';
import {automaticSliceSpacing,partitionLogicalMax} from './cloud-slices.js';
import {fragmentCircleScale} from './automatic-circles.js';
import {comparisonPatches,bestCorrespondences,complementarityError,complementarityScore} from './correspondence-analysis.js?v=straight-zones';
import {passesCurvature} from './correspondence-filters.js';
import {neighborhoodBlocks} from './neighborhood-blocks.js';
import {groupSimilarZones} from './neighborhood-groups.js';
import {createZoneStraightnessFilter,filterStraightZones} from './zone-straight-filter.js?v=dominant-run';
import {estimateAutomaticOverlap} from './automatic-overlap.js';
import {orderZones} from './neighborhood-order.js';
import {orderZonePriorities,orderZoneWeights,zoneContact,zoneDistances} from './zone-priorities.js';
import {analyzeAssemblies,analyzePatchCandidates,confidenceWeights} from './confidence-analysis.js';
import {independentGTs,trainGTBank} from './gt-bank-learning.js';
import {globalPredictions} from './global-predictions.js';
import {createHybridPredictions,GPUFallback} from './hybrid-predictions.js';

export function crossCatalog(entries){
 const best=new Map();
 for(const entry of entries){
  const filename=entry.name.split(/[\\/]/).at(-1);
  const match=/^(.*?)_+ver(\d+)_+(align\.mat$|xyz\+.*$)/i.exec(filename);
  const name=match?.[1]??filename.replace(/\.[^.]+$/,'');
  const key=match?name.toLowerCase():entry.name.toLowerCase();
  const version=Number(match?.[2]??0),aligned=Boolean(match&&/^align/i.test(match[3]));
  const priority=aligned?(version===1?3:2):1;
  const previous=best.get(key);
  if(!previous||priority>previous.priority||(priority===previous.priority&&(version>previous.version||(version===previous.version&&entry.name.localeCompare(previous.entry.name)<0)))){
   best.set(key,{entry:{...entry,shortName:name},priority,version});
  }
 }
 const catalog=[...best.values()].map(item=>item.entry);
 const brief=entry=>entry.shortName.replace(/_\d{1,2}-[a-z]{3}-\d{4}$/i,'');
 const frequencies=new Map();
 for(const entry of catalog)frequencies.set(brief(entry),(frequencies.get(brief(entry))??0)+1);
 for(const entry of catalog)if(frequencies.get(brief(entry))===1)entry.shortName=brief(entry);
 return catalog.sort((a,b)=>a.shortName.localeCompare(b.shortName,'fr',{numeric:true})||a.name.localeCompare(b.name));
}

export function crossPairIndex(a,b){
 const end=Math.max(a,b);
 return end*(end-1)/2+Math.min(a,b);
}

export function* crossPairJobs(count,tileSize=8){
 for(let aStart=0;aStart<count;aStart+=tileSize){
  for(let bStart=aStart;bStart<count;bStart+=tileSize){
   for(let a=aStart;a<Math.min(count,aStart+tileSize);a++){
    for(let b=Math.max(a+1,bStart);b<Math.min(count,bStart+tileSize);b++)yield [a,b];
   }
  }
 }
}

// Patch neighborhoods can outgrow the source clouds. Keep a bounded working set.
class WorkingSet {
 constructor(limit){this.limit=limit;this.items=new Map();this.bytes=0;}
 get(key){
  const cached=this.items.get(key);
  if(!cached)return undefined;
  this.items.delete(key);this.items.set(key,cached);
  return cached.value;
 }
 put(key,value,bytes){
  while(this.bytes+bytes>this.limit&&this.items.size){
   const oldest=this.items.keys().next().value;
   this.bytes-=this.items.get(oldest).bytes;this.items.delete(oldest);
  }
  if(bytes<=this.limit){this.items.set(key,{value,bytes});this.bytes+=bytes;}
  return value;
 }
}

export function createCrossEngine(settings,{loadRaw,bank=[],frame=null,zoneStraightnessVersion=2}){
 const clouds=new WorkingSet(32*1024**2),patchCache=new WorkingSet(96*1024**2);
 const cloudErrors=new Map(),modelsByBank=new Map();
 const {workshop,match,coherence}=settings;
 async function model(entry){
  const cached=clouds.get(entry.file);
  if(cached)return cached;
  if(cloudErrors.has(entry.file))throw cloudErrors.get(entry.file);
  try{
   const raw=await loadRaw(entry);
   if(!raw?.length||raw.length%3)throw Error('Nuage source absent ou invalide.');
   const center=entry.bounds[0].map((value,d)=>(value+entry.bounds[1][d])/2);
   const source={raw,entry,axis:2,gap:0,center};
   const state=frame?levelComparisonState(source,frame):source;
   if(!frame){
    state.bands=partitionLogicalMax(raw,2,automaticSliceSpacing(raw,2).spacing);
    state.count=state.bands.counts.length;
    // The scene and geometric contact both subtract center. Keep the original Z datum.
    center[2]=0;
   }
   const value={state,neighborhood:workshop.neighborhood,stride:workshop.stride,width:workshop.width,
    visible:workshop.resolutions,autoCircle:workshop.autoCircle,rotationZ:0};
   if(value.autoCircle)value.autoCircleLength=fragmentCircleScale(state);
   return clouds.put(entry.file,value,state.raw.byteLength+state.bands.ids.byteLength+state.bands.counts.byteLength);
  }catch(error){
   const failure=Error(entry.name+' · '+error.message);
   cloudErrors.set(entry.file,failure);throw failure;
  }
 }
 async function patches(model,length,{progress,cancelled}){
  const key=JSON.stringify([model.state.entry.file,length,model.width]);
  const cached=patchCache.get(key);
  if(cached)return cached;
  const list=await comparisonPatches({...model,autoCircleLength:length},(done,info)=>
   progress(`${model.state.entry.shortName} · patchs 2D+ · ${info?.completed??done}${info?.total?' / '+info.total:''}`),
   cancelled,{minPatchBend:match.minBend});
  // Account for arrays and shared piece records as well as the point memberships.
  const pieces=new Set(),bytes=list.reduce((sum,patch)=>{
   for(const piece of patch.pieces)pieces.add(piece);
   return sum+480+patch.indices.length*8+patch.pieces.length*16;
  },0);
  const total=[...pieces].reduce((sum,piece)=>sum+480+8*(piece.indices.length+piece.angles.length+piece.curvatures.length),bytes);
  return patchCache.put(key,list,total);
 }
 async function classifier(entries,{cancelled,progress}){
  if(!match.useGT)return null;
  const {included}=independentGTs(bank,entries.map(entry=>entry.name),match.excludeGT);
  if(!included.length)throw Error('Aucune GT indépendante disponible pour cette paire.');
  const key=included.map(gt=>bank.indexOf(gt)).join(',');
  if(modelsByBank.has(key)){
   const cached=modelsByBank.get(key);
   modelsByBank.delete(key);modelsByBank.set(key,cached);return cached;
  }
  const fitted=await trainGTBank(included,{...match,progress,cancelled});
  if(modelsByBank.size>=2)modelsByBank.delete(modelsByBank.keys().next().value);
  modelsByBank.set(key,fitted);return fitted;
 }
 async function learnedSeeds(sets,fitted,progress,cancelled){
  const options={aCount:sets[0].length,bCount:sets[1].length,score:pair=>fitted.scorePair(pair),
   pairAt:index=>({a:sets[0][Math.floor(index/sets[1].length)],b:sets[1][index%sets[1].length]}),
   cancelled,progress,maxStoredBytes:0};
  const native=globalThis.window?.webkit?.messageHandlers;
  let engine;
  try{
   if(native?.predictionCPU||native?.predictionGPU&&match.gpu){
    engine=await createHybridPredictions({sets,metricContext:fitted.metricContext,nativeModel:native.predictionCPU?fitted.nativeSpec:null,
     scoreGroups:fitted.scoreGroups,scoreGroupsGPU:fitted.scoreGroupsGPU,enabled:match.gpu,progress,cancelled});
    options.batchAt=(start,count)=>engine.batch(start,count);
   }
   let summary;
   try{summary=await globalPredictions(options);}
   catch(error){
    if(cancelled()||!(error instanceof GPUFallback))throw error;
    engine.disableGPU(error.message);
    summary=await globalPredictions(options);
   }
   const seeds=[];
   for(const [f,{ids,scores,k}] of [summary.candidateA,summary.candidateB].entries()){
    for(let i=0;i<ids.length;i++)if(ids[i]>=0){
     const own=Math.floor(i/k);
     seeds.push({a:f?ids[i]:own,b:f?own:ids[i],quality:scores[i]});
    }
   }
   return seeds;
  }finally{await engine?.close();}
 }
 async function compare(entries,{progress=()=>{},cancelled=()=>false,details=false,onModels=()=>{},previousOverlap}={}){
  const models=[];
  for(const entry of entries){models.push(await model(entry));if(cancelled())throw Error('Calcul annulé.');}
  // The profiles must have the same number of layers. The full Z partitions
  // retain their own counts and spacing when a small fragment limits the band.
  const width=Math.min(workshop.width,...models.map(({state})=>state.count));
  for(const [i,item] of models.entries())models[i]={...item,width};
  onModels(models);
  const lengths=models.map(model=>model.autoCircleLength).filter(value=>value>0),length=lengths.length?Math.min(...lengths):0;
  const sets=[];
  for(const item of models)sets.push(await patches(item,length,{progress,cancelled}));
  const raws=models.map(model=>model.state.raw),patchMaps=sets.map(list=>new Map(list.map(patch=>[patch.id,patch])));
  if(sets.some(list=>!list.length))throw Error('Aucun patch valide sur un des fragments. Vérifiez les réglages de l’atelier.');
  const {method,weights,familyMethods}=match;
  const report=(done,total,info)=>progress(info?.text??`Correspondances · ${done} / ${total}`);
  const {pairs,scales}=await bestCorrespondences(...sets,match.candidates,weights,report,cancelled,method,familyMethods);
  const fitted=await classifier(entries,{cancelled,progress});
  const seeds=pairs.map(pair=>({a:pair.a.id,b:pair.b.id,quality:fitted?undefined:pair.score/100}));
  if(fitted)for(const seed of await learnedSeeds(sets,fitted,progress,cancelled))seeds.push(seed);
  const ctx={sets,raws,models,patchMaps,priorityDistances:zoneDistances(sets,scales,match)};
  const allowed=patch=>passesCurvature(patch,match.minLocal,match.minPatch);
  const quality=pair=>fitted?fitted.scorePair(pair):complementarityScore(complementarityError(pair.a,pair.b,scales,weights,method).incompatibility)/100;
  const found=await neighborhoodBlocks({...ctx,seeds,quality,allowed,minQuality:coherence.minQuality,minSize:coherence.minSize,cancelled,progress});
  found.blocks.forEach((block,i)=>block.zoneId=i+1);
  let overlapThreshold=null,blocks=found.blocks;
  if(coherence.group&&blocks.length>1){
   if(previousOverlap===undefined){
    const estimate=await estimateAutomaticOverlap(blocks,sets,raws,{cancelled,progress:(n,total,message)=>{
     progress(`Recouvrement automatique · ${Math.round(100*n/Math.max(1,total))} % · ${message}`);
    }});
    if(estimate.found)overlapThreshold=estimate.threshold;
   }else overlapThreshold=previousOverlap;
   if(overlapThreshold!==null){
    progress(`Regroupement · seuil estimé à ${overlapThreshold} %`);
    blocks=await groupSimilarZones(blocks,sets,raws,{threshold:overlapThreshold/100,priority:100,cancelled,progress});
   }
  }
  const keepZone=createZoneStraightnessFilter(models,patchMaps,zoneStraightnessVersion?match.minBend:0,{dominantRuns:zoneStraightnessVersion>=2});
  blocks=await filterStraightZones(blocks,keepZone,{cancelled,progress});
  const tolerance=coherence.tolerance,centers=models.map(model=>model.state.center);
  const calculateContact=async block=>{
   if(block.mechanicalContact)return;
   try{block.mechanicalContact=await zoneContact(block,patchMaps,raws,centers,[0,0],tolerance,{cancelled});}
   catch(error){if(cancelled())throw error;block.mechanicalContact={error:error.message};}
  };
  if(['weighted','priority','geometryAsc','geometryDesc'].includes(coherence.order)){
   for(const [i,block] of blocks.entries()){
    if(cancelled())throw Error('Calcul annulé.');
    await calculateContact(block);
    if(i%8===0){
     progress(`Contact des zones · ${i+1} / ${blocks.length}`);
     await new Promise(resolve=>setTimeout(resolve,0));
    }
   }
  }
  if(coherence.order==='weighted')blocks=orderZoneWeights(blocks,coherence.weights,ctx.priorityDistances);
  else if(coherence.order==='priority')blocks=orderZonePriorities(blocks,coherence.priorities,ctx.priorityDistances);
  else blocks=orderZones(blocks,sets,raws,coherence.order);
  blocks=blocks.slice(0,coherence.zones);
  const assembly=await analyzeAssemblies(blocks,ctx,{tolerance,cancelled,calculateContact,
   progress:(i,n,phase)=>progress(`${phase==='placements'?'Placements XY':'Compatibilité géométrique'} · ${i} / ${n}`)});
  if(!details)return {score:assembly.score,overlapThreshold};
  const analysis=await analyzePatchCandidates(blocks,ctx,{weights:confidenceWeights(coherence.weights),
   limit:coherence.patchPairs,tolerance,cancelled,progress:(i,n)=>progress(`Confiance des patchs · ${i} / ${n}`)});
  const best=analysis.evaluated.filter(row=>analysis.selected.has(row.a+'|'+row.b)).slice(0,10);
  return {models,patchMaps,assembly,overlapThreshold,rows:best};
 }
 return {compare};
}
