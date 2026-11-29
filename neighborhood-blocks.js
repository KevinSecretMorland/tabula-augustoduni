import {preparedContourLinks} from './contour-link-cache.js';
import {nativeOrFallback} from './native-compute.js';
// A conservative contour graph: only neighbours on the same layer/resolution
// sharing real source points can form a continuous run. IDs need not be ordered.
export function contourLinks(patches,raw){
 const groups=new Map(),links=new Map();
 for(const p of patches){const key=`${p.layer}|${p.step}`;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);links.set(p.id,{previous:null,next:null});}
 for(const group of groups.values()){
  if(group.length<2)continue;
  const cx=group.reduce((s,p)=>s+raw[p.anchor*3],0)/group.length,cy=group.reduce((s,p)=>s+raw[p.anchor*3+1],0)/group.length;
  group.sort((a,b)=>Math.atan2(raw[a.anchor*3+1]-cy,raw[a.anchor*3]-cx)-Math.atan2(raw[b.anchor*3+1]-cy,raw[b.anchor*3]-cx)||a.id-b.id);
  const own=p=>p.pieces?.find(piece=>piece.layer===p.layer)?.indices??p.indices;
  const sets=new Map(group.map(p=>[p.id,new Set(own(p))]));
  for(let i=0;i<group.length;i++){
   const p=group[i],q=group[(i+1)%group.length];
   if(p===q||p.anchor===q.anchor)continue;
   if(own(q).some(index=>sets.get(p.id).has(index))){links.get(p.id).next=q.id;links.get(q.id).previous=p.id;}
  }
 }
 return links;
}
const tick=()=>new Promise(r=>setTimeout(r,0));
const key=(a,b)=>`${a}|${b}`;
export async function neighborhoodBlocks({sets,raws,seeds,quality,minQuality=.7,minSize=5,cancelled=()=>false,progress=()=>{},allowed=()=>true}){
 if(sets.some(s=>!s.length))throw Error('Calculez les correspondances avant de rechercher des blocs.');
 if(!Number.isInteger(minSize)||minSize<3)throw Error('Un bloc doit contenir au moins 3 paires.');
 if(!Number.isFinite(minQuality)||minQuality<0||minQuality>1)throw Error('Le seuil de correspondance doit être compris entre 0 et 100 %.');
 const links=await preparedContourLinks(sets,raws,contourLinks,{cancelled,progress:(n,t)=>progress(`Contours C++ · ${n}/${t}`)}),lookup=sets.map(s=>new Map(s.map(p=>[p.id,p]))),evaluated=new Set(),nodes=new Map();let done=0,scored=0;
 function check(a,b,value){
  const k=key(a,b);if(evaluated.has(k))return;
  const pa=lookup[0].get(a),pb=lookup[1].get(b);if(!pa||!pb||!allowed(pa)||!allowed(pb))return;
  const q=value??quality({a:pa,b:pb});evaluated.add(k);
  if(!Number.isFinite(q))return;
  scored++;
  if(q>=minQuality)nodes.set(k,{a,b,quality:q});
 }
 // Seed candidates come from all computed best matches and the compact ML top-K
 // summaries, never from the current feature-space display packet.
 for(const seed of seeds){if(cancelled())throw Error('Recherche de voisinage annulée.');check(seed.a,seed.b,seed.quality);if(++done%256===0){progress(`Candidats : ${done}/${seeds.length}`);await tick();}}
 const initial=[...nodes.values()];done=0;
 // Check one contour step around each seed in both orientations, with bounded
 // working storage. Do not grow a Cartesian pair matrix by recursive expansion.
 for(const p of initial){
  if(cancelled())throw Error('Recherche de voisinage annulée.');
  for(const aa of [links[0].get(p.a)?.previous,links[0].get(p.a)?.next])for(const bb of [links[1].get(p.b)?.previous,links[1].get(p.b)?.next])if(aa!==null&&aa!==undefined&&bb!==null&&bb!==undefined)check(aa,bb);
  if(++done%128===0){progress(`Continuité locale : ${done}/${initial.length} candidats · ${nodes.size} paires retenues`);await tick();}
 }
 const stats={evaluated:evaluated.size,scored,qualified:nodes.size,candidates:seeds.length,minQuality,minSize,scope:'best-candidates-and-one-step-contour-neighbours',formula:'100 × supportedNeighbourLinks / (2 × pairCount) × meanPairQuality'};
 const native=await nativeOrFallback({op:'zones',links:links.map(map=>[...map].map(([id,l])=>[id,l.previous,l.next])),nodes:[...nodes.values()],minSize,layersA:Object.fromEntries(sets[0].map(p=>[p.id,p.layer])),layersB:Object.fromEntries(sets[1].map(p=>[p.id,p.layer]))},{cancelled,progress:(n,t)=>progress(`Suites C++ · ${n}/${t}`)});if(native)return {blocks:native,...stats,backend:'cpp'};
 const blocks=[],seenRuns=new Set();
 for(const direction of [1,-1]){
  const visited=new Set(),next=p=>{const a=links[0].get(p.a)?.next,b=links[1].get(p.b)?.[direction===1?'next':'previous'];return nodes.get(key(a,b));},previous=p=>{const a=links[0].get(p.a)?.previous,b=links[1].get(p.b)?.[direction===1?'previous':'next'];return nodes.get(key(a,b));};
  function collect(start){
   const pairs=[],ownA=new Set(),ownB=new Set();let p=start,closed=false;
   while(p&&!visited.has(key(p.a,p.b))&&!ownA.has(p.a)&&!ownB.has(p.b)){
    visited.add(key(p.a,p.b));ownA.add(p.a);ownB.add(p.b);pairs.push(p);p=next(p);
   }
   closed=p===start;
   if(pairs.length<minSize)return;
   const signature=pairs.map(p=>key(p.a,p.b)).sort().join(';');if(seenRuns.has(signature))return;seenRuns.add(signature);
   const possible=2*pairs.length,supported=closed?possible:2*(pairs.length-1),continuity=supported/possible,meanQuality=pairs.reduce((sum,p)=>sum+p.quality,0)/pairs.length;
   blocks.push({pairs,direction,closed,possible,supported,continuity,meanQuality,score:100*continuity*meanQuality,layers:[lookup[0].get(pairs[0].a).layer,lookup[1].get(pairs[0].b).layer]});
  }
  for(const p of nodes.values())if(!previous(p)&&!visited.has(key(p.a,p.b)))collect(p);
  for(const p of nodes.values())if(!visited.has(key(p.a,p.b)))collect(p);
 }
 blocks.sort((a,b)=>b.score-a.score||b.pairs.length-a.pairs.length||a.pairs[0].a-b.pairs[0].a);
 return {blocks,...stats};
}
export function blockPointIndices(block,sets){return [0,1].map(f=>{const ids=new Set(block.pairs.map(p=>f?p.b:p.a)),points=new Set();for(const p of sets[f])if(ids.has(p.id))for(const i of p.indices)points.add(i);return [...points].sort((a,b)=>a-b);});}
