import assert from 'node:assert/strict';import {featureScales,complementarityError,complementarityScore,bestCorrespondences,comparisonPatches} from './src/correspondence-analysis.js';
const a={id:0,features:[1,.2,2,.3,.4,.1,1,0]},same={id:1,features:[-1,.2,-2,.3,.4,.1,-1,0]},different={id:2,features:[1,.2,2,.3,.4,.1,1,0]};const scales=featureScales([a],[same,different]);assert.equal(complementarityError(a,same,scales).incompatibility,0);assert(complementarityError(a,different,scales).incompatibility>0);assert.equal(complementarityScore(0),100);assert(complementarityScore(2)<complementarityScore(1));const result=await bestCorrespondences([a],[different,same],1,[1,1,1]);assert.equal(result.pairs[0].b.id,1);assert.throws(()=>complementarityError(a,same,scales,[0,0,0]));await assert.rejects(()=>comparisonPatches({}),/Chargez/);console.log('Complémentarité : courbures et normales opposées favorisées, score et validation OK');
const {fitPratt,neighborhoodSearch,sliceContour,segmentNormals,referenceNormal,normalDifference}=await import('./src/circle-analysis.js');
const raw=Float64Array.from(Array.from({length:80},(_,i)=>{const j=i%20,z=Math.floor(i/20);return [5*Math.cos(j/20*2*Math.PI),5*Math.sin(j/20*2*Math.PI),z];}).flat()),ids=Uint32Array.from({length:80},(_,i)=>Math.floor(i/20)),middle=Array.from({length:20},(_,i)=>i+20),nearest=neighborhoodSearch(raw,middle,2),contour=sliceContour(raw,middle,2),rows=middle.map(anchor=>{const neighbors=nearest(anchor,3),fit=fitPratt(neighbors.map(i=>[raw[i*3],raw[i*3+1]]));fit.curvature=1/fit.radius;const normals=segmentNormals(raw,neighbors,2,fit,contour),ref=referenceNormal(raw,neighbors,normals);for(const n of normals)n.deviation=normalDifference(ref.vector,n.vector);return {layer:1,step:0,anchor,neighbors,fit,normals};}),model={state:{raw,axis:2,count:3,bands:{ids},center:[0,0,1],gap:0},rows,visible:[0],neighborhood:3,stride:1,width:3},patches=await comparisonPatches(model);assert.equal(patches.length,60);const hiddenModel={...model,rows:[],state:{...model.state,selected:new Set([1]),zIntervals:[[1,1]]}};assert.deepEqual(await comparisonPatches(hiddenModel),patches);assert(patches.every(p=>p.pieces.length===3&&p.features.every(Number.isFinite)));const complement=p=>({...p,features:p.features.map((v,d)=>[0,2,6,7].includes(d)?-v:v),anchorFeatures:p.anchorFeatures?.map((v,d)=>[0,2,6,7].includes(d)?-v:v),profiles:p.profiles?.map(f=>f.map((v,d)=>[0,2,6,7].includes(d)?-v:v))});const self=await bestCorrespondences(patches,patches.map(complement),1,[1,1,1]);assert(self.pairs.every(p=>p.incompatibility<1e-12&&p.score>99.999));console.log('Pipeline 2D+ : couches voisines, descripteurs finis, complément exact OK');
const targets=Array.from({length:75},(_,i)=>({id:i,features:Array.from({length:8},(_,d)=>Math.sin(i*13+d*7)*(d+1))})),sources=Array.from({length:12},(_,i)=>({id:i,features:Array.from({length:8},(_,d)=>Math.cos(i*11+d*3)*(d+1))}));for(const weights of [[1,1,1],[1,0,0],[0,1,1]]){const res=await bestCorrespondences(sources,targets,3,weights),sc=featureScales(sources,targets);for(const source of sources){const brute=targets.map(target=>({target,...complementarityError(source,target,sc,weights)})).sort((a,b)=>a.incompatibility-b.incompatibility).slice(0,3);const indexed=res.pairs.filter(p=>p.a===source).sort((a,b)=>a.rank-b.rank);assert.deepEqual(indexed.map(p=>p.b.id),brute.map(p=>p.target.id));}}console.log('Recherche indexée : meilleurs candidats identiques à la comparaison exhaustive pour trois jeux de poids OK');
const profilesA={id:100,features:[0,0,0,0,0,0,0,0],profiles:[[0,0,0,0,0,0,0,0],[5,0,5,0,5,0,1,0],[0,0,0,0,0,0,0,0]]},profilesB={id:101,features:[0,0,0,0,0,0,0,0],profiles:[[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0]]};assert(complementarityError(profilesA,profilesB,[1,1,1,1,1,1,1,1]).incompatibility>0);assert.throws(()=>complementarityError(profilesA,{profiles:[[0,0,0,0,0,0,0,0]]},[1,1,1,1,1,1,1,1]),/même largeur/);const allLayerResult=await bestCorrespondences([profilesA],[profilesB,complement(profilesA)],1,[1,1,1]);assert.equal(allLayerResult.pairs[0].b.id,100);console.log('Toutes les couches : une différence sur la couche médiane contribue à la distance, aucune meilleure couche isolée OK');
const orderedA={id:200,features:[2,0,2,0,2,0,1,0],profiles:[[6,0,6,0,6,0,1,0],[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0]]},orderedB={id:201,features:[2,0,2,0,2,0,1,0],profiles:[[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0],[6,0,6,0,6,0,1,0]]};assert(complementarityError(orderedA,orderedB,[1,1,1,1,1,1,1,1]).incompatibility>0);console.log('Profils : mêmes résumés globaux mais ordre des couches différent => distance positive OK');

const normalA={features:[0,0,0,0,0,0,1,0]},normalOpposite={features:[0,0,0,0,0,0,-1,0]},normalSame={features:[0,0,0,0,0,0,1,0]};assert.equal(complementarityError(normalA,normalOpposite,Array(8).fill(1),[0,0,1]).incompatibility,0);assert(complementarityError(normalA,normalSame,Array(8).fill(1),[0,0,1]).incompatibility>0);console.log("Normales : opposition explicite préférée au même sens OK");

const grouped=await bestCorrespondences(sources,targets,3,[1,1,1]);assert.equal(grouped.pairs.length,sources.length*3);for(let i=0;i<sources.length;i++){const rows=grouped.pairs.slice(i*3,i*3+3);assert(rows.every(p=>p.a.id===sources[i].id));assert.deepEqual(rows.map(p=>p.rank),[1,2,3]);assert.equal(new Set(rows.map(p=>p.b.id)).size,3);}console.log("Résultats : tous les patchs source présents, meilleurs candidats distincts par patch, rangs groupés OK");
const {complementarityMethods}=await import('./src/correspondence-analysis.js');
for(const method of Object.keys(complementarityMethods)){
 assert.equal(complementarityError(a,same,scales,[1,1,1],method).incompatibility,0);
 assert(complementarityError(normalA,normalSame,Array(8).fill(1),[0,0,1],method).incompatibility>0);
 const result=await bestCorrespondences(sources,targets,3,[1,1,1],()=>{},()=>false,method),sc=result.scales;
 for(const source of sources){const brute=targets.map(target=>({target,...complementarityError(source,target,sc,[1,1,1],method)})).sort((a,b)=>a.incompatibility-b.incompatibility).slice(0,3);assert.deepEqual(result.pairs.filter(p=>p.a===source).map(p=>p.b.id),brute.map(p=>p.target.id));}
 assert.equal(result.method,method);
}
const flat={profiles:Array.from({length:4},()=>[0,0,0,0,0,0,1,0])},outlier={profiles:[0,0,0,8].map(v=>[v,0,0,0,0,0,-1,0])},steady={profiles:Array.from({length:4},()=>[3,0,0,0,0,0,-1,0])},units=Array(8).fill(1),score=(p,m)=>complementarityError(flat,p,units,[1,0,0],m).incompatibility;
assert(score(outlier,'absolute')<score(steady,'absolute'));assert(score(outlier,'rms')>score(steady,'rms'));assert(score(outlier,'robust')<score(steady,'robust'));assert(score(outlier,'worst')>score(steady,'worst'));
await assert.rejects(()=>bestCorrespondences(sources,targets,1,[1,1,1],()=>{},()=>true,'absolute'),/annulé/);
assert.throws(()=>complementarityError(a,same,scales,[1,1,1],'unknown'),/inconnue/);
console.log('Quatre méthodes : opposition, candidats exhaustifs, classements distincts, annulation et validation OK');

const {allFeatureDistances}=await import('./src/correspondence-analysis.js');const allValues=await allFeatureDistances(sources,targets,featureScales(sources,targets),[1,1,1],'rms',()=>{},()=>false);assert.equal(allValues.length,sources.length*targets.length*4);for(const [i,j]of [[0,0],[3,17],[11,74]]){const expected=complementarityError(sources[i],targets[j],featureScales(sources,targets)),offset=(i*targets.length+j)*4;for(let d=0;d<3;d++)assert(Math.abs(allValues[offset+d]-expected.groups[d])<1e-5);assert(Math.abs(allValues[offset+3]-expected.incompatibility)<1e-5);}console.log('Feature space : toutes les paires, indices et valeurs synchronisables OK');
const largeA=Array.from({length:400},(_,id)=>({...a,id})),largeB=Array.from({length:400},(_,id)=>({...same,id}));await assert.rejects(()=>allFeatureDistances(largeA,largeB,scales,[1,1,1],'rms'),/pages/);const secondPage=await allFeatureDistances(largeA,largeB,scales,[1,1,1],'rms',()=>{},()=>false,{start:100000,end:200000});assert.equal(secondPage.length,60000*4);assert.equal(secondPage[3],0);console.log('Mémoire : allocation totale refusée, deuxième page bornée et complète OK');
const resizedPacket=await allFeatureDistances(largeA,largeB,scales,[1,1,1],'rms',()=>{},()=>false,{start:0,end:160000,limit:200000});assert.equal(resizedPacket.length,160000*4);await assert.rejects(()=>allFeatureDistances(largeA,largeB,scales,[1,1,1],'rms',()=>{},()=>false,{start:0,end:1,limit:1000001}),/taille/);console.log('Paquets réglables : taille supérieure à 100 000 et borne de mémoire validées OK');

const taperedRaw=Float64Array.from(Array.from({length:60},(_,i)=>{const layer=Math.floor(i/20),theta=(i%20)*2*Math.PI/20,radius=5+layer;return [radius*Math.cos(theta),radius*Math.sin(theta),layer];}).flat()),tapered=await comparisonPatches({...model,state:{...model.state,raw:taperedRaw,bands:{ids:Uint32Array.from({length:60},(_,i)=>Math.floor(i/20))}}});const lower=tapered.find(p=>p.anchor===0),upper=tapered.find(p=>p.anchor===20);assert(lower&&upper);assert.deepEqual(lower.pieces.map(p=>p.anchor),upper.pieces.map(p=>p.anchor));assert(Math.abs(lower.anchorFeatures[2]-upper.anchorFeatures[2])>.02);assert(lower.pieces.some(p=>p.layer===lower.layer&&p.anchor===lower.anchor));assert(upper.pieces.some(p=>p.layer===upper.layer&&p.anchor===upper.anchor));const taperedScales=featureScales(tapered,tapered);assert(complementarityError(lower,complement(upper),taperedScales).incompatibility>0);const taperedMatches=await bestCorrespondences([lower],[complement(upper),complement(lower)],1,[1,1,1]);assert.equal(taperedMatches.pairs[0].b.anchor,lower.anchor);console.log('Ancrages : mêmes voisins de bande, rayons locaux 5/6 distincts, distance et meilleur candidat distincts OK');

const preparationEvents=[];const progressPatches=await comparisonPatches(model,(n,info)=>preparationEvents.push({n,...info}));assert.deepEqual(progressPatches,patches);assert(preparationEvents.some(e=>e.phase==='assembly'&&e.completed===0));assert.equal(preparationEvents.at(-1).phase,'complete');assert.equal(preparationEvents.at(-1).patches,patches.length);console.log('Préparation : assemblage et nombre réel de patchs transmis, descripteurs inchangés.');

const {layerTransverseSpread,patchIsTooStraight}=await import('./src/correspondence-analysis.js');
const toRaw=points=>Float64Array.from(points.flatMap(([x,y])=>[x,y,0]));
const shallow=Array.from({length:17},(_,i)=>{const x=i/8-1;return [x,.01*x*x];});
const xyIds=shallow.map((_,i)=>i);
const shallowSpread=layerTransverseSpread(toRaw(shallow),xyIds);
assert(shallowSpread>0&&shallowSpread<2);
const angle=0.763;
const transformed=shallow.map(([x,y])=>[100+3*(x*Math.cos(angle)-y*Math.sin(angle)),-50+3*(x*Math.sin(angle)+y*Math.cos(angle))]);
assert(Math.abs(layerTransverseSpread(toRaw(transformed),xyIds)-shallowSpread)<1e-8);
assert.equal(layerTransverseSpread(toRaw([[1,1],[2,2],[2,2]]),[0,1,2]),null);
assert(patchIsTooStraight([shallowSpread,0,1.9,4,null],v=>v,2));
assert(!patchIsTooStraight([shallowSpread,0,2,4,null],v=>v,2));
assert(!patchIsTooStraight([1.8,4],v=>v,2));

const flatContour=Array.from({length:72},(_,i)=>{
 const theta=i*2*Math.PI/72,x=5*Math.cos(theta),y=5*Math.sin(theta);
 return [x,y>4?4+.0002*x*x:y];
});
const mixedCloud=Float64Array.from(Array.from({length:3},(_,layer)=>flatContour.flatMap(([x,y])=>[x,y,layer])).flat());
const mixedModel={...model,neighborhood:5,state:{...model.state,raw:mixedCloud,bands:{ids:Uint32Array.from({length:mixedCloud.length/3},(_,i)=>Math.floor(i/flatContour.length))}}};
const unfiltered=await comparisonPatches(mixedModel),excluded=[];
const curved=await comparisonPatches(mixedModel,()=>{},()=>false,{minPatchBend:2});
for(const patch of unfiltered)if(patchIsTooStraight(patch.pieces,p=>layerTransverseSpread(mixedCloud,p.indices),2))excluded.push(patch.anchor);
assert(excluded.length>0&&curved.length>0);
assert.equal(curved.skippedStraight,excluded.length);
assert.equal(unfiltered.length,curved.length+excluded.length);
assert(curved.every((p,i)=>p.id===i&&!excluded.includes(p.anchor)));
const curvedMatches=await bestCorrespondences(curved,curved,1,[1,1,1]);
assert(curvedMatches.pairs.every(({a,b})=>!excluded.includes(a.anchor)&&!excluded.includes(b.anchor)));
assert.deepEqual(await comparisonPatches(mixedModel,()=>{},()=>false,{minPatchBend:0}),unfiltered);
console.log('Rectitude : bords quasi rectilignes écartés des deux côtés avant les distances, arcs conservés et index continus.');

const {layerHasStraightCorner}=await import('./src/correspondence-analysis.js');
const isCorner=points=>layerHasStraightCorner(toRaw(points),points.map((_,i)=>i),2);
const turnAngle=23*Math.PI/180;
const kink=Array.from({length:55},(_,i)=>{
 const t=(i-33)/33;
 const [x,y]=t<=0?[t,0]:[t*Math.cos(turnAngle),t*Math.sin(turnAngle)];
 return [x+.0025*Math.sin(i*9),y+.003*Math.cos(i*13)];
});
assert(layerTransverseSpread(toRaw(kink),kink.map((_,i)=>i))>2);
assert(isCorner(kink));
assert(isCorner(kink.map(([x,y])=>[60-3*y,-24+3*x]).reverse()));
assert(isCorner(kink.filter((_,i)=>i%2===0).sort((a,b)=>a[1]-b[1])));
for(const degrees of [10,15,23,45,90]){
 const arc=Array.from({length:55},(_,i)=>{
  const a=(i/54)**1.3*degrees*Math.PI/180;
  return [Math.sin(a),Math.cos(a)];
 });
 assert(!isCorner(arc),`L’arc de ${degrees}° doit rester admissible`);
}
const separated=kink.map(([x,y],i)=>i<=33?[x,y]:[x+.37,y+.09]);
assert(!isCorner(separated));
assert(!isCorner(kink.slice(27,37)));
const perimeter=Array.from({length:90},(_,i)=>{
 const t=i/90*2*Math.PI;
 return [6*Math.cos(t),6*Math.sin(t)];
});
perimeter.splice(15,16,...kink.map(([x,y])=>[8*x,5.8+8*y]));
const testRaw=Float64Array.from(Array.from({length:3},(_,layer)=>perimeter.flatMap(([x,y])=>[x,y,layer])).flat());
const cornerModel={...model,neighborhood:12,state:{...model.state,raw:testRaw,bands:{ids:Uint32Array.from({length:testRaw.length/3},(_,i)=>Math.floor(i/perimeter.length))}}};
const previousPatches=await comparisonPatches(cornerModel,()=>{},()=>false,{minPatchBend:2,straightCorners:false});
const newPatches=await comparisonPatches(cornerModel,()=>{},()=>false,{minPatchBend:2});
assert(newPatches.length>0&&newPatches.length<previousPatches.length);
assert(newPatches.skippedStraight>previousPatches.skippedStraight);
assert(newPatches.every((p,i)=>p.id===i&&previousPatches.some(q=>q.anchor===p.anchor)));
console.log('Coudes : raccord bruité et orienté librement écarté avant les distances ; arcs et tronçons disjoints préservés ; mode historique conservé.');
