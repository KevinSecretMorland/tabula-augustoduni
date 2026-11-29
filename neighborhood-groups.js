import {groupingPreparation,cachedZonePoints,groupingResults,groupSignature} from './grouping-cache.js';
import {preparedContourLinks} from './contour-link-cache.js';
import {nativeOrFallback,nativeCompute,hasNativeCompute} from './native-compute.js';
import {contourLinks} from './neighborhood-blocks.js';
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
export function pointJaccard(a,b){
 if(!a.length||!b.length)return 0;
 let i=0,j=0,common=0;
 while(i<a.length&&j<b.length){if(a[i]===b[j]){common++;i++;j++;}else if(a[i]<b[j])i++;else j++;}
 return common/(a.length+b.length-common);
}
function validNativeGroups(value,count){
 if(!Array.isArray(value))return false;const seen=new Set();
 for(const group of value){
  if(!Number.isInteger(group.reference)||group.reference<0||group.reference>=count||!Array.isArray(group.members)||!Array.isArray(group.similarities)||group.similarities.length!==group.members.length)return false;
  const own=new Set(group.members),similarities=new Set();if(!own.has(group.reference))return false;
  for(const i of group.members){if(!Number.isInteger(i)||i<0||i>=count||seen.has(i))return false;seen.add(i);}
  for(const row of group.similarities){if(!Array.isArray(row)||row.length!==3||!own.has(row[0])||similarities.has(row[0])||row.slice(1).some(v=>!Number.isFinite(v)||v<0||v>1))return false;similarities.add(row[0]);}
 }
 return seen.size===count;
}
export async function groupSimilarZones(blocks,sets,raws,{threshold=.7,cancelled=()=>false,progress=()=>{},priority=0}={}){
 if(!Number.isFinite(threshold)||threshold<=0||threshold>1)throw Error('Le recouvrement doit être compris entre 1 et 100 %.');
 if(!blocks.length)return [];
 if(cancelled())throw Error('Regroupement annulé.');const preparation=groupingPreparation(sets,raws),cached=groupingResults(preparation,blocks);if(cached.thresholds.has(threshold)){preparation.stats.hits++;progress('Groupes réutilisés · aucun recalcul du recouvrement.');return cached.thresholds.get(threshold);}
 const patches=preparation.patches,records=[];
 for(let z=0;z<blocks.length;z++){
  if(cancelled())throw Error('Regroupement annulé.');const zone=blocks[z];
  const points=cachedZonePoints(preparation,zone);
  records.push({zone,points});if(z%32===0){progress(`Préparation du recouvrement ${z+1}/${blocks.length}`);await tick();}
 }
 records.sort((a,b)=>b.zone.score-a.zone.score||a.zone.zoneId-b.zone.zoneId);
 // Index only a reference-set prefix. Any set with Jaccard >= threshold must
 // intersect this prefix (pigeonhole bound), so this filter misses no matches.
 // Groups stay attached to an unchanged representative: no transitive chaining.
 let native=null;
 if(hasNativeCompute()){
  const request=async full=>{const payload={op:'groups',context:cached.context,threshold};if(full)payload.records=records.map(r=>({direction:r.zone.direction,points:r.points.map(p=>Array.from(p))}));const result=await nativeCompute(payload,{cancelled,priority,progress:(n,t)=>progress(`Regroupement C++ · ${n}/${t}`)}),groups=Array.isArray(result)?result:result?.groups;if(!validNativeGroups(groups,records.length))throw Error('Groupes natifs incomplets');cached.nativeReady=result?.prepared===true;return groups;};
  try{try{native=await request(!cached.nativeReady);}catch(error){if(cancelled())throw error;cached.nativeReady=false;native=await request(true);}}
  catch(error){if(cancelled())throw error;cached.nativeReady=false;native=await nativeOrFallback({op:'groups',records:records.map(r=>({direction:r.zone.direction,points:r.points.map(p=>Array.from(p))})),threshold},{cancelled,priority,progress:(n,t)=>progress(`Regroupement C++ · ${n}/${t}`)});}
 }

 if(native&&!validNativeGroups(native,records.length))native=null;
 const prefixIndex=new Map(),groups=native?native.map(g=>({reference:records[g.reference],members:g.members.map(i=>records[i].zone),similarities:g.similarities.map(([i,fragment1,fragment2])=>({zoneId:records[i].zone.zoneId,fragment1,fragment2}))})):[];
 for(let z=0;!native&&z<records.length;z++){
  if(cancelled())throw Error('Regroupement annulé.');const r=records[z],candidates=new Set();
  for(const p of r.points[0])for(const i of prefixIndex.get(p)??[])candidates.add(i);
  let best=-1,bestSimilarity=-1,bestValues=null;
  for(const i of candidates){const g=groups[i];if(g.reference.zone.direction!==r.zone.direction)continue;
   const ref=g.reference.points;
   if([0,1].some(f=>Math.min(ref[f].length,r.points[f].length)/Math.max(1,ref[f].length,r.points[f].length)+1e-12<threshold))continue;
   const values=ref.map((p,f)=>pointJaccard(p,r.points[f])),similarity=Math.min(...values);
   if(similarity+1e-12>=threshold&&(similarity>bestSimilarity||(similarity===bestSimilarity&&i<best))){best=i;bestSimilarity=similarity;bestValues=values;}
  }
  if(best>=0){groups[best].members.push(r.zone);groups[best].similarities.push({zoneId:r.zone.zoneId,fragment1:bestValues[0],fragment2:bestValues[1]});}
  else{
   const i=groups.length;groups.push({reference:r,members:[r.zone],similarities:[{zoneId:r.zone.zoneId,fragment1:1,fragment2:1}]});
   const prefix=Math.min(r.points[0].length,Math.floor((1-threshold)*r.points[0].length+1e-9)+1);
   for(let n=0;n<prefix;n++){const p=r.points[0][n];if(!prefixIndex.has(p))prefixIndex.set(p,[]);prefixIndex.get(p).push(i);}
  }
  if(z%32===0){progress(`Regroupement ${z+1}/${records.length} · ${groups.length} groupes`);await tick();}
 }
 const links=await preparedContourLinks(sets,raws,contourLinks,{cancelled,priority,progress:(n,t)=>progress(`Contours C++ · ${n}/${t}`)}),output=[];
 for(let i=0;i<groups.length;i++){
  if(cancelled())throw Error('Regroupement annulé.');const group=groups[i],reference=group.reference.zone,pairs=new Map();
  for(const member of group.members)for(const pair of member.pairs)if(!pairs.has(`${pair.a}|${pair.b}`))pairs.set(`${pair.a}|${pair.b}`,pair);
  let supported=0;
  for(const pair of pairs.values())for(const side of ['previous','next']){const a=links[0].get(pair.a)?.[side],targetSide=reference.direction===1?side:side==='previous'?'next':'previous',b=links[1].get(pair.b)?.[targetSide];if(a!==null&&a!==undefined&&b!==null&&b!==undefined&&pairs.has(`${a}|${b}`))supported++;}
  const list=[...pairs.values()],possible=list.length*2,continuity=possible?supported/possible:0,meanQuality=list.length?list.reduce((sum,p)=>sum+p.quality,0)/list.length:0;
  const anchorLayers=[0,1].map(f=>[...new Set(list.map(p=>patches[f].get(f?p.b:p.a).layer))].sort((a,b)=>a-b)),layerRanges=anchorLayers.map(list=>[list[0],list.at(-1)]);
  output.push({isGroup:true,zoneId:i+1,referenceZoneId:reference.zoneId,memberZoneIds:group.members.map(z=>z.zoneId).sort((a,b)=>a-b),members:group.members,similarities:group.similarities,minSimilarity:group.similarities.reduce((minimum,v)=>Math.min(minimum,v.fragment1,v.fragment2),1),groupThreshold:threshold,pairs:list,direction:reference.direction,possible,supported,continuity,meanQuality,score:100*continuity*meanQuality,closed:possible>0&&supported===possible,layers:layerRanges.map(r=>r[0]),layerRanges,anchorLayers});
  if(i%32===0)await tick();
 }
 for(const group of output){const contact=cached.geometry.get(groupSignature(group));if(contact)group.mechanicalContact=contact;}cached.thresholds.set(threshold,output);if(cached.thresholds.size>6)cached.thresholds.delete(cached.thresholds.keys().next().value);return output;
}
