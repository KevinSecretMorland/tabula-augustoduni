import {contactSurface,mechanicalContactAsync} from './mechanical-contact.js';
import {measureProfilePlacements} from './profile-contact.js';
import {calibratedZoneValues,defaultZoneWeights,normalizeZoneWeights,zonePriorityValues} from './zone-priorities.js';

const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const angleTolerance=3*Math.PI/180;
const overlapMinimum=.5;
const paused=()=>Error('Calcul de confiance annulé.');
export const assemblyScoreMethod='joint-profile-xy-v2';

export function confidenceWeights(weights){
 return weights?.length===5&&weights.every(v=>Number.isFinite(v)&&v>0)?weights.slice():defaultZoneWeights.slice();
}

function rankValues(items,weights){
 const normalized=normalizeZoneWeights(weights),values=calibratedZoneValues(items.map(item=>item.values));
 items.forEach((item,i)=>{item.score=100*values[i].reduce((sum,value,j)=>sum+value*normalized[j],0);});
}

function physicalPlacement(placement){
 return placement&&Number.isFinite(placement.rotationZ)&&placement.translation?.length>=2&&placement.translation.slice(0,2).every(Number.isFinite);
}
function xyAt(pose,[x,y]){
 const c=Math.cos(pose.rotationZ),s=Math.sin(pose.rotationZ);
 return [c*x-s*y+pose.translation[0],s*x+c*y+pose.translation[1]];
}
export function similarPlacement(a,b,center,tolerance){
 if(!physicalPlacement(a)||!physicalPlacement(b))return false;
 const d=a.rotationZ-b.rotationZ,pa=xyAt(a,center),pb=xyAt(b,center);
 return Math.abs(Math.atan2(Math.sin(d),Math.cos(d)))<=angleTolerance&&Math.hypot(pa[0]-pb[0],pa[1]-pb[1])<=tolerance;
}

function overlap(a,b){
 const [small,large]=a.size>b.size?[b,a]:[a,b];
 if(!small.size||small.size<overlapMinimum*large.size)return false;
 let common=0;
 for(const id of small)if(large.has(id))common++;
 return common>=overlapMinimum*(small.size+large.size-common);
}
function addPoints(target,points){for(const point of points)target.add(point);}
function pointsForBlock(block,ctx){
 const points=[new Set(),new Set()];
 for(const pair of block.pairs){
  addPoints(points[0],ctx.patchMaps[0].get(pair.a)?.indices??[]);
  addPoints(points[1],ctx.patchMaps[1].get(pair.b)?.indices??[]);
 }
 return points;
}

function candidatePairs(blocks,limit){
 const seen=new Map(),pool=[];
 let depth=0,hasMore=true;
 // Take candidates from each ranked zone before taking another from the same zone.
 while(hasMore){
  hasMore=false;
  for(const block of blocks){
   const p=block.pairs[depth];
   if(!p)continue;
   hasMore=true;
   const key=p.a+'|'+p.b,old=seen.get(key);
   if(old){old.continuity=Math.max(old.continuity,block.continuity??0);continue;}
   if(pool.length===limit)continue;
   const pair={a:p.a,b:p.b,pairs:[{a:p.a,b:p.b}],continuity:block.continuity??0};
   seen.set(key,pair);pool.push(pair);
  }
  depth++;
 }
 return pool;
}

export function distinctPatchCandidates(candidates,fragment,center,tolerance){
 const references=[];
 for(const candidate of candidates){
  const same=references.find(group=>overlap(group.best.points[1-fragment],candidate.points[1-fragment])&&
   similarPlacement(group.best.placement,candidate.placement,center,tolerance));
  if(same)same.members.push(candidate);
  else references.push({best:candidate,members:[candidate]});
 }
 return references;
}

export async function analyzePatchCandidates(blocks,ctx,{weights,limit=1200,tolerance=.1,cancelled=()=>false,progress=()=>{},contact=mechanicalContactAsync}={}){
 const candidates=candidatePairs(blocks,limit),evaluated=[];
 const centers=ctx.models.map(m=>m.state.center),rotations=ctx.models.map(m=>m.rotationZ??0),cache=[new Map(),new Map()];
 function surface(f,id){
  const stored=cache[f].get(id);
  if(stored)return stored;
  const patch=ctx.patchMaps[f].get(id);
  const value=contactSurface([patch],ctx.raws[f],rotations[f],centers[f][2],centers[f].slice(0,2));
  cache[f].set(id,value);return value;
 }
 for(const [i,pair] of candidates.entries()){
  if(cancelled())throw paused();
  try{
   pair.mechanicalContact=await contact(surface(0,pair.a),surface(1,pair.b),tolerance,{cancelled});
   const values=zonePriorityValues(pair,ctx.priorityDistances);
   if(Object.values(values).every(Number.isFinite)&&physicalPlacement(pair.mechanicalContact.placement)){
    evaluated.push({a:pair.a,b:pair.b,values,placement:pair.mechanicalContact.placement,points:pointsForBlock(pair,ctx)});
   }
  }catch(error){if(cancelled())throw error;}
  if((i+1)%8===0){progress(i+1,candidates.length);await tick();}
 }
 rankValues(evaluated,weights);
 evaluated.sort((a,b)=>b.score-a.score||a.a-b.a||a.b-b.b);
 const lists=[new Map(),new Map()];
 for(const candidate of evaluated)for(const [f,id] of [candidate.a,candidate.b].entries()){
  if(!lists[f].has(id))lists[f].set(id,[]);
  lists[f].get(id).push(candidate);
 }
 const threshold=2*tolerance,selected=new Set();
 const patches=lists.map((list,f)=>[...list].map(([patch,candidates])=>{
  const groups=distinctPatchCandidates(candidates,f,centers[1],threshold);
  const best=groups[0].best,alternative=groups[1]?.best;
  selected.add(best.a+'|'+best.b);
  return {patch,a:best.a,b:best.b,score:best.score,alternative:alternative?.score??null,alternativeA:alternative?.a??null,alternativeB:alternative?.b??null,
   margin:alternative?Math.max(0,best.score-alternative.score):null,groups:groups.length,equivalents:groups[0].members.length};
 }).sort((a,b)=>b.score-a.score||a.patch-b.patch));
 progress(candidates.length,candidates.length);
 return {evaluated,selected,patches,attempted:candidates.length,missing:candidates.length-evaluated.length};
}

export async function analyzeAssemblies(blocks,ctx,{tolerance=.1,cancelled=()=>false,progress=()=>{},calculateContact=async()=>{}}={}){
 const candidates=[],center=ctx.models[1].state.center;
 for(const [i,block] of blocks.entries()){
  if(cancelled())throw paused();
  await calculateContact(block);
  const {placement,score}=block.mechanicalContact??{};
  if(physicalPlacement(placement)&&Number.isFinite(score))
   candidates.push({id:block.zoneId,score,placement,pairs:block.pairs});
  progress(i+1,blocks.length,'zones');
  if(i%4===0)await tick();
 }
 candidates.sort((a,b)=>b.score-a.score||a.id-b.id);
 const groups=[];
 for(const candidate of candidates){
  let group=groups.find(g=>similarPlacement(g[0].placement,candidate.placement,center,2*tolerance));
  if(!group){group=[];groups.push(group);}
  group.push(candidate);
 }
 const hypotheses=[];
 const centers=ctx.models.map(m=>m.state.center),rotations=ctx.models.map(m=>m.rotationZ??0);
 for(const [i,zones] of groups.entries()){
  if(cancelled())throw paused();
  const ids=[new Set(),new Set()];
  for(const zone of zones)for(const pair of zone.pairs){
   ids[0].add(pair.a);ids[1].add(pair.b);
  }
  let surfaces;
  try{
   surfaces=ids.map((set,f)=>contactSurface([...set].sort((a,b)=>a-b).map(id=>ctx.patchMaps[f].get(id)).filter(Boolean),
    ctx.raws[f],rotations[f],centers[f][2],centers[f].slice(0,2),{requireMeanNormal:false}));
  }catch(error){
   // Zones with insufficient geometry do not define a measurable placement.
   if(cancelled())throw error;
  }
  if(surfaces){
   const measurements=measureProfilePlacements(surfaces[0],surfaces[1],tolerance,zones.map(zone=>zone.placement));
   let best=null;
   for(const [j,m] of measurements.entries()){
    if(!(m.length>0))continue;
    const score=Math.min(100,m.score)*(1-m.penetration/100);
    // Length helps choose between placements. The reported score measures only the chosen interface.
    const evidence=score*Math.sqrt(m.length*m.contact/100);
    if(!best||evidence>best.evidence||(evidence===best.evidence&&score>best.score))
     best={reference:zones[j].id,zones:zones.map(zone=>zone.id),score,evidence,placement:zones[j].placement};
   }
   if(best)hypotheses.push(best);
  }
  progress(i+1,groups.length,'placements');
  if(i%4===0)await tick();
 }
 hypotheses.sort((a,b)=>b.evidence-a.evidence||b.score-a.score||a.reference-b.reference);
 return {method:assemblyScoreMethod,hypotheses,score:hypotheses[0]?.score??(blocks.length?null:0),
  candidates:blocks.length,usable:candidates.length};
}

export function probabilityCurve(samples){
 const rows=samples.filter(s=>Number.isFinite(s.score)&&Number.isFinite(s.weight??1)&&(s.weight??1)>0&&[0,1].includes(s.label)).slice().sort((a,b)=>a.score-b.score);
 if(!rows.some(r=>r.label===0)||!rows.some(r=>r.label===1))return [];
 const groups=[];
 for(const row of rows){
  const w=row.weight??1;
  const last=groups.at(-1);
  if(last?.max===row.score){last.weight+=w;last.positive+=w*row.label;}
  else groups.push({min:row.score,max:row.score,weight:w,positive:w*row.label});
 }
 const blocks=[];
 for(const group of groups){
  blocks.push(group);
  while(blocks.length>1){
   const a=blocks.at(-2),b=blocks.at(-1);
   if(a.positive/a.weight<=b.positive/b.weight)break;
   blocks.pop();a.max=b.max;a.weight+=b.weight;a.positive+=b.positive;
  }
 }
 return blocks.map(({min,max,positive,weight})=>({min,max,probability:positive/weight}));
}
export function predictedProbability(curve,score){
 if(!Number.isFinite(score)||!curve?.length||score<curve[0].min||score>curve.at(-1).max)return null;
 const next=curve.findIndex(block=>score<=block.max);
 if(score>=curve[next].min||next===0)return curve[next].probability;
 const a=curve[next-1],b=curve[next],fraction=(score-a.max)/(b.min-a.max);
 return a.probability+(b.probability-a.probability)*fraction;
}

export function calibrationContacts(candidates,labels,center,tolerance,selected=null){
 const refs=[],index=new Map();
 for(const candidate of candidates){
  const id=candidate.a+'|'+candidate.b,label=labels.get(id),selectedScore=!selected||selected.has(id)?candidate.score:null;
  const possible=new Set();
  for(const id of candidate.points[0])for(const group of index.get(id)??[])possible.add(group);
  const group=[...possible].find(g=>overlap(g.best.points[0],candidate.points[0])&&overlap(g.best.points[1],candidate.points[1])&&
   similarPlacement(g.best.placement,candidate.placement,center,tolerance));
  if(group){
   group.positive ||=label===1;
   group.allNegative &&=label===0;
   if(selectedScore!==null)group.selectedScore=Math.max(group.selectedScore??-Infinity,selectedScore);
   continue;
  }
  const current={best:candidate,positive:label===1,allNegative:label===0,selectedScore};
  refs.push(current);
  for(const id of candidate.points[0]){
   if(!index.has(id))index.set(id,[]);
   index.get(id).push(current);
  }
 }
 return refs.flatMap(g=>g.selectedScore!==null&&(g.positive||g.allNegative)?[{score:g.selectedScore,label:+g.positive}]:[]);
}
