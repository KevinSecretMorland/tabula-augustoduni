import {circleLimits,fragmentCircleScale} from './automatic-circles.js';
import {nativeSliceGeometry,nativePatchFits} from './native-compute.js';
import {sampleIndices,neighborhoodSearch,fitPratt,sliceContour,segmentNormals,referenceNormal,normalDifference} from './circle-analysis.js';
import {patchFit} from './patch-analysis.js';
import {comparisonBand} from './icp-classes.js';
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;
const spread=a=>{const m=mean(a);return Math.sqrt(mean(a.map(x=>(x-m)**2)));};
const features=p=>[mean(p.curvatures),spread(p.curvatures),p.fit.curvature,0,mean(p.angles),spread(p.angles),...p.normal];
// Lazy evaluation of the same circles and layer patches as comparisonPatches.
// Only exact selected anchors and their closest valid neighbouring layer patches
// are fitted. Baseline circle membership is retained for identical descriptors.
export async function selectedPatchGeometry(model,anchors,{progress=()=>{},cancelled=()=>false}={}){
 const s=model.state;if(s.axis!==2)throw Error('Choisissez les coupes Z dans l’atelier.');
 const required=new Set(anchors),buckets=new Map(),cache=new Map(),patches=[];patches.skippedIncomplete=0;
 for(let i=0;i<s.bands.ids.length;i++){const layer=s.bands.ids[i];if(!buckets.has(layer))buckets.set(layer,[]);buckets.get(layer).push(i);}
 let work=0;const tick=async()=>{if(++work%128===0){progress(work);await new Promise(r=>setTimeout(r,0));if(cancelled())throw Error('Calcul annulé');}};
 async function context(layer,step){const key=layer+'|'+step;if(cache.has(key))return cache.get(key);const ids=buckets.get(layer)??[],limits=circleLimits(s.raw,ids,2,model.autoCircle,model.autoCircleLength??(model.autoCircle?fragmentCircleScale(s):0)),contour=sliceContour(s.raw,ids,2),sampled=sampleIndices(s.raw,ids,2,step);if(!contour||sampled.length<(limits?3:model.neighborhood)){cache.set(key,null);return null;}
  const native=await nativeSliceGeometry(s.raw,ids,2,step,model.neighborhood,model.stride,ids.filter(i=>required.has(i)),{limits,cancelled,progress:n=>progress(work+n)});
  const nearest=neighborhoodSearch(s.raw,sampled,2,limits),inverted=new Map(),circles=new Map(),bases=new Map(),baseline=new Set();
  for(let k=0;k<sampled.length;k+=model.stride){const anchor=sampled[k],neighbors=nearest(anchor,model.neighborhood),row={anchor,neighbors};baseline.add(anchor);for(const i of neighbors){if(!inverted.has(i))inverted.set(i,[]);inverted.get(i).push(row);}await tick();}
  if(native)for(const row of native.rows)circles.set(row.anchor,row.fit?{...row,referenceNormal:row.reference.vector}:null);
  const fitAnchors=[...new Set([...sampled,...ids.filter(i=>required.has(i))])],nativeFitMap=new Map();
  if(native){const usable=[],groups=[];for(const anchor of fitAnchors){let related=(inverted.get(anchor)??[]).map(r=>circles.get(r.anchor)).filter(Boolean);if(!related.length&&required.has(anchor)){const own=circles.get(anchor);if(own)related=[own];}if(related.length){usable.push(anchor);groups.push(related.flatMap(r=>r.neighbors));}}const fits=await nativePatchFits(s.raw,ids,2,groups,{cancelled,progress:n=>progress(work+n)});if(fits)for(let i=0;i<usable.length;i++)nativeFitMap.set(usable[i],fits[i]);}
  function circle(row){if(circles.has(row.anchor))return circles.get(row.anchor);let result=null;try{const fit=fitPratt(row.neighbors.map(i=>[s.raw[i*3],s.raw[i*3+1]]));fit.convexity=contour.contains(fit.x,fit.y)?1:-1;fit.curvature=fit.convexity/fit.radius;const normals=segmentNormals(s.raw,row.neighbors,2,fit,contour),reference=referenceNormal(s.raw,row.neighbors,normals);for(const n of normals)n.deviation=normalDifference(reference.vector,n.vector);result={...row,fit,normals,referenceNormal:reference.vector};}catch{}circles.set(row.anchor,result);return result;}
  function base(anchor){if(bases.has(anchor))return bases.get(anchor);let result=null;const memberships=inverted.get(anchor);let related=(memberships??[]).map(circle).filter(Boolean);if(!related.length&&required.has(anchor)){const fallback=circle({anchor,neighbors:nearest(anchor,model.neighborhood)});if(fallback)related=[fallback];}
   if(related.length)try{const patch=nativeFitMap.get(anchor)??patchFit(s.raw,related.flatMap(r=>r.neighbors),2,contour);if(patch.error)throw Error(patch.error);const curvatures=related.map(r=>r.fit.curvature),angles=related.flatMap(r=>r.normals.filter(n=>n.deviation).map(n=>n.deviation.angle*Math.PI/180)),normal=referenceNormal(s.raw,patch.indices,related.flatMap(r=>r.normals)).vector;if(angles.length&&normal){const angle=model.rotationZ??0;result={anchor,layer,step,...patch,curvatures,angles,normal:[normal[0]*Math.cos(angle)-normal[1]*Math.sin(angle),normal[0]*Math.sin(angle)+normal[1]*Math.cos(angle)],sourceNormal:normal,circles:related};}}catch{}
   bases.set(anchor,result);return result;
  }
  const value={sampled,base,baseline,circle,nearest};cache.set(key,value);return value;
 }
 for(const anchor of required){for(const step of model.visible){if(cancelled())throw Error('Calcul annulé');const layer=s.bands.ids[anchor],ctx=await context(layer,step);if(!ctx)continue;
  // The ordinary pipeline also requires a valid circle at the selected anchor.
  if(!ctx.circle({anchor,neighbors:ctx.nearest(anchor,model.neighborhood)}))continue;
  const own=ctx.base(anchor);if(!own)continue;const band=comparisonBand(model,layer),pieces=[];
  for(let l=band.first;l<=band.last;l++){if(l===layer){pieces.push(own);continue;}const other=await context(l,step);if(!other)continue;const distance=i=>(s.raw[i*3]-s.raw[anchor*3])**2+(s.raw[i*3+1]-s.raw[anchor*3+1])**2;const ordered=other.sampled.slice().sort((a,b)=>distance(a)-distance(b));for(const i of ordered){const p=other.base(i);if(p){pieces.push(p);break;}}await tick();}
  if(pieces.length!==band.count){patches.skippedIncomplete++;continue;}const curvatures=pieces.flatMap(p=>p.curvatures),pc=pieces.map(p=>p.fit.curvature),angles=pieces.flatMap(p=>p.angles);patches.push({id:patches.length,anchor,layer,step,pieces,profiles:pieces.map(features),anchorFeatures:features(own),indices:[...new Set(pieces.flatMap(p=>p.indices))],features:[mean(curvatures),spread(curvatures),mean(pc),spread(pc),mean(angles),spread(angles),mean(pieces.map(p=>p.normal[0])),mean(pieces.map(p=>p.normal[1]))]});progress(work,patches.length);
 }}return patches;
}
