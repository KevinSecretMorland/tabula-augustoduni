import {complementarityError} from './correspondence-analysis.js';
import {contactSurface,mechanicalContactAsync} from './mechanical-contact.js';

export const zoneCriteria={
 geometry:'Compatibilité géométrique',neighbors:'Continuité du voisinage',
 patch:'Courbures des patchs',local:'Courbures locales',normals:'Normales'
};
export const defaultZonePriorities=Object.keys(zoneCriteria);
export const defaultZoneWeights=[40,25,15,10,10];
export const minimumSuggestedZoneWeight=5;
const bandSize=5;
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const band=value=>Number.isFinite(value)?Math.min(100/bandSize-1,Math.floor(Math.max(0,value)/bandSize)):-1;
const similarity=distance=>Number.isFinite(distance)?100/(1+distance):NaN;
const priorityKeys=values=>({
 geometry:Number.isFinite(values.geometry)?values.geometry:-1,
 neighbors:band(values.neighbors),patch:band(values.patch),local:band(values.local),normals:band(values.normals)
});
const distanceCache=new WeakMap();

function meanZoneDistances(block,distances){
 const cached=distanceCache.get(block);
 if(cached?.measure===distances&&cached.pairs===block.pairs)return cached.means;
 const sums=[0,0,0],counts=[0,0,0];
 for(const {a,b} of block.pairs){
  const values=distances(a,b);
  for(let i=0;i<sums.length;i++)if(Number.isFinite(values?.[i])){sums[i]+=values[i];counts[i]++;}
 }
 const means=sums.map((sum,i)=>counts[i]?sum/counts[i]:NaN);
 distanceCache.set(block,{measure:distances,pairs:block.pairs,means});
 return means;
}

export function zonePriorityValues(block,distances){
 const [local,patch,normals]=meanZoneDistances(block,distances);
 return {geometry:block.mechanicalContact?.score,neighbors:100*block.continuity,
  patch:similarity(patch),local:similarity(local),normals:similarity(normals)};
}

export function zoneDistances(sets,scales,settings){
 const maps=sets.map(list=>new Map(list.map(p=>[p.id,p])));
 return (a,b)=>{
  const pa=maps[0].get(a),pb=maps[1].get(b);
  return pa&&pb?complementarityError(pa,pb,scales,settings.weights,settings.method).groups:null;
 };
}

export function zoneContact(block,maps,raws,centers,rotations,tolerance,options){
 const surfaces=maps.map((map,f)=>{
  const ids=new Set(block.pairs.map(pair=>f?pair.b:pair.a));
  return contactSurface([...ids].sort((a,b)=>a-b).map(id=>map.get(id)),raws[f],rotations[f],centers[f][2],centers[f].slice(0,2));
 });
 return mechanicalContactAsync(...surfaces,tolerance,options);
}

function decidingCriterion(a,b,priorities){
 return priorities.find(key=>a[key]!==b[key]);
}

export function orderZonePriorities(blocks,priorities,distances){
 const rows=blocks.map(block=>({block,keys:priorityKeys(zonePriorityValues(block,distances))}));
 rows.sort((a,b)=>{
  const key=decidingCriterion(a.keys,b.keys,priorities);
  return key?b.keys[key]-a.keys[key]:b.block.score-a.block.score||a.block.zoneId-b.block.zoneId;
 });
 for(let i=0;i<rows.length;i++){
  const row=rows[i],next=rows[i+1];
  row.block.priorityDecision=next?decidingCriterion(row.keys,next.keys,priorities)??(row.block.score===next.block.score?'id':'score'):null;
 }
 return rows.map(row=>row.block);
}

export function normalizeZoneWeights(weights){
 if(!Array.isArray(weights)||weights.length!==defaultZonePriorities.length||weights.some(v=>!Number.isFinite(v)||v<0||v>100))
  throw Error('Saisissez des poids entre 0 et 100.');
 const total=weights.reduce((sum,value)=>sum+value,0);
 if(!total)throw Error('Donnez un poids positif à au moins un critère.');
 return weights.map(value=>value/total);
}

// Midranks map each criterion onto the same scale, even when its raw values
// cover a narrow range. Ties share a percentile. Missing values contribute 0.
export function calibratedZoneValues(rows){
 const values=rows.map(()=>new Float64Array(defaultZonePriorities.length));
 defaultZonePriorities.forEach((key,criterion)=>{
  const sorted=rows.flatMap((row,index)=>Number.isFinite(row[key])?[{value:row[key],index}]:[]).sort((a,b)=>a.value-b.value);
  for(let i=0;i<sorted.length;){
   let end=i+1;
   while(end<sorted.length&&sorted[end].value===sorted[i].value)end++;
   const rank=(i+end)/(2*sorted.length);
   for(let j=i;j<end;j++)values[sorted[j].index][criterion]=rank;
   i=end;
  }
 });
 return values;
}

function weightedScore(values,weights){
 let score=0;
 for(let i=0;i<weights.length;i++)score+=values[i]*weights[i];
 return Math.round(score*1e12)/1e12;
}

export function orderZoneWeights(blocks,weights,distances){
 const normalized=normalizeZoneWeights(weights),raw=blocks.map(b=>zonePriorityValues(b,distances)),values=calibratedZoneValues(raw);
 blocks.forEach((block,i)=>{
  const [local,patch,normals]=meanZoneDistances(block,distances),{geometry,neighbors}=raw[i];
  block.weightedScore=100*weightedScore(values[i],normalized);
  block.weightedDetail={
   measured:[geometry,neighbors,patch,local,normals].map(value=>Number.isFinite(value)?value:null),
   percentiles:Array.from(values[i],rank=>100*rank),weights:normalized
  };
 });
 return blocks.slice().sort((a,b)=>b.weightedScore-a.weightedScore||b.score-a.score||a.zoneId-b.zoneId);
}

function permutations(keys){
 if(!keys.length)return [[]];
 return keys.flatMap((key,i)=>permutations(keys.filter((_,j)=>j!==i)).map(rest=>[key,...rest]));
}

function evaluateOrders(zones,orders,top){
 const ranked=zones.map(zone=>({...zone,keys:priorityKeys(zone.values)}));
 return orders.map(order=>{
  // Only the best five positions are needed. Keep stable ties by the original
  // coherence score and the order in which the zones were reconstructed.
  const compare=(a,b)=>{
   for(const key of order){const delta=b.keys[key]-a.keys[key];if(delta)return delta;}
   return b.score-a.score||a.index-b.index;
  };
  const best=[];
  for(const zone of ranked){
   if(best.length===top&&compare(zone,best.at(-1))>=0)continue;
   const i=best.findIndex(other=>compare(zone,other)<0);
   best.splice(i<0?best.length:i,0,zone);
   if(best.length>top)best.pop();
  }
  const first=best.findIndex(zone=>zone.positive);
  return {hit:first>=0?1:0,reciprocal:first>=0?1/(first+1):0};
 });
}

async function validateCandidates(pairs,candidates,evaluate,{cancelled=()=>false,progress=()=>{}}={}){
 const top=5,tables=[];
 for(const [i,pair] of pairs.entries()){
  if(cancelled())throw Error('Recherche annulée.');
  tables.push({fragments:pair.fragments,cases:await evaluate(pair.zones,candidates,top,cancelled)});
  progress(i+1,pairs.length,candidates.length);
  await tick();
 }
 if(cancelled())throw Error('Recherche annulée.');
 function best(pairs){
  const totals=candidates.map(()=>({hit:0,reciprocal:0}));
  for(const {cases} of pairs)cases.forEach((row,i)=>{totals[i].hit+=row.hit;totals[i].reciprocal+=row.reciprocal;});
  return totals.reduce((best,value,i)=>value.hit>totals[best].hit||value.hit===totals[best].hit&&value.reciprocal>totals[best].reciprocal+1e-12?i:best,0);
 }
 let hits=0,folds=0;
 for(const held of tables){
  const train=tables.filter(row=>!row.fragments.some(name=>held.fragments.includes(name)));
  if(!train.length)continue;
  hits+=held.cases[best(train)].hit;
  folds++;
 }
 if(folds<2)throw Error('Il faut au moins deux paires GT exploitables sans fragment commun pour valider le classement.');
 return {candidate:candidates[best(tables)],hits,folds,total:tables.length,top,tested:candidates.length};
}

export async function suggestZonePriorities(pairs,options){
 const {candidate,...report}=await validateCandidates(pairs,permutations(defaultZonePriorities),evaluateOrders,options);
 return {order:candidate,...report};
}

export async function suggestZoneWeights(pairs,options){
 const step=5;
 function grid(remaining,prefix=[]){
  if(prefix.length===defaultZonePriorities.length-1)return [[...prefix,remaining+minimumSuggestedZoneWeight]];
  const results=[];
  for(let extra=0;extra<=remaining;extra+=step)results.push(...grid(remaining-extra,[...prefix,extra+minimumSuggestedZoneWeight]));
  return results;
 }
 // When several weight vectors perform identically, prefer the one closest to
 // the manual preset instead of arbitrarily assigning all the weight to one input.
 const deviation=weights=>weights.reduce((sum,w,i)=>sum+(w-defaultZoneWeights[i])**2,0);
 const distributable=100-minimumSuggestedZoneWeight*defaultZonePriorities.length;
 const candidates=grid(distributable).sort((a,b)=>deviation(a)-deviation(b));
 const {candidate,...report}=await validateCandidates(pairs,candidates,async(zones,weights,top,cancelled)=>{
  const values=calibratedZoneValues(zones.map(z=>z.values)),scores=new Float64Array(zones.length);
  const ahead=(a,b)=>scores[a]>scores[b]||scores[a]===scores[b]&&(zones[a].score>zones[b].score||zones[a].score===zones[b].score&&zones[a].index<zones[b].index);
  const results=[];
  for(const [configuration,candidate] of weights.entries()){
   if(configuration%64===0){if(cancelled())throw Error('Recherche annulée.');await tick();}
   const normalized=normalizeZoneWeights(candidate);
   for(let i=0;i<scores.length;i++)scores[i]=100*weightedScore(values[i],normalized);
   let positive=-1;
   for(let i=0;i<zones.length;i++)if(zones[i].positive&&(positive<0||ahead(i,positive)))positive=i;
   let rank=1;
   if(positive>=0)for(let i=0;i<zones.length&&rank<=top;i++)if(!zones[i].positive&&ahead(i,positive))rank++;
   results.push(positive>=0&&rank<=top?{hit:1,reciprocal:1/rank}:{hit:0,reciprocal:0});
  }
  return results;
 },options);
 return {weights:candidate,...report};
}
