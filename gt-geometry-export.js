import {classZeroSourceIndices} from './gt-learning-data.js';
// Mirror the selection used by geometryRows without expanding all displayed
// per-layer rows. Unrelated ICP rows, descriptors and circles are discarded.
export function geometryOnlySnapshot(snapshot){
 if(snapshot.exportContent==='best-pairs-geometry')return snapshot;
 const learning=snapshot.learning;if(!learning?.descriptors||!Array.isArray(learning.examples))throw Error('La géométrie des meilleures paires doit être calculée avant la sauvegarde.');
 const extracted=new Set(snapshot.extractedSourceIndices??[]),selected=new Set([...extracted,...classZeroSourceIndices(snapshot)]);if(!snapshot.extractedSourceIndices)for(let at=0;at<snapshot.rows.length;at+=12)if(snapshot.rows[at+5]===1)selected.add(snapshot.rows[at]);
 const maps=learning.descriptors.map(list=>new Map(list.map(d=>[d.id,d]))),used=[new Set(),new Set()],oldRows=new Set();
 const examples=learning.examples.filter(e=>{if(!selected.has(e.pointF2))return false;const a=maps[0].get(e.patchF1),b=maps[1].get(e.patchF2);if(!a?.geometry?.length||!b?.geometry?.length)return false;used[0].add(e.patchF1);used[1].add(e.patchF2);oldRows.add(e.gtRow);return true;});
 const order=[...oldRows].sort((a,b)=>a-b),remap=new Map(order.map((row,i)=>[row,i+1])),rows=new Float64Array(order.length*12);
 order.forEach((row,i)=>rows.set(snapshot.rows.subarray((row-1)*12,row*12),i*12));
 const descriptors=learning.descriptors.map((list,f)=>list.filter(d=>used[f].has(d.id))),circleIds=descriptors.map(list=>new Set(list.flatMap(d=>d.geometry.flatMap(g=>g.circleIds))));
 const geometricCircles=(learning.geometricCircles??[[],[]]).map((list,f)=>list.filter(c=>circleIds[f].has(c.id)));
 const {prepareLearning,prepareFullLearning,...metadata}=snapshot;
 return {...metadata,rows,exportContent:'best-pairs-geometry',originalICPPairCount:snapshot.originalICPPairCount??snapshot.rows.length/12,extractedSourceIndices:order.map((_,i)=>rows[i*12]).filter(i=>snapshot.extractedSourceIndices? extracted.has(i):true),learning:{...learning,descriptors,geometricCircles,examples:examples.map(e=>({...e,gtRow:remap.get(e.gtRow)})),geometryScope:snapshot.includeClass0?'best-pairs-and-class-0':'best-pairs-only',missingDescriptorRows:0,unlabeledRows:order.filter((_,i)=>rows[i*12+5]===-1).length}};
}
