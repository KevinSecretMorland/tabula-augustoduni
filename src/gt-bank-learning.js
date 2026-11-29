import {fragmentIdentity} from './gt-learning-data.js';
import {featureScales,descriptorProfiles,complementarityError,complementarityMethods} from './correspondence-analysis.js';
import {prepareFamilyMetrics,metricNames,familyDimensions} from './mixed-distances.js';
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
export function independentGTs(all,currentNames=[],exclude=true){if(!exclude)return {included:all,excluded:0};const blocked=new Set(currentNames.map(fragmentIdentity));let changed=true;while(changed){changed=false;for(const gt of all){const ids=gt.fragments.map(f=>fragmentIdentity(f.name));if(ids.some(id=>blocked.has(id)))for(const id of ids)if(!blocked.has(id)){blocked.add(id);changed=true;}}}const included=all.filter(gt=>!gt.fragments.some(f=>blocked.has(fragmentIdentity(f.name))));return {included,excluded:all.length-included.length};}
export function bankStatistics(all){let examples=0,positive=0,negative=0,unknown=0,missing=0,withoutFeatures=0;for(const gt of all){missing+=gt.learning?.missingDescriptorRows??0;if(!Array.isArray(gt.learning?.examples)||!Array.isArray(gt.learning?.descriptors)||gt.learning.descriptors.length!==2){withoutFeatures++;continue;}for(const e of gt.learning.examples){const at=(e.gtRow-1)*12;if(!Number.isInteger(e.gtRow)||at<0||at>=gt.rows.length)throw Error('Lien entre exemple et ligne GT invalide.');const label=gt.rows[at+5];if(label===1)positive++;else if(label===0)negative++;else unknown++;examples++;}}return {pairs:all.length,examples,positive,negative,unknown,missing,withoutFeatures};}
async function nearestIndex(points,cancelled,progress){const n=points.length/3,ids=Int32Array.from({length:n},(_,i)=>i),left=new Int32Array(n).fill(-1),right=new Int32Array(n).fill(-1),axes=new Uint8Array(n),stack=[[0,n-1,0,-1,0]];let root=-1,done=0;
 function select(lo,hi,k,axis){while(lo<hi){const pivot=ids[(lo+hi)>>1],value=points[pivot*3+axis];let i=lo,j=hi;const less=id=>points[id*3+axis]<value||(points[id*3+axis]===value&&id<pivot),greater=id=>points[id*3+axis]>value||(points[id*3+axis]===value&&id>pivot);while(i<=j){while(i<=hi&&less(ids[i]))i++;while(j>=lo&&greater(ids[j]))j--;if(i<=j){const swap=ids[i];ids[i++]=ids[j];ids[j--]=swap;}}if(k<=j)hi=j;else if(k>=i)lo=i;else return;}}
 while(stack.length){const [lo,hi,depth,parent,side]=stack.pop();if(lo>hi)continue;const mid=(lo+hi)>>1,axis=depth%3;select(lo,hi,mid,axis);const id=ids[mid];axes[id]=axis;if(parent<0)root=id;else if(side)right[parent]=id;else left[parent]=id;if(mid<hi)stack.push([mid+1,hi,depth+1,id,1]);if(lo<mid)stack.push([lo,mid-1,depth+1,id,0]);if(++done%1024===0){if(cancelled())throw Error('Apprentissage annulé');progress(`Index de la base GT ${done}/${n}`);await pause();}}
 let bestIds=new Uint32Array(50),bestDistances=new Float64Array(50),found=0;const result={ids:bestIds,distances:bestDistances,length:0};
 return (query,k)=>{
  if(k>bestIds.length){bestIds=new Uint32Array(k);bestDistances=new Float64Array(k);result.ids=bestIds;result.distances=bestDistances;}found=0;
  function visit(id){
   if(id<0)return;const axis=axes[id],at=id*3,d=(points[at]-query[0])**2+(points[at+1]-query[1])**2+(points[at+2]-query[2])**2;
   let pos=0;while(pos<found&&(bestDistances[pos]<d||(bestDistances[pos]===d&&bestIds[pos]<id)))pos++;
   if(pos<k){for(let j=Math.min(found,k-1);j>pos;j--){bestIds[j]=bestIds[j-1];bestDistances[j]=bestDistances[j-1];}bestIds[pos]=id;bestDistances[pos]=d;if(found<k)found++;}
   const delta=query[axis]-points[at+axis];visit(delta<0?left[id]:right[id]);if(found<k||delta*delta<bestDistances[found-1])visit(delta<0?right[id]:left[id]);
  }
  visit(root);result.length=found;return result;
 };

}
export async function trainGTBank(all,{neighbors=15,method='rms',familyMethods=['rms','mahalanobis','robust'],weights=[1,1,1],cancelled=()=>false,progress=()=>{}}={}){
 const stats=bankStatistics(all);if(stats.withoutFeatures)throw Error(`${stats.withoutFeatures} GT sans caractéristiques : réexportez une collection enrichie avant l’apprentissage.`);if(!stats.positive||!stats.negative)throw Error('La base GT doit contenir des exemples exploitables de classe 1 et de classe 0.');
 const prepared=[],sideSets=[new Set(),new Set()];for(const gt of all){const maps=gt.learning.descriptors.map(list=>new Map(list.map(d=>[d.id,d])));for(const e of gt.learning.examples){const at=(e.gtRow-1)*12,label=gt.rows[at+5];if(label!==0&&label!==1)continue;const a=maps[0].get(e.patchF1),b=maps[1].get(e.patchF2);if(!a||!b||a.anchor!==gt.rows[at+1]||b.anchor!==gt.rows[at])throw Error('Descripteurs GT incompatibles avec leurs indices de points.');for(const p of [a,b])if(descriptorProfiles(p).some(row=>(!Array.isArray(row)&&!ArrayBuffer.isView(row))||row.length!==8||row.some(v=>!Number.isFinite(v))))throw Error('Caractéristiques GT invalides.');sideSets[0].add(a);sideSets[1].add(b);}prepared.push({gt,maps});}
 const sides=sideSets.map(s=>[...s]),scales=featureScales(...sides);if(method==='mixed')prepareFamilyMetrics(...sides,scales,familyMethods,descriptorProfiles);
 const n=stats.positive+stats.negative,points=new Float64Array(n*3),labels=new Uint8Array(n),mean=[0,0,0],m2=[0,0,0];let at=0;
 for(const {gt,maps}of prepared)for(const e of gt.learning.examples){if(cancelled())throw Error('Apprentissage annulé');const label=gt.rows[(e.gtRow-1)*12+5];if(label!==0&&label!==1)continue;const vector=complementarityError(maps[0].get(e.patchF1),maps[1].get(e.patchF2),scales,weights,method).groups.map((v,d)=>weights[d]>0?v:0);if(vector.some(v=>!Number.isFinite(v)))throw Error('Distances GT non finies.');labels[at]=label;points.set(vector,at*3);for(let d=0;d<3;d++){const delta=vector[d]-mean[d];mean[d]+=delta/(at+1);m2[d]+=delta*(vector[d]-mean[d]);}if(++at%1024===0){progress(`Exemples de toutes les GT ${at}/${n}`);await pause();}}
 const std=m2.map(v=>Math.sqrt(v/n)||1);for(let i=0;i<n;i++)for(let d=0;d<3;d++)points[i*3+d]=(points[i*3+d]-mean[d])/std[d];const nearest=await nearestIndex(points,cancelled,progress),k=Math.min(n,Math.max(1,neighbors));
 return bankModel({points,labels,mean,std,k,stats,scales,weights,method,nearest});
}
function bankModel({points,labels,mean,std,k,stats,scales,weights,method,nearest}){
 const n=labels.length,allFamilies=weights.every(v=>v>0);
 const query=[0,0,0];function score(vector){for(let d=0;d<3;d++)query[d]=(vector[d]-mean[d])/std[d];const near=nearest(query,k),width=Math.max(near.length?near.distances[near.length-1]:1,1e-12);let p=0,q=0;for(let j=0;j<near.length;j++){const i=near.ids[j],d=near.distances[j],w=Math.exp(-d/width);if(labels[i])p+=w/stats.positive;else q+=w/stats.negative;}return p+q?p/(p+q):NaN;}
 function scoreGroupsGPU(groups){
  let uncertainty=0;for(let d=0;d<3;d++){const active=weights[d]>0,value=active?groups[d]:0;query[d]=(value-mean[d])/std[d];if(active)uncertainty+=(5e-6*(1+Math.abs(value))/std[d])**2;}
  const near=nearest(query,Math.min(n,k+1)),epsilon=Math.sqrt(uncertainty),width=Math.max(near.distances[Math.min(k,near.length)-1],1e-12);
  if(near.length>k){const margin=near.distances[k]-near.distances[k-1],bound=2*Math.sqrt(near.distances[k])*epsilon+epsilon*epsilon;if(margin<=2*bound)return NaN;}
  if(width<1e-12)return NaN;
  let p=0,q=0;for(let j=0;j<Math.min(k,near.length);j++){const i=near.ids[j],w=Math.exp(-near.distances[j]/width);if(labels[i])p+=w/stats.positive;else q+=w/stats.negative;}return p+q?p/(p+q):NaN;
 }
 return {get nativeSpec(){return {points,values:Float64Array.from(labels),mean:mean.slice(),std:std.slice(),weights:weights.slice(),k,bank:true};},count:n,kind:'all-gt-knn',stats,scales,score,scoreGroupsGPU,metricContext:{scales,method,weights},scoreGroups:groups=>score(allFamilies?groups:groups.map((v,d)=>weights[d]>0?v:0)),serialize:({copy=true}={})=>({format:'tabula-gt-knn-model',version:1,points:copy?Array.from(points):points,labels:copy?Array.from(labels):labels,mean:mean.slice(),std:std.slice(),k,stats:{...stats},weights:weights.slice(),method,scales:{values:Array.from(scales),familyMethods:scales.familyMethods??null,inverseCovariances:scales.inverseCovariances??null}}),scorePair(pair){return score(complementarityError(pair.a,pair.b,scales,weights,method).groups.map((v,d)=>weights[d]>0?v:0));}};
}

export async function restoreGTBank(data,{cancelled=()=>false,progress=()=>{}}={}){
 if(cancelled())throw Error('Chargement annulé.');
 const vector=(a,n,positive=false)=> (Array.isArray(a)||Object.prototype.toString.call(a)==='[object Float64Array]')&&a.length===n&&a.every(v=>Number.isFinite(v)&&(!positive||v>0));
 if(data?.format!=='tabula-gt-knn-model'||data.version!==1||!(Array.isArray(data.labels)||Object.prototype.toString.call(data.labels)==='[object Uint8Array]')||data.labels.length<2||data.labels.some(y=>y!==0&&y!==1)||!vector(data.points,data.labels.length*3)||!vector(data.mean,3)||!vector(data.std,3,true)||!vector(data.weights,3)||data.weights.some(v=>v<0)||!data.weights.some(v=>v>0)||!vector(data.scales?.values,8,true)||!complementarityMethods[data.method]||!Number.isInteger(data.k)||data.k<1||data.k>data.labels.length)throw Error('Modèle de la base GT invalide.');
 const positive=data.labels.reduce((s,v)=>s+v,0),negative=data.labels.length-positive;
 if(!positive||!negative||data.stats?.positive!==positive||data.stats?.negative!==negative)throw Error('Effectifs de classes du modèle GT invalides.');
 if(data.method==='mixed'){const methods=data.scales.familyMethods,matrices=data.scales.inverseCovariances;if(!Array.isArray(methods)||methods.length!==3||methods.some(m=>!metricNames[m])||!Array.isArray(matrices)||matrices.length!==3)throw Error('Distances du modèle GT invalides.');for(let g=0;g<3;g++)if(methods[g]==='mahalanobis'){const n=familyDimensions[g].length,m=matrices[g];if(!Array.isArray(m)||m.length!==n||m.some(row=>!vector(row,n)))throw Error('Covariance du modèle GT invalide.');}}
 const points=Object.prototype.toString.call(data.points)==='[object Float64Array]'?data.points:Float64Array.from(data.points),labels=Object.prototype.toString.call(data.labels)==='[object Uint8Array]'?data.labels:Uint8Array.from(data.labels),scales=Object.assign(data.scales.values.slice(),{familyMethods:data.scales.familyMethods,inverseCovariances:data.scales.inverseCovariances}),nearest=await nearestIndex(points,cancelled,progress);
 return bankModel({points,labels,scales,nearest,mean:data.mean.slice(),std:data.std.slice(),k:data.k,stats:{...data.stats},weights:data.weights.slice(),method:data.method});
}
