import assert from 'node:assert/strict';
import {analyzeAssemblies,assemblyScoreMethod,analyzePatchCandidates,calibrationContacts,confidenceWeights,distinctPatchCandidates,similarPlacement,predictedProbability} from './src/confidence-analysis.js';
import {calibrationReport} from './src/confidence-gt.js';
import {mergeReferences,loadReferenceCollection,saveReferenceCollection} from './src/confidence-reference.js';

const pose=(x=0,angle=0)=>({rotationZ:angle,translation:[x,0,0]});
const key=(a,b)=>a+'|'+b;
const candidate=(a,b,points,placement,score)=>({a,b,points:points.map(ids=>new Set(ids)),placement,score});
const best=candidate(0,0,[[0,1,2],[0,1,2]],pose(),92);
const near=candidate(0,1,[[0,1,2],[0,1,2,3]],pose(.05),91);
const other=candidate(0,2,[[0,1,2],[6,7,8]],pose(6),65);
const groups=distinctPatchCandidates([best,near,other],0,[0,0,0],.2);
assert.equal(groups.length,2);
assert.equal(groups[0].members.length,2);
assert.equal(groups[0].best.score-groups[1].best.score,27);
assert(!similarPlacement(pose(),pose(0,.12),[0,0],.2));
assert(similarPlacement(pose(0,Math.PI-.01),pose(0,-Math.PI+.01),[0,0],.2));
assert.deepEqual(calibrationContacts([best,near,other],new Map([[key(0,0),0],[key(0,1),1],[key(0,2),0]]),[0,0],.2),
 [{score:92,label:1},{score:65,label:0}]);
assert.deepEqual(calibrationContacts([best,near,other],new Map([[key(0,0),0],[key(0,1),1],[key(0,2),0]]),[0,0],.2,new Set([key(0,0)])),
 [{score:92,label:1}]);
assert(confidenceWeights([0,90,10,0,0]).every(weight=>weight>0));

const raw=Float64Array.from(Array.from({length:9},(_,i)=>[i,0,0]).flat());
const patches=[[0,1,2],[3,4,5],[6,7,8]].map((indices,id)=>({id,indices,layer:0,normal:[1,0]}));
const ctx={patchMaps:[new Map(patches.map(p=>[p.id,p])),new Map(patches.map(p=>[p.id,p]))],
 raws:[raw,raw],models:[0,1].map(i=>({state:{center:[4,-2,0],entry:{name:String(i)}}})),priorityDistances:()=>[.2,.3,.4]};
const zone=(id,a,b,placement,geometry=90)=>({zoneId:id,pairs:[{a,b}],continuity:.9,score:80,
 mechanicalContact:{score:geometry,placement}});
const zones=[zone(1,0,0,pose()),zone(2,0,0,pose()),zone(3,1,1,pose()),zone(4,2,0,pose(6),45)];
const assembly=await analyzeAssemblies(zones,ctx,{tolerance:.08});
assert.equal(assembly.method,assemblyScoreMethod);
assert.equal(assembly.hypotheses.length,2);
assert.deepEqual(assembly.hypotheses[0].zones,[1,2,3]);
assert.equal(assembly.score,100);
const withoutDuplicates=await analyzeAssemblies([zones[0],zones[2]],ctx,{tolerance:.08});
assert.equal(assembly.score,withoutDuplicates.score);
assert.equal(assembly.hypotheses[0].evidence,withoutDuplicates.hypotheses[0].evidence);
assert.equal((await analyzeAssemblies([],ctx)).score,0);
assert.equal((await analyzeAssemblies([zone(5,0,0,null)],ctx)).score,null);

const fixedA=patches.map(p=>({...p,normal:[0,1]}));
const fixedB=patches.map(p=>({...p,normal:[0,-1]}));
const opposed={...ctx,patchMaps:[fixedA,fixedB].map(list=>new Map(list.map(p=>[p.id,p])))};
const contactWithShift=async y=>await analyzeAssemblies([zone(1,0,0,{rotationZ:0,translation:[0,y,0]})],opposed,{tolerance:.1});
const exact=await contactWithShift(0),gap=await contactWithShift(.12),overlap=await contactWithShift(-.12);
assert.equal(exact.score,100);
assert(gap.score>overlap.score&&gap.score<exact.score);
const zShifted={...opposed,raws:[raw,Float64Array.from(raw,(v,i)=>i%3===2?v+.1:v)]};
assert.equal((await analyzeAssemblies([zone(1,0,0,pose())],zShifted)).score,0);
let fitCalls=0;
const local=await analyzePatchCandidates(zones,ctx,{weights:[40,25,15,10,10],limit:3,tolerance:.08,
 contact:async(a,b)=>{fitCalls++;return {score:90,placement:pose(a.center[0]-b.center[0])};}});
assert.equal(fitCalls,3);
assert.equal(local.attempted,3);
assert.equal(local.missing,0);
assert.deepEqual(local.patches[0].map(p=>p.patch),[0,1,2]);
assert.equal(local.patches[1].find(p=>p.patch===0).groups,2);
await assert.rejects(()=>analyzePatchCandidates(zones,ctx,{weights:[40,25,15,10,10],cancelled:()=>true}),/annulé/);

const known=Array.from({length:6},(_,i)=>[{fragments:[`A${i}`,`B${i}`],label:0,score:30},{fragments:[`A${i}`,`B${i}`],label:1,score:70}]).flat();
const calibrated=calibrationReport(known,{excluded:['A0']});
assert.equal(calibrated.pairs,5);assert.equal(calibrated.validatedPairs,5);assert.equal(calibrated.brier,0);
assert.equal(predictedProbability(calibrated.curve,50),.5);
assert.equal(predictedProbability(calibrated.curve,10),null);
assert.equal(calibrationReport(known.filter(row=>row.label===1)).curve.length,0);
assert.equal(calibrationReport(known.map(row=>({...row,fragments:['même',row.fragments[1]]}))).curve.length,0);

const refs=[{fragments:['A','B'],profile:'xy-config',label:0,score:0}];
assert.deepEqual(mergeReferences(refs,[{...refs[0],fragments:['B','A'],label:1,score:65}]).map(r=>r.score),[65]);
const chunks=[];
await saveReferenceCollection(refs,{bridge:{async postMessage(m){if(m.op==='begin')return {id:'test'};if(m.op==='append')chunks.push(m.text);return {};}}});
assert.deepEqual(await loadReferenceCollection(new Blob(chunks)),refs);
console.log('Confiance : indice géométrique à placement XY commun, pénétration pénalisée, Z fixe, invariance aux doublons et autres placements, calibration indépendante.');
