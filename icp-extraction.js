import {nearestTree,transform} from './icp-analysis.js';
// The same physical Z interval is used on both sides. Layer IDs may differ.
export function sharedZBand(source,target,registration,models,rois=[null,null]){
 const arrays=[target,source],ranges=arrays.map((raw,f)=>{let min=Infinity,max=-Infinity;for(const i of rois[f]??Array.from({length:raw.length/3},(_,i)=>i)){const z=f?transform(Array.from(raw.subarray(i*3,i*3+3)),registration.matrix)[2]:raw[i*3+2];min=Math.min(min,z);max=Math.max(max,z);}return {min,max};});
 const lo=Math.max(...ranges.map(r=>r.min)),hi=Math.min(...ranges.map(r=>r.max));
 const steps=models.map((m,f)=>{const step=m.state.bands.step;if(Number.isFinite(step)&&step>0)return step;const raw=arrays[f];let min=Infinity,max=-Infinity;for(let i=2;i<raw.length;i+=3){min=Math.min(min,raw[i]);max=Math.max(max,raw[i]);}return (max-min)/Math.max(1,m.state.count);});
 const width=Math.max(...models.map((m,f)=>Math.max(1,Math.round(m.width))*steps[f])),center=(lo+hi)/2,empty=lo-hi>width||!Number.isFinite(center);
 const min=empty?null:center-width/2,max=empty?null:center+width/2,tolerance=empty?0:Math.max(1,Math.abs(min),Math.abs(max))*1e-12;
 const pools=models.map((m,f)=>{const raw=arrays[f],roi=rois[f]?new Set(rois[f]):null,ids=[],inBand=new Uint8Array(raw.length/3),layers=new Set();for(let i=0;i<inBand.length;i++){const z=f?transform(Array.from(raw.subarray(i*3,i*3+3)),registration.matrix)[2]:raw[i*3+2];if(!empty&&z>=min-tolerance&&z<=max+tolerance){inBand[i]=1;layers.add(m.state.bands.ids[i]);if(!roi||roi.has(i))ids.push(i);}}const sorted=[...layers].sort((a,b)=>a-b);return {ids,inBand,first:sorted[0]??null,last:sorted.at(-1)??null,layers:sorted};});
 return {commonBand:{min,max,width,center:empty?null:center,empty,rule:'centre du recouvrement Z des ROI, ou milieu de leur écart si couvert par la largeur ; épaisseur maximale demandée'},pools};
}
export async function bandCorrespondences(source,target,registration,models,rois=[null,null],cancelled=()=>false){
 const {pools,commonBand}=sharedZBand(source,target,registration,models,rois);
 const result={...registration,targetIndices:registration.targetIndices.slice(),distances:registration.distances.slice()};
 if(!pools[0].ids.length)return {result,candidates:[],pools,commonBand,emptyTarget:true};
 const nearest=nearestTree(target,pools[0].ids);
 for(let k=0;k<pools[1].ids.length;k++){
  if(k%2048===0){if(cancelled())throw Error('Extraction annulée');await new Promise(resolve=>setTimeout(resolve,0));}
  const i=pools[1].ids[k],point=transform(Array.from(source.subarray(i*3,i*3+3)),registration.matrix),match=nearest(point);
  result.targetIndices[i]=match.index;result.distances[i]=match.distance;
 }
 if(cancelled())throw Error('Extraction annulée');
 return {result,candidates:pools[1].ids,pools,commonBand,emptyTarget:false};
}
