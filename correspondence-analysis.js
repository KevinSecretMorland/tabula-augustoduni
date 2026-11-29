import {circleLimits,fragmentCircleScale} from './automatic-circles.js';
import {nativeSliceGeometry,nativePatchFits,hasNativeCompute,nativeOrFallback} from './native-compute.js';
import {prepareFamilyMetrics,familyDistance,familyDimensions,profileMetrics,profileFamilyDistance} from './mixed-distances.js';
import {comparisonBand} from './icp-classes.js?v=shared-z-reference';
import {sampleIndices,neighborhoodSearch,fitPratt,sliceContour,segmentNormals,referenceNormal,normalDifference} from './circle-analysis.js';
import {patchFit} from './patch-analysis.js';
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:0;
const spread=a=>{const m=mean(a);return Math.sqrt(mean(a.map(v=>(v-m)**2)));};
export const descriptorProfiles=p=>{const profiles=p.profileData?Array.from({length:p.profileData.length/8},(_,i)=>p.profileData.subarray(i*8,i*8+8)):p.profiles??[p.features];return p.anchorFeatures?[p.anchorFeatures,...profiles]:profiles;};
const localFeatures=p=>[mean(p.curvatures),spread(p.curvatures),p.fit.curvature,0,mean(p.angles),spread(p.angles),...p.normal];
const yieldUI=()=>new Promise(r=>setTimeout(r,0));
// Rapport entre les dispersions orthogonale et longitudinale autour de la droite ajustée en XY.
export function layerTransverseSpread(raw,indices){
 let xFirst,yFirst,xSecond,ySecond,distinct=1,n=0,xMean=0,yMean=0,xx=0,xy=0,yy=0;
 for(const i of indices){
  const x=raw[3*i],y=raw[3*i+1],dx=x-xMean,dy=y-yMean;
  if(n===0){xFirst=x;yFirst=y;}
  else if(distinct<3&&(x!==xFirst||y!==yFirst)){
   if(distinct===1){xSecond=x;ySecond=y;distinct=2;}
   else if(x!==xSecond||y!==ySecond)distinct=3;
  }
  n++;xMean+=dx/n;yMean+=dy/n;
  xx+=dx*(x-xMean);xy+=dx*(y-yMean);yy+=dy*(y-yMean);
 }
 const major=(xx+yy+Math.hypot(xx-yy,2*xy))/2;
 if(distinct<3||!(major>0))return null;
 return 100*Math.sqrt(Math.max(0,(xx/major)*(yy/major)-(xy/major)**2));
}
// Try a connected pair of straight segments, with the turn concentrated at their junction.
export function layerHasStraightCorner(raw,indices,threshold){
 const unique=new Map();
 for(const i of indices){
  const x=raw[i*3],y=raw[i*3+1];
  unique.set(`${x}:${y}`,[x,y]);
 }
 const points=[...unique.values()],n=points.length,minimum=Math.max(6,Math.ceil(n*.15));
 if(n<2*minimum)return false;
 const [originX,originY]=points[0];
 let xx=0,xy=0,yy=0,xSum=0,ySum=0;
 for(const point of points){
  const x=point[0]-originX,y=point[1]-originY;
  point[0]=x;point[1]=y;
  xSum+=x;ySum+=y;xx+=x*x;xy+=x*y;yy+=y*y;
 }
 const axis=.5*Math.atan2(2*(xy-xSum*ySum/n),xx-yy-(xSum*xSum-ySum*ySum)/n);
 const angleBetween=(a,b)=>Math.acos(Math.min(1,Math.abs(Math.cos(a-b))));
 // The second projection can separate arms when the corner folds back toward itself.
 for(const angle of [axis,axis+Math.PI/2]){
  const ux=Math.cos(angle),uy=Math.sin(angle);
  const sorted=points.map(([x,y])=>({x,y,t:x*ux+y*uy})).sort((a,b)=>a.t-b.t);
  const sums=new Float64Array((n+1)*5);
  for(let i=0;i<n;i++){
   const {x,y}=sorted[i],j=i*5;
   sums[j+5]=sums[j]+x;sums[j+6]=sums[j+1]+y;sums[j+7]=sums[j+2]+x*x;
   sums[j+8]=sums[j+3]+x*y;sums[j+9]=sums[j+4]+y*y;
  }
  function line(start,end){
   const a=start*5,b=end*5,count=end-start,x=(sums[b]-sums[a])/count,y=(sums[b+1]-sums[a+1])/count;
   const xx=(sums[b+2]-sums[a+2])/count-x*x,xy=(sums[b+3]-sums[a+3])/count-x*y,yy=(sums[b+4]-sums[a+4])/count-y*y;
   const major=(xx+yy+Math.hypot(xx-yy,2*xy))/2;
   if(!(major>0))return null;
   return {x,y,angle:.5*Math.atan2(2*xy,xx-yy),length:Math.sqrt(major),spread:100*Math.sqrt(Math.max(0,(xx/major)*(yy/major)-(xy/major)**2))};
  }
  const whole=line(0,n);
  if(!whole)continue;
  for(let cut=minimum;cut<=n-minimum;cut++){
   const left=line(0,cut),right=line(cut,n);
   if(!left||!right)continue;
   const leftError=left.length*left.spread,rightError=right.length*right.spread;
   const spread=Math.sqrt((cut*leftError**2+(n-cut)*rightError**2)/n)/whole.length;
   if(spread>=threshold||spread>=whole.spread*.6||Math.max(leftError,rightError)>=whole.length*threshold*1.25)continue;
   if(Math.min(left.length,right.length)<.2*Math.max(left.length,right.length))continue;
   const turn=angleBetween(left.angle,right.angle);
   if(turn<7*Math.PI/180)continue;
   const leftMiddle=Math.floor(cut/2),rightMiddle=Math.floor((cut+n)/2);
   const before=line(0,leftMiddle),leftNear=line(leftMiddle,cut),rightNear=line(cut,rightMiddle),after=line(rightMiddle,n);
   if(!before||!leftNear||!rightNear||!after)continue;
   const driftLimit=(arm,other)=>Math.max(2*Math.PI/180,turn*(arm.length<other.length*.6?.65:.41));
   if(angleBetween(before.angle,leftNear.angle)>driftLimit(left,right)||angleBetween(rightNear.angle,after.angle)>driftLimit(right,left))continue;

   const lx=Math.cos(left.angle),ly=Math.sin(left.angle),rx=Math.cos(right.angle),ry=Math.sin(right.angle);
   const t=((right.x-left.x)*ry-(right.y-left.y)*rx)/(lx*ry-ly*rx);
   const jointX=left.x+t*lx,jointY=left.y+t*ly;
   const end=sorted[cut-1],start=sorted[cut];
   if(Math.hypot(end.x-jointX,end.y-jointY)>.85*left.length||Math.hypot(start.x-jointX,start.y-jointY)>.85*right.length)continue;
   const sampleGap=Math.sqrt(12)*(left.length/(cut-1)+right.length/(n-cut-1));
   let seamGap=0;
   for(let i=Math.max(1,cut-5);i<=Math.min(n-1,cut+5);i++)
    seamGap=Math.max(seamGap,Math.hypot(sorted[i].x-sorted[i-1].x,sorted[i].y-sorted[i-1].y));
   if(seamGap<=3*sampleGap)return true;
  }
 }
 return false;
}
export function patchIsTooStraight(pieces,spreadFor,threshold){
 let straightLayers=0;
 for(const piece of pieces){
  const spread=spreadFor(piece);
  if(spread!==null&&spread<threshold&&++straightLayers>pieces.length/2)return true;
 }
 return false;
}
export async function comparisonPatches(model,progress=()=>{},cancelled=()=>false,options={}){
 if(!model?.state)throw Error('Chargez les deux fragments dans l’atelier.');const {state:s,visible,neighborhood,stride,width}=model;if(s.axis!==2)throw Error('Choisissez les coupes Z dans l’atelier.');
 const required=new Set(options.requiredAnchors??[]),candidates=[],coverage=comparisonBand(model),needed=new Set(Array.from({length:coverage.count},(_,i)=>coverage.first+i)),buckets=new Map([...needed].map(l=>[l,[]]));for(let i=0;i<s.bands.ids.length;i++)buckets.get(s.bands.ids[i])?.push(i);
 const base=new Map(),byLayer=new Map();let done=0;
 for(const [layer,ids]of buckets){const limits=circleLimits(s.raw,ids,2,model.autoCircle,model.autoCircleLength??(model.autoCircle?fragmentCircleScale(s):0)),contour=sliceContour(s.raw,ids,2);if(!contour)continue;
  for(const step of visible){if(cancelled())throw Error('Calcul annulé');const info={layer:layer+1,layerIndex:[...needed].indexOf(layer)+1,layers:needed.size};
   const native=await nativeSliceGeometry(s.raw,ids,2,step,neighborhood,stride,ids.filter(i=>required.has(i)),{limits,cancelled,progress:n=>progress(done+n,{...info,phase:'circles',backend:'cpp'})}),sampled=native?.sampled??sampleIndices(s.raw,ids,2,step);if(sampled.length<(limits?3:neighborhood))continue;
   const sampledSet=new Set(sampled),baselineAnchors=new Set(sampled.filter((_,i)=>i%stride===0)),anchors=[...new Set([...baselineAnchors,...ids.filter(i=>required.has(i))])];let local=[];
   if(native){local=native.rows.filter(r=>r.fit).map(r=>({...r,forced:!baselineAnchors.has(r.anchor),...(options.includeGeometry?{referenceNormal:r.reference.vector}:{})}));done+=native.rows.length;}
   else{const nearest=neighborhoodSearch(s.raw,sampled,2,limits);for(const anchor of anchors){const neighbors=nearest(anchor,neighborhood);try{const fit=fitPratt(neighbors.map(i=>[s.raw[i*3],s.raw[i*3+1]]));fit.convexity=contour.contains(fit.x,fit.y)?1:-1;fit.curvature=fit.convexity/fit.radius;const normals=segmentNormals(s.raw,neighbors,2,fit,contour),reference=referenceNormal(s.raw,neighbors,normals);for(const n of normals)n.deviation=normalDifference(reference.vector,n.vector);local.push({anchor,neighbors,fit,normals,forced:!baselineAnchors.has(anchor),...(options.includeGeometry?{referenceNormal:reference.vector}:{})});}catch{}if(++done%128===0){progress(done,{...info,phase:'circles'});await yieldUI();if(cancelled())throw Error('Calcul annulé');}}}
   for(const row of local)candidates.push({...row,layer,step});const inverted=new Map();for(const row of local)for(const i of row.forced?[]:row.neighbors){if(!inverted.has(i))inverted.set(i,[]);inverted.get(i).push(row);}
   const patchAnchors=[...new Set([...sampled,...ids.filter(i=>required.has(i))])],relatedFor=anchor=>inverted.get(anchor)??(required.has(anchor)?local.filter(r=>r.anchor===anchor):null),validAnchors=patchAnchors.filter(anchor=>relatedFor(anchor)?.length),groups=validAnchors.map(anchor=>relatedFor(anchor).flatMap(r=>r.neighbors));
   const nativeFits=await nativePatchFits(s.raw,ids,2,groups,{cancelled,progress:n=>progress(done+n,{...info,phase:'patches',backend:'cpp'})}),layerBase=[];
   for(let a=0;a<validAnchors.length;a++){const anchor=validAnchors[a],related=relatedFor(anchor);try{const patch=nativeFits?nativeFits[a]:patchFit(s.raw,groups[a],2,contour);if(patch.error)throw Error(patch.error);const curvatures=related.map(r=>r.fit.curvature),angles=related.flatMap(r=>r.normals.filter(n=>n.deviation).map(n=>n.deviation.angle*Math.PI/180));if(!angles.length)continue;const normal=referenceNormal(s.raw,patch.indices,related.flatMap(r=>r.normals)).vector;if(!normal)continue;const angle=model.rotationZ??0,nx=normal[0]*Math.cos(angle)-normal[1]*Math.sin(angle),ny=normal[0]*Math.sin(angle)+normal[1]*Math.cos(angle),record={anchor,layer,step,...patch,curvatures,angles,normal:[nx,ny],...(options.includeGeometry?{sourceNormal:normal,circles:related}:{})};base.set(`${layer}|${step}|${anchor}`,record);if(sampledSet.has(anchor))layerBase.push(record);}catch{}if(++done%128===0){progress(done,{...info,phase:'patches'});await yieldUI();if(cancelled())throw Error('Calcul annulé');}}
   byLayer.set(`${layer}|${step}`,layerBase);
  }
 }
 const pool=[],groupKeys=[],assemblyGroups=[];for(const [key,list]of byLayer){const [layer,step]=key.split('|').map(Number);groupKeys.push(key);assemblyGroups.push({layer,step,points:list.map(p=>{const i=pool.length;pool.push(p);return [s.raw[p.anchor*3],s.raw[p.anchor*3+1],i];})});}
 const assembly=hasNativeCompute()?await nativeOrFallback({op:'assembly',queries:candidates.map(r=>({x:s.raw[r.anchor*3],y:s.raw[r.anchor*3+1],step:r.step})),groups:assemblyGroups},{cancelled,progress:(completed,total)=>progress(done,{phase:'assembly',completed,total,patches:0,backend:'cpp'})}):null;
 const patches=[];patches.skippedIncomplete=0;
 const minPatchBend=options.minPatchBend??0,straightCorners=options.straightCorners??true,layerSpreads=minPatchBend>0?new WeakMap():null;
 if(layerSpreads)patches.skippedStraight=0;
 const spreadFor=piece=>{
  if(!layerSpreads.has(piece)){
   const spread=layerTransverseSpread(s.raw,piece.indices);
   const corner=straightCorners&&spread!==null&&spread>=minPatchBend&&layerHasStraightCorner(s.raw,piece.indices,minPatchBend);
   layerSpreads.set(piece,corner?0:spread);
  }
  return layerSpreads.get(piece);
 };
 let assembled=0;progress(done,{phase:'assembly',completed:0,total:candidates.length,patches:0});
 for(const row of candidates){const candidateIndex=assembled;if(assembled++%64===0){progress(done,{phase:'assembly',completed:assembled-1,total:candidates.length,patches:patches.length});await yieldUI();if(cancelled())throw Error('Calcul annulé');}const own=base.get(`${row.layer}|${row.step}|${row.anchor}`);if(!own)continue;const pieces=[];for(let layer=coverage.first;layer<coverage.first+coverage.count;layer++){if(layer===row.layer){pieces.push(own);continue;}const key=`${layer}|${row.step}`,available=byLayer.get(key)??[];if(!available.length)continue;if(assembly){const groupIndex=groupKeys.indexOf(key),selected=assembly[candidateIndex][groupIndex];if(selected>=0)pieces.push(pool[selected]);}else{const distance=p=>(s.raw[p.anchor*3]-s.raw[row.anchor*3])**2+(s.raw[p.anchor*3+1]-s.raw[row.anchor*3+1])**2;pieces.push(available.reduce((best,p)=>distance(p)<distance(best)?p:best,available[0]));}}
  if(pieces.length!==coverage.count){patches.skippedIncomplete++;continue;}
  if(layerSpreads&&patchIsTooStraight(pieces,spreadFor,minPatchBend)){patches.skippedStraight++;continue;}
  const profiles=pieces.map(localFeatures),anchorFeatures=localFeatures(own),curvatures=pieces.flatMap(p=>p.curvatures),patchCurvatures=pieces.map(p=>p.fit.curvature),angles=pieces.flatMap(p=>p.angles);patches.push({id:patches.length,anchor:row.anchor,layer:row.layer,step:row.step,pieces,profiles,anchorFeatures,indices:[...new Set(pieces.flatMap(p=>p.indices))],features:[mean(curvatures),spread(curvatures),mean(patchCurvatures),spread(patchCurvatures),mean(angles),spread(angles),mean(pieces.map(p=>p.normal[0])),mean(pieces.map(p=>p.normal[1]))]});
 }
 progress(done,{phase:'complete',completed:candidates.length,total:candidates.length,patches:patches.length});return patches;
}
export function featureScales(a,b){const averages=new Float64Array(8),moments=new Float64Array(8);let n=0;for(const collection of [a,b])for(const patch of collection)for(const features of descriptorProfiles(patch)){n++;for(let d=0;d<8;d++){const delta=features[d]-averages[d];averages[d]+=delta/n;moments[d]+=delta*(features[d]-averages[d]);}}return Array.from({length:8},(_,d)=>{const std=n?Math.sqrt(moments[d]/n):0;return d>=6?1:std>1e-12?std:1;});}
export const complementarityMethods={
 mixed:{label:'Distances par caractéristique',description:'Distance indépendante pour les courbures locales, les courbures de patchs et les normales. Chaque couche contribue au score. DTW autorise des décalages entre couches. Les autres choix comparent les mêmes couches puis agrègent en RMS. Mahalanobis utilise une covariance régularisée par famille ; pour la courbure de patch (un scalaire par couche), elle est unidimensionnelle.'},
 rms:{label:'Quadratique · RMS',description:'Méthode actuelle : moyenne quadratique sur toutes les couches. Les grands distances pèsent davantage.'},
 absolute:{label:'Écart absolu moyen · L1',description:'Moyenne des distances absolus sur toutes les couches. Les grands distances pèsent moins que dans la RMS.'},
 robust:{label:'Robuste · Huber',description:'Pénalité quadratique pour les distances normalisés ≤ 1, puis linéaire. Réduit l’influence des valeurs extrêmes ; toutes les couches contribuent.'},
 worst:{label:'Couche la moins complémentaire',description:'Retient le distance de la couche la moins complémentaire, après avoir évalué toutes les couches. Favorise les patchs compatibles sur toute leur largeur.'}
};
export function complementarityError(a,b,scales,weights=[1,1,1],method='rms'){
 if(!complementarityMethods[method])throw Error('Méthode de complémentarité inconnue.');
 const ap=descriptorProfiles(a),bp=descriptorProfiles(b);if(ap.length!==bp.length)throw Error('Les deux patchs doivent avoir la même largeur en couches.');
 const sum=weights.reduce((a,b)=>a+b,0);if(!sum)throw Error('Choisissez au moins une caractéristique.');
 const layerGroups=ap.map((features,l)=>[0,1,2].map(g=>{
  const dims=familyDimensions[g],residuals=dims.map(d=>(features[d]-([0,2,6,7].includes(d)?-bp[l][d]:bp[l][d]))/scales[d]);
  if(method==='mixed'){const metric=scales.familyMethods?.[g]??'rms';if(profileMetrics.has(metric))return 0;return familyDistance(residuals,metric,scales.inverseCovariances?.[g]);}
  if(method==='absolute')return mean(residuals.map(Math.abs));
  return Math.sqrt(mean(residuals.map(v=>method==='robust'&&Math.abs(v)>1?2*Math.abs(v)-1:v*v)));
 }));
 const combine=values=>method==='absolute'?values.reduce((s,d,g)=>s+weights[g]*d,0)/sum:Math.sqrt(values.reduce((s,d,g)=>s+weights[g]*d*d,0)/sum);
 const groups=[0,1,2].map(g=>method==='mixed'&&profileMetrics.has(scales.familyMethods?.[g])?profileFamilyDistance(ap,bp,g,scales.familyMethods[g],scales,Boolean(a.anchorFeatures&&b.anchorFeatures)):method==='worst'?Math.max(...layerGroups.map(row=>row[g])):method==='absolute'?mean(layerGroups.map(row=>row[g])):Math.sqrt(mean(layerGroups.map(row=>row[g]**2))));
 return {incompatibility:method==='worst'?Math.max(...layerGroups.map(combine)):combine(groups),groups};
}
export function complementarityScore(distance){return 100/(1+distance);}
export async function bestCorrespondences(a,b,k,weights,progress=()=>{},cancelled=()=>false,method='rms',familyMethods=['rms','mahalanobis','robust']){if(!complementarityMethods[method])throw Error('Méthode de complémentarité inconnue.');const scales=featureScales(a,b);if(method==='mixed')prepareFamilyMetrics(a,b,scales,familyMethods,descriptorProfiles);const sum=weights.reduce((s,v)=>s+v,0);if(!sum)throw Error('Choisissez au moins une caractéristique.');const layers=a[0]?descriptorProfiles(a[0]).length:1;if(b.some(p=>descriptorProfiles(p).length!==layers)||a.some(p=>descriptorProfiles(p).length!==layers))throw Error('Utilisez la même largeur de patch pour les deux fragments.');if(globalThis.window?.webkit?.messageHandlers?.distanceCPU){try{const {nativeBestCorrespondences}=await import('./native-distances.js');const result=await nativeBestCorrespondences(a,b,k,scales,weights,method,progress,cancelled);if(result)return result;}catch(error){if(cancelled())throw error;progress(0,a.length,{text:'Moteur JavaScript · repli après '+error.message});}}
if(method!=='rms'){
 const pairs=[];let operations=0;
 for(let i=0;i<a.length;i++){
  const best=[];
  for(let j=0;j<b.length;j++){
   const result=complementarityError(a[i],b[j],scales,weights,method),item={a:a[i],b:b[j],...result,score:complementarityScore(result.incompatibility),targetIndex:j};
   const pos=best.findIndex(p=>p.incompatibility>item.incompatibility||(p.incompatibility===item.incompatibility&&p.targetIndex>j));best.splice(pos<0?best.length:pos,0,item);if(best.length>k)best.pop();
   if(++operations%2048===0){progress(i,a.length);await yieldUI();if(cancelled())throw Error('Calcul annulé');}
  }
  pairs.push(...best.map((p,rank)=>({...p,rank:rank+1})));progress(i+1,a.length);if(cancelled())throw Error('Calcul annulé');
 }
 return {pairs:pairs.sort((a,b)=>a.a.id-b.a.id||a.rank-b.rank),scales,method};
}
const family=d=>d===0||d===1?0:d===2?1:2,dimensions=Array.from({length:layers*8},(_,d)=>d).filter(d=>d%8!==3&&weights[family(d%8)]>0),vector=(p,complement=false)=>{const rows=descriptorProfiles(p);return dimensions.map(d=>{const feature=d%8,g=family(feature),sign=complement&&[0,2,6,7].includes(feature)?-1:1;return sign*rows[Math.floor(d/8)][feature]/scales[feature]*Math.sqrt(weights[g]/(([2,1,4][g])*sum*layers));});},entries=b.map((patch,index)=>({patch,index,vector:vector(patch,true)}));
 function tree(items,depth=0){if(!items.length)return null;const axis=depth%dimensions.length;items.sort((a,b)=>a.vector[axis]-b.vector[axis]||a.index-b.index);const mid=Math.floor(items.length/2);return {entry:items[mid],axis,left:tree(items.slice(0,mid),depth+1),right:tree(items.slice(mid+1),depth+1)};}const root=tree(entries),pairs=[];
 for(let i=0;i<a.length;i++){const query=vector(a[i]),best=[];function visit(node){if(!node)return;const distance=node.entry.vector.reduce((s,v,d)=>s+(v-query[d])**2,0),item={entry:node.entry,distance},pos=best.findIndex(p=>p.distance>distance||(p.distance===distance&&p.entry.index>item.entry.index));best.splice(pos<0?best.length:pos,0,item);if(best.length>k)best.pop();const delta=query[node.axis]-node.entry.vector[node.axis],near=delta<0?node.left:node.right,far=delta<0?node.right:node.left;visit(near);if(best.length<k||delta*delta<=best.at(-1).distance)visit(far);}visit(root);pairs.push(...best.map((p,rank)=>{const result=complementarityError(a[i],p.entry.patch,scales,weights);return {a:a[i],b:p.entry.patch,...result,score:complementarityScore(result.incompatibility),rank:rank+1};}));if(i%32===0){progress(i,a.length);await yieldUI();if(cancelled())throw Error('Calcul annulé');}}
 return {pairs:pairs.sort((a,b)=>a.a.id-b.a.id||a.rank-b.rank),scales,method};}

export const FEATURE_PAGE_SIZE=100000;
export async function allFeatureDistances(a,b,scales,weights,method,progress=()=>{},cancelled=()=>false,range={}){const total=a.length*b.length,start=range.start??0,end=Math.min(total,range.end??total);const limit=range.limit??FEATURE_PAGE_SIZE;if(!Number.isInteger(limit)||limit<1||limit>1000000)throw Error('La taille du paquet doit être comprise entre 1 et 1 000 000.');if(end-start>limit)throw Error('L’espace 3D doit être calculé par pages de taille bornée.');if(start<0||!Number.isInteger(start)||!Number.isInteger(end)||end<start)throw Error('Plage de distances invalide.');if(globalThis.window?.webkit?.messageHandlers?.distanceCPU&&end>start){try{const {nativeFeatureDistances}=await import('./native-distances.js');const result=await nativeFeatureDistances(a,b,scales,weights,method,progress,cancelled,start,end);if(result)return result;}catch(error){if(cancelled())throw error;progress(0,end-start,{text:'Moteur JavaScript · repli après '+error.message});}}const values=new Float32Array(Math.max(0,end-start)*4);for(let index=start;index<end;index++){const i=Math.floor(index/b.length),j=index%b.length,result=complementarityError(a[i],b[j],scales,weights,method);values.set([...result.groups,result.incompatibility],(index-start)*4);if((index-start+1)%2048===0){progress(index-start+1,end-start);await new Promise(r=>setTimeout(r,0));if(cancelled())throw Error('Calcul annulé');}}return values;}
