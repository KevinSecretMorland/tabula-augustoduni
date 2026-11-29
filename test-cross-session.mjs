import assert from 'node:assert/strict';
import {crossPairIndex,crossPairJobs} from './src/cross-analysis.js';
import {saveCrossSession,loadCrossSession,restoreCrossMatrix,crossGTReference,sameCrossGT,crossSessionFrame} from './src/cross-session.js';
import {legacyLeveledComparisonFrame,leveledComparisonFrame} from './src/correspondence-leveling.js';

const catalog=Array.from({length:17},(_,i)=>({file:i+'.bin',name:'Scan '+i,shortName:'S'+i,count:100,bounds:[[0,0,0],[1,2,3]]}));
const size=catalog.length*(catalog.length-1)/2;
const scores=new Float64Array(size).fill(NaN),pairCodes=new Uint8Array(size),overlapThresholds=new Uint8Array(size);
const jobs=[...crossPairJobs(catalog.length)];
const existing=new Set(jobs.slice(0,40).map(([a,b])=>crossPairIndex(a,b)));
const failures=[];
for(const [i,id] of [...existing].entries()){
 pairCodes[id]=i%5===0?2:1;
 if(pairCodes[id]===2)failures.push([id,'Erreur de test']);
 else if(i%4!==0){scores[id]=i+.123456789;overlapThresholds[id]=70;}
}
const state={version:1,settings:{match:{useGT:true}},fields:{width:'5'},catalog,scores,pairCodes,overlapThresholds,activeMs:200,
 errors:failures,gt:{name:'base.json',size:2000}};
const chunks=[];
await saveCrossSession(state,{stream:{writeText:text=>chunks.push(text),close(){}}});
const loaded=await loadCrossSession(new Blob(chunks));
assert.deepEqual(loaded,state);
assert.equal(crossSessionFrame(loaded),legacyLeveledComparisonFrame);
assert.equal(crossSessionFrame({...loaded,coordinateFrame:leveledComparisonFrame}),leveledComparisonFrame);
const sourceChunks=[];
await saveCrossSession({...state,coordinateFrame:null},{stream:{writeText:text=>sourceChunks.push(text),close(){}}});
assert.equal(crossSessionFrame(await loadCrossSession(new Blob(sourceChunks))),null);
const restored=restoreCrossMatrix(loaded,catalog.toReversed());
assert.equal(restored.completed,40);
assert.deepEqual([...restored.errors],failures);
assert.equal(restored.measured+restored.missing+restored.failed,40);
assert.deepEqual(restored.catalog,catalog.map(entry=>({...entry,shortName:entry.shortName})));
const pending=jobs.map(([a,b])=>crossPairIndex(a,b)).filter(i=>!restored.pairCodes[i]);
assert.equal(pending.length,size-40);
assert(pending.every(i=>!existing.has(i)));
assert.throws(()=>restoreCrossMatrix(loaded,catalog.slice(1)),/indisponible/);
assert.throws(()=>restoreCrossMatrix({...loaded,scores:new Float64Array(1)},catalog),/Dimensions/);
const changed=loaded.pairCodes.slice();
changed[0]=9;
assert.throws(()=>restoreCrossMatrix({...loaded,pairCodes:changed},catalog),/invalide/);
const reference=crossGTReference({name:'base.json',size:2000,lastModified:4000});
assert(sameCrossGT(reference,crossGTReference({name:'base.json',size:2000,reference:{modified:4,bookmark:'Exemple'}})));
assert(!sameCrossGT(reference,{...reference,size:1999}));
assert(!sameCrossGT(reference,{...reference,modified:6}));
await assert.rejects(()=>loadCrossSession(new Blob(chunks.slice(0,-1))),/incomplet|JSON/);
console.log('État croisé : scores exacts, catalogue conservé, paires déjà traitées sautées, validation du fichier et référence GT vérifiées.');
