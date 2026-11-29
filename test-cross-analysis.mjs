import assert from 'node:assert/strict';
import {crossCatalog,crossPairIndex,crossPairJobs,createCrossEngine} from './src/cross-analysis.js';
import {leveledComparisonFrame} from './src/correspondence-leveling.js';

const rawVersion='DEMO-41-1_01-Jan-2020_ver1_XYZ+_newZ_nb_clean.mat';
const alignedVersion='DEMO-41-1_01-Jan-2020_ver1__Align.mat';
const secondFragment='DEMO-41-2_01-Jan-2020_ver1_XYZ+_newZ_nb_clean.mat';
const entries=[
 {name:rawVersion,file:'raw.bin'},
 {name:alignedVersion,file:'a.bin'},
 {name:secondFragment,file:'b.bin'}
].map(entry=>({...entry,bounds:[[-5,-5,0],[5,5,2]]}));
for(const input of [entries,entries.toReversed()]){
 assert.deepEqual(crossCatalog(input).map(entry=>entry.name),[alignedVersion,secondFragment]);
}
for(const count of [0,1,2,8,9,17,31]){
 const indexes=[...crossPairJobs(count)].map(([a,b])=>{
  assert(a<b&&b<count);
  assert.equal(crossPairIndex(a,b),crossPairIndex(b,a));
  return crossPairIndex(a,b);
 }).sort((a,b)=>a-b);
 assert.deepEqual(indexes,Array.from({length:count*(count-1)/2},(_,i)=>i));
}

const scan=layers=>Float64Array.from([...Array.from({length:layers*36},(_,i)=>{
 const theta=(i%36)*2*Math.PI/36;
 return [5*Math.cos(theta),5*Math.sin(theta)*(1+.05*Math.cos(theta*3)),Math.floor(i/36)];
}).flat(),5,0,layers]);
const raw=scan(3);
const settings={
 workshop:{neighborhood:5,stride:1,width:3,resolutions:[0],autoCircle:false},
 match:{method:'rms',weights:[0,0,1],familyMethods:['rms','rms','rms'],minBend:0,minLocal:0,minPatch:0,candidates:3,useGT:false},
 coherence:{tolerance:.3,minSize:3,minQuality:.1,group:false,zones:20,patchPairs:30,weights:[40,25,15,10,10],order:'score'}
};
let loaded=0;
const engine=createCrossEngine(settings,{loadRaw:async()=>{loaded++;return raw;}});
const inputs=crossCatalog(entries);
const {score,overlapThreshold}=await engine.compare(inputs);
assert.equal(overlapThreshold,null);
const detail=await engine.compare(inputs,{details:true});
assert(Number.isFinite(score)&&score>0);
assert.equal(score,detail.assembly.score);
assert.equal(loaded,2);
assert(detail.rows.length>0&&detail.rows.length<=10);
assert(detail.rows.every((row,i)=>i===0||detail.rows[i-1].score>=row.score));
assert(detail.rows.every(row=>detail.patchMaps[0].has(row.a)&&detail.patchMaps[1].has(row.b)));
await assert.rejects(()=>engine.compare(inputs,{cancelled:()=>true}),/annulé/);
console.log('Correspondances croisées : priorité Align, paires uniques, indice et patchs concordants, cache et annulation.');

const [first,second]=detail.rows.slice(0,2);
const labeled=[first,second];
const descriptors=detail.patchMaps.map((map,f)=>[...new Set(labeled.map(row=>f?row.b:row.a))].map(id=>{
 const patch=map.get(id);
 return {...patch,anchor:patch.anchor+1};
}));
const gt={fragments:[{name:'Indépendant A'},{name:'Indépendant B'}],learning:{descriptors,examples:labeled.map((row,i)=>({patchF1:row.a,patchF2:row.b,gtRow:i+1}))},
 rows:Float64Array.from(labeled.flatMap((row,i)=>[detail.patchMaps[1].get(row.b).anchor+1,detail.patchMaps[0].get(row.a).anchor+1,1,1,0,i,0,0,0,0,0,0]))};
const withGT=createCrossEngine({...settings,match:{...settings.match,useGT:true,excludeGT:true,neighbors:1}},
 {loadRaw:async()=>raw,bank:[gt]});
let learned=false;
const {score:learnedScore}=await withGT.compare(inputs,{progress:message=>{learned||=message.startsWith('Prédictions globales');}});
assert(learned);
assert(learnedScore===null||Number.isFinite(learnedScore));
console.log('Les prévisions de la base GT contribuent à la recherche des zones cohérentes.');

const differentlySliced=createCrossEngine({...settings,workshop:{...settings.workshop,width:5}},{
 loadRaw:async entry=>entry.file==='a.bin'?raw:scan(4)
});
const mixedCounts=await differentlySliced.compare(inputs,{details:true});
assert.deepEqual(mixedCounts.models.map(model=>model.state.count),[3,4]);
assert.deepEqual(mixedCounts.models.map(model=>model.width),[3,3]);

// Observe the exact state handed to both the analyses and the scene, before patch fitting.
const tilted=raw.map((value,i)=>i%3===2?value+7+.08*raw[i-1]:value);
const shiftedEntries=[inputs[0],{...inputs[1],bounds:[[-5,-5,6.5],[5,5,10.5]]}];
const cloud=async entry=>entry.file==='a.bin'?raw:tilted;
const stopAfterModels=Error('Models captured');
async function captureModels(frame){
 let captured;
 const engine=createCrossEngine(settings,{loadRaw:cloud,frame});
 await assert.rejects(engine.compare(shiftedEntries,{onModels:models=>{
  captured=models.map(model=>model.state);
  throw stopAfterModels;
 }}),error=>error===stopAfterModels);
 return captured;
}
const sourceStates=await captureModels();
assert.equal(sourceStates[1].raw,tilted);
assert.equal(sourceStates[1].center[2],0);
assert.equal(sourceStates[1].leveling,undefined);
assert(sourceStates[1].bands.min>sourceStates[0].bands.max);
const restoredStates=await captureModels(leveledComparisonFrame);
assert.notEqual(restoredStates[1].raw,tilted);
assert.equal(restoredStates[1].leveling.referenceZ,0);
assert(restoredStates[1].bands.min<0&&restoredStates[1].bands.max>0);

const groupsEnabled={...settings,coherence:{...settings.coherence,group:true}};
const regrouped=createCrossEngine(groupsEnabled,{loadRaw:async()=>raw});
const estimation=[];
const grouped=await regrouped.compare(inputs,{progress:message=>{if(message.startsWith('Recouvrement automatique'))estimation.push(message);}});
assert(estimation.length>0);
assert(grouped.overlapThreshold>=1&&grouped.overlapThreshold<=100);
const reopened=await regrouped.compare(inputs,{details:true,previousOverlap:grouped.overlapThreshold,
 progress:message=>assert(!message.startsWith('Recouvrement automatique'))});
assert.equal(reopened.overlapThreshold,grouped.overlapThreshold);
assert.equal(reopened.assembly.score,grouped.score);

const tooStrict=createCrossEngine({...groupsEnabled,coherence:{...groupsEnabled.coherence,minQuality:1,minSize:200}},{
 loadRaw:async()=>raw
});
assert.deepEqual(await tooStrict.compare(inputs),{score:0,overlapThreshold:null});
console.log('Coupes indépendantes, largeur commune, seuil automatique par paire, réutilisation à l’ouverture et absence de zones.');
