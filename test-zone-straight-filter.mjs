import assert from 'node:assert/strict';
import {layerTransverseSpread} from './src/correspondence-analysis.js';
import {createZoneStraightnessFilter,filterStraightZones,layerHasDominantStraightRun} from './src/zone-straight-filter.js';

function profile(straightLayers,{tip=0,angle=0}={}){
 const coordinates=[],ids=[],patches=[[],[],[]];
 for(let layer=0;layer<5;layer++)for(let x=0;x<60;x++){
  const y=layer<straightLayers?.23*(x%2?1:-1)+tip*Math.max(0,x-53):.012*(x-30)**2;
  patches[Math.floor(x/20)].push(ids.length);
  coordinates.push(x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle),layer);ids.push(layer);
 }
 const model={state:{raw:Float64Array.from(coordinates),bands:{ids}}};
 return {model,patchMap:new Map(patches.map((indices,i)=>[i,{indices}]))};
}

const curved=profile(0),almostStraight=profile(5),mixed=profile(2);
const zones={single:{pairs:[{a:0,b:0}]},joined:{pairs:[{a:0,b:0},{a:1,b:1},{a:2,b:2},{a:0,b:0}]}};

const keepFor=(a,b,threshold=2)=>createZoneStraightnessFilter([a.model,b.model],[a.patchMap,b.patchMap],threshold);
const orangeOnly=keepFor(curved,almostStraight);
const cyanOnly=keepFor(almostStraight,curved);
for(const keep of [orangeOnly,cyanOnly]){
 for(let patch=0;patch<3;patch++)assert(keep({pairs:[{a:patch,b:patch}]}));
 assert.equal(keep(zones.joined),false);
 assert.deepEqual(await filterStraightZones([zones.joined,zones.single],keep),[zones.single]);
}
assert(keepFor(curved,curved)(zones.joined));
assert(keepFor(curved,mixed)(zones.joined));
const both=[zones.joined,zones.single];
assert.equal(await filterStraightZones(both,keepFor(curved,almostStraight,0)),both);
await assert.rejects(()=>filterStraightZones(both,orangeOnly,{cancelled:()=>true}),/annulé/);
assert.equal(layerTransverseSpread([1,1,0,2,2,0,2,2,0],new Set([0,1,2])),null);
console.log('Zones droites : majorité des couches, exclusion sur F1 ou F2, regroupement, seuil 0 et annulation.');

const withTip=profile(5,{tip:1.7,angle:2.2});
const mostlyCurved=profile(2,{tip:1.7,angle:2.2});
const {raw}=withTip.model.state,firstLayer=Array.from({length:60},(_,i)=>i);
assert(layerTransverseSpread(raw,firstLayer)>2);
assert(layerHasDominantStraightRun(raw,firstLayer,2));
assert(createZoneStraightnessFilter([curved.model,withTip.model],[curved.patchMap,withTip.patchMap],2,{dominantRuns:false})(zones.joined));
assert.equal(keepFor(curved,withTip)(zones.joined),false);
assert(keepFor(curved,mostlyCurved)(zones.joined));
const disconnected=raw.slice(0,180);
for(let i=30;i<60;i++){
 disconnected[3*i]+=15*Math.cos(2.2);
 disconnected[3*i+1]+=15*Math.sin(2.2);
}
assert.equal(layerHasDominantStraightRun(disconnected,firstLayer,2),false);
console.log('Tronçons dominants : coude court, rotation XY, majorité des couches, anciennes matrices et tronçon interrompu.');
