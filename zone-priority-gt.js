import {descriptorProfiles,featureScales,complementarityError,complementarityScore} from './correspondence-analysis.js';
import {prepareFamilyMetrics} from './mixed-distances.js';
import {fragmentIdentity} from './gt-learning-data.js';
import {createGTRawLoader,restoreGTPatch} from './gt-patch-source.js';
import {neighborhoodBlocks} from './neighborhood-blocks.js';
import {suggestZonePriorities,suggestZoneWeights,zonePriorityValues,zoneContact,zoneDistances} from './zone-priorities.js';

const key=(a,b)=>a+'|'+b;
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const cancelledError=()=>Error('Recherche annulée.');

export async function prepareGTNeighborhood(gt,settings,{minSize=5,cancelled=()=>false,progress=()=>{},loadRaw=createGTRawLoader(),findZones=neighborhoodBlocks}={}){
 const {descriptors,examples}=gt.learning??{};
 if(!descriptors?.every(list=>list.length)||!examples?.length||!gt.rows)return null;
 const classes=new Set();
 for(let i=5;i<gt.rows.length&&classes.size<2;i+=12){
  const label=gt.rows[i];
  if(label===0||label===1)classes.add(label);
 }
 if(classes.size<2)return null;
 const data=await Promise.all(gt.fragments.map(loadRaw)),raws=data.map(item=>item.raw);
 const sets=[[],[]],maps=[new Map(),new Map()];
 for(let f=0;f<2;f++)for(const [i,descriptor] of descriptors[f].entries()){
  if(cancelled())throw cancelledError();
  try{
   const patch=await restoreGTPatch(descriptor,raws[f]);
   if(patch.pieces.length&&patch.anchor>=0&&patch.anchor*3+2<raws[f].length){
    maps[f].set(descriptor.id,patch);sets[f].push(patch);
   }
  }catch(error){if(cancelled())throw error;}
  if((i+1)%128===0){progress(`Géométrie F${f+1} · ${i+1} / ${descriptors[f].length}`);await tick();}
 }
 if(sets.some(list=>!list.length))return null;
 const scales=featureScales(...sets);
 if(settings.method==='mixed')prepareFamilyMetrics(...sets,scales,settings.familyMethods,descriptorProfiles);
 const labels=new Map(),seeds=[],seedKeys=new Set();
 for(const [i,row] of examples.entries()){
  if(cancelled())throw cancelledError();
  const {patchF1:a,patchF2:b,gtRow}=row,A=maps[0].get(a),B=maps[1].get(b),at=(gtRow-1)*12;
  if(A&&B&&A.anchor+1===gt.rows[at+1]&&B.anchor+1===gt.rows[at]&&descriptorProfiles(A).length===descriptorProfiles(B).length){
   const k=key(a,b),label=gt.rows[at+5];
   if(!seedKeys.has(k)){seedKeys.add(k);seeds.push({a,b});}
   if(label===0||label===1)labels.set(k,labels.has(k)&&labels.get(k)!==label?-1:label);
  }
  if((i+1)%4096===0)await tick();
 }
 if(!seeds.length)return null;
 // Archived GT supplies sparse pairs, not the original graph predictions.
 // Generate runs with both classes together and no label-dependent cutoff.
 const quality=({a,b})=>descriptorProfiles(a).length===descriptorProfiles(b).length?
  complementarityScore(complementarityError(a,b,scales,settings.weights,settings.method).incompatibility)/100:NaN;
 const result=await findZones({sets,raws,seeds,quality,minSize,minQuality:0,cancelled,progress});
 return {result,labels,sets,raws,patchMaps:maps,models:data.map(row=>({state:{center:row.center}})),
  priorityDistances:zoneDistances(sets,scales,settings)};
}

async function annotatedZones(gt,settings,options){
 const prepared=await prepareGTNeighborhood(gt,settings,options);
 if(!prepared)return [];
 const {result,labels,patchMaps:maps,raws,models,priorityDistances:distances}=prepared;
 const {tolerance,cancelled,progress,calculateContact}=options;
 const zones=[],centers=models.map(model=>model.state.center);
 for(const [i,block] of result.blocks.entries()){
  if(cancelled())throw cancelledError();
  let pos=0,neg=0;
  for(const {a,b} of block.pairs){const y=labels.get(key(a,b));if(y===1)pos++;else if(y===0)neg++;}
  if(pos+neg<Math.max(2,Math.ceil(block.pairs.length/2))||pos===neg)continue;
  try{block.mechanicalContact=await calculateContact(block,maps,raws,centers,[0,0],tolerance,{cancelled});}
  catch(error){if(cancelled())throw error;}
  zones.push({positive:pos>neg,index:i,score:block.score,values:zonePriorityValues(block,distances)});
  if(zones.length%8===0){progress(`Critères des zones · ${i+1} / ${result.blocks.length}`);await tick();}
 }
 return zones;
}

export async function prioritiesFromGT(bank,currentNames,settings,{
 minSize=5,tolerance=.1,mode='priority',cancelled=()=>false,progress=()=>{},loadRaw=createGTRawLoader(),
 findZones=neighborhoodBlocks,calculateContact=zoneContact
}={}){
 if(!bank.length)throw Error('Chargez la base Ground Truth dans Correspondances.');
 const current=new Set(currentNames.map(fragmentIdentity)),pairs=[],accepted=new Set();
 let unavailable=0,withoutZones=0,excluded=0,skippedDuplicates=0;
 const errors=[];
 // A revised GT for the same physical pair counts only once.
 const ordered=bank.slice().reverse();
 for(const [i,gt] of ordered.entries()){
  if(cancelled())throw cancelledError();
  const fragments=gt.fragments.map(f=>fragmentIdentity(f.name));
  if(fragments.some(name=>current.has(name))){excluded++;continue;}
  const id=JSON.stringify(fragments.slice().sort());
  if(accepted.has(id)){skippedDuplicates++;continue;}
  const status=text=>progress(`GT ${i+1} / ${bank.length} · ${text}`);
  status('Reconstruction des zones annotées…');
  try{
   const zones=await annotatedZones(gt,settings,{minSize,tolerance,cancelled,progress:status,loadRaw,findZones,calculateContact});
   if(!zones.some(z=>z.positive)||!zones.some(z=>!z.positive)){withoutZones++;continue;}
   pairs.push({fragments,zones});accepted.add(id);
  }catch(error){if(cancelled())throw error;unavailable++;if(errors.length<2)errors.push(error.message);}
 }
 const coverage=`${pairs.length} paires GT avec zones des deux classes · ${excluded} GT liées aux fragments courants exclues · ${withoutZones} sans zones annotées des deux classes · ${unavailable} sources ou GT indisponibles`;
 if(pairs.length<2)throw Error(`${coverage}. Il faut au moins deux paires indépendantes exploitables. ${errors.join(' ')}`.trim());
 const weighted=mode==='weighted',suggest=weighted?suggestZoneWeights:suggestZonePriorities;
 const result=await suggest(pairs,{cancelled,progress:(n,t,count)=>progress(`Test de ${count.toLocaleString('fr-FR')} ${weighted?'jeux de poids':'ordres'} · ${n} / ${t} paires GT`)});
 return {...result,coverage,excluded,unavailable,withoutZones,skippedDuplicates,trainingFragments:[...new Set(pairs.flatMap(pair=>pair.fragments))]};
}
