import assert from 'node:assert/strict';
import {parseLayers,parseResolutions,sampleIndices,fitPratt} from './src/circle-analysis.js';
assert.equal(parseLayers('314-324',400).size,11);assert.deepEqual([...parseLayers('314,324',400)],[313,323]);assert.deepEqual([...parseLayers('2-4,3,6',10)],[1,2,3,5]);assert.equal(parseLayers('0',10),null);for(const x of ['2-1','0,2','1-11','3,','abc'])assert.throws(()=>parseLayers(x,10));
assert.deepEqual(parseResolutions('0; 0,047; 0.094; 0.047'),[0,.047,.094]);assert.throws(()=>parseResolutions('0; -1'));
for(const [offset,r]of [[0,7],[1e6,.047]]){const points=Array.from({length:120},(_,i)=>{const t=i/120*Math.PI*2;return [offset+2+r*Math.cos(t),offset-3+r*Math.sin(t)];});const fit=fitPratt(points);assert(Math.abs(fit.radius-r)<1e-8);assert(Math.abs(fit.x-offset-2)<1e-8);assert(fit.rmse<1e-8);}
const arc=Array.from({length:80},(_,i)=>{const t=i/80*1.2;return [3+10*Math.cos(t),5+10*Math.sin(t)];});assert(Math.abs(fitPratt(arc).radius-10)<1e-9);
const noisy=Array.from({length:150},(_,i)=>{const t=i/150*2*Math.PI,r=10+.1*Math.sin(i*7);return [3+r*Math.cos(t),5+r*Math.sin(t)];});assert(Math.abs(fitPratt(noisy).radius-10)<.01);
for(const pts of [[],[[0,0],[1,0]],[[1,1],[1,1],[1,1]],[[0,0],[1,1],[2,2]]])assert.throws(()=>fitPratt(pts));
const raw=new Float64Array([.1,.1,4,.4,.4,4,1.1,.1,4]);assert.deepEqual(sampleIndices(raw,[0,1,2],2,1),[1,2]);assert.deepEqual(sampleIndices(raw,[0,1,2],2,0),[0,1,2]);
console.log('Sélections, résolutions, Pratt : cercle exact, arc, bruit, translation, dégénérescences OK');
const {neighborhoodSearch}=await import('./src/circle-analysis.js');
const localRaw=Float64Array.from({length:100*3},(_,i)=>i%3===2?8:Math.sin(i*13)*20),all=Array.from({length:100},(_,i)=>i),nearest=neighborhoodSearch(localRaw,all,2);
for(const center of [0,21,99]){const actual=nearest(center,7);const expected=all.filter(i=>i!==center).sort((a,b)=>{const d=i=>(localRaw[i*3]-localRaw[center*3])**2+(localRaw[i*3+1]-localRaw[center*3+1])**2;return d(a)-d(b)||a-b;}).slice(0,6);assert.deepEqual(actual,[center,...expected]);}
assert.throws(()=>nearest(0,2));assert.throws(()=>nearest(0,101));
const circleRaw=Float64Array.from({length:60*3},(_,i)=>i%3===2?4: (i%3===0?2+7*Math.cos(Math.floor(i/3)/60*2*Math.PI):3+7*Math.sin(Math.floor(i/3)/60*2*Math.PI)));
const find=neighborhoodSearch(circleRaw,Array.from({length:60},(_,i)=>i),2);for(const n of [3,5,12])for(let i=0;i<60;i++){const fit=fitPratt(find(i,n).map(j=>[circleRaw[j*3],circleRaw[j*3+1]]));assert(Math.abs(fit.radius-7)<1e-8);}
console.log('Cercles locaux : N exact, voisins comparés à une recherche exhaustive, rayons exacts à N=3,5,12 OK');
const {segmentNormals}=await import('./src/circle-analysis.js');for(const n of [3,5,12]){const ids=find(0,n),fit=fitPratt(ids.map(i=>[circleRaw[i*3],circleRaw[i*3+1]])),normals=segmentNormals(circleRaw,ids,2,fit);assert.equal(normals.length,n-1);for(const normal of normals){assert(Math.abs(Math.hypot(...normal.vector)-1)<1e-12);const dx=circleRaw[normal.b*3]-circleRaw[normal.a*3],dy=circleRaw[normal.b*3+1]-circleRaw[normal.a*3+1];assert(Math.abs(dx*normal.vector[0]+dy*normal.vector[1])<1e-12);assert(normal.vector[0]*(normal.origin[0]-fit.x)+normal.vector[1]*(normal.origin[1]-fit.y)>=0);}}
console.log('Normales : N−1, unitaires, perpendiculaires, orientées vers l’extérieur OK');
const {sliceContour}=await import('./src/circle-analysis.js');
const contour=sliceContour(circleRaw,Array.from({length:60},(_,i)=>i),2);
assert(contour.contains(2,3));assert(!contour.contains(20,3));
for(const axis of [0,1,2]){const dims=[0,1,2].filter(d=>d!==axis),raw2=new Float64Array(circleRaw.length);for(let i=0;i<60;i++){raw2[i*3+dims[0]]=circleRaw[i*3];raw2[i*3+dims[1]]=circleRaw[i*3+1];raw2[i*3+axis]=4;}const c=sliceContour(raw2,Array.from({length:60},(_,i)=>i),axis);for(const normal of segmentNormals(raw2,[59,0,1],axis,{x:20,y:3},c)){assert(Math.abs(Math.hypot(...normal.vector)-1)<1e-12);assert.equal(normal.vector[axis],0);assert(normal.vector[dims[0]]*(normal.origin[dims[0]]-2)+normal.vector[dims[1]]*(normal.origin[dims[1]]-3)>0);}}
console.log('Contour intérieur/extérieur et normales indépendantes du centre du cercle sur XYZ OK');
const {referenceNormal}=await import('./src/circle-analysis.js');
const reference=referenceNormal([0,0,0,2,0,0,1,1,0],[0,1,2],[{vector:[1,0,0]},{vector:[0,1,0]}]);assert.deepEqual(reference.origin,[1,1/3,0]);assert(Math.abs(Math.hypot(...reference.vector)-1)<1e-12);assert(Math.abs(reference.vector[0]-Math.SQRT1_2)<1e-12);assert.equal(referenceNormal([0,0,0],[0],[{vector:[1,0,0]},{vector:[-1,0,0]}]).vector,null);
console.log('Normale de référence : barycentre, moyenne normalisée et somme nulle OK');
const {normalDifference}=await import('./src/circle-analysis.js');for(const [n,a,d] of [[[1,0,0],0,0],[[0,1,0],90,Math.SQRT2],[[-1,0,0],180,2]]){const r=normalDifference([1,0,0],n);assert(Math.abs(r.angle-a)<1e-12);assert(Math.abs(r.distance-d)<1e-12);}assert.equal(normalDifference(null,[1,0,0]),null);
console.log('Écarts des normales : 0°, 90°, 180°, distances et référence indéterminée OK');
