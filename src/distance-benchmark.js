import {nativeElementaryDistances,nativeOrFallback,hasNativeCompute} from './native-compute.js';
import {featureScales,descriptorProfiles,complementarityError,complementarityMethods} from './correspondence-analysis.js';
import {prepareFamilyMetrics,metricNames} from './mixed-distances.js';
export function confusionGrid(rows){const hist=Array.from({length:101},()=>[0,0,0,0]);let p=0,n=0,sp=0,sn=0;for(const r of rows){const bin=Math.max(0,Math.min(100,Math.floor(100/(1+r.d)+1e-10)));hist[bin][r.y]+=r.w;hist[bin][r.y+2]++;if(r.y){p+=r.w;sp++;}else{n+=r.w;sn++;}}let tp=0,fp=0,stp=0,sfp=0;const grid=new Array(101);for(let t=100;t>=0;t--){fp+=hist[t][0];tp+=hist[t][1];sfp+=hist[t][2];stp+=hist[t][3];grid[t]={weighted:[Math.max(0,n-fp),fp,Math.max(0,p-tp),tp],sample:[sn-sfp,sfp,sp-stp,stp]};}return grid;}
const tick=()=>new Promise(resolve=>{if(typeof MessageChannel==='undefined'){setTimeout(resolve,0);return;}const channel=new MessageChannel();channel.port1.onmessage=()=>{channel.port1.close();channel.port2.close();resolve();};channel.port2.postMessage(0);});
export function rankingCurve(rows){const sorted=rows.slice().sort((a,b)=>a.d-b.d),positive=rows.reduce((s,r)=>s+(r.y?r.w:0),0),negative=rows.reduce((s,r)=>s+(r.y?0:r.w),0);if(!positive||!negative)return null;let tp=0,fp=0,auc=0,ap=0,oldF=0,oldR=0;const roc=[[0,0]],pr=[[0,1]];for(let i=0;i<sorted.length;){const d=sorted[i].d;do{const r=sorted[i++];if(r.y)tp+=r.w;else fp+=r.w;}while(i<sorted.length&&sorted[i].d===d);const recall=tp/positive,fpr=fp/negative,precision=tp/(tp+fp);auc+=(fpr-oldF)*(recall+oldR)/2;ap+=(recall-oldR)*precision;oldF=fpr;oldR=recall;roc.push([fpr,recall]);pr.push([recall,precision]);}const reduce=points=>{if(points.length<=201)return points;return Array.from({length:201},(_,i)=>{const x=i/200;let lo=0,hi=points.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(points[mid][0]<x)lo=mid+1;else hi=mid;}const right=points[lo],left=points[Math.max(0,lo-1)],t=right[0]>left[0]?(x-left[0])/(right[0]-left[0]):1;return [x,left[1]+t*(right[1]-left[1])];});};return {auc,ap,roc:reduce(roc),pr:reduce(pr),positive,negative};}
export async function benchmarkDistances(a,b,label,{limit=20000,weights=[1,1,1],progress=()=>{},cancelled=()=>false,prepared=null}={}){if(!a.length||!b.length)throw Error('Calculez d’abord les correspondances.');const buckets=[[],[]],counts=[0,0],capacity=Math.floor(limit/2);let seed=123456789;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};if(!prepared)for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++){const y=label({a:a[i],b:b[j]});if(y===0||y===1){const row={i,j,y},n=++counts[y];if(buckets[y].length<capacity)buckets[y].push(row);else{const k=Math.floor(random()*n);if(k<capacity)buckets[y][k]=row;}}if((i*b.length+j)%4096===0){if(cancelled())throw Error('Test annulé.');progress(`Échantillonnage ${i*b.length+j}/${a.length*b.length}`);await tick();}}if(prepared){counts[0]=prepared.counts[0];counts[1]=prepared.counts[1];}if(!counts[0]||!counts[1])throw Error('Il faut des paires Ground Truth de classe 0 et de classe 1.');const rows=prepared?.rows??buckets.flat();if(!prepared)for(const r of rows){r.w=counts[r.y]/buckets[r.y].length;r.fold=a[r.i].id%5;}const foldCount=prepared?.folds??5;const methods=Object.keys(metricNames),combinations=[];for(const x of methods)for(const y of methods)for(const z of methods)combinations.push({methods:[x,y,z],name:[x,y,z].map(m=>metricNames[m]).join(' / '),folds:[],confusions:Array.from({length:101},()=>({weighted:[0,0,0,0],sample:[0,0,0,0]}))});for(const method of ['rms','absolute','robust','worst'])combinations.push({method,name:`Méthode globale · ${complementarityMethods[method].label}`,folds:[],confusions:Array.from({length:101},()=>({weighted:[0,0,0,0],sample:[0,0,0,0]}))});
// Cache only elementary family distances, then evaluate one combination at a time.
// This avoids retaining sampleCount × combinationCount score objects.
for(let fold=0;fold<foldCount;fold++){
 const train=rows.filter(r=>r.fold!==fold),test=rows.filter(r=>r.fold===fold),trainA=[...new Set(train.map(r=>r.i))].map(i=>a[i]),trainB=[...new Set(train.map(r=>r.j))].map(j=>b[j]);
 if(!train.length||!test.length)continue;
 const scales=featureScales(trainA,trainB),cov=prepareFamilyMetrics(trainA,trainB,scales.slice(),['mahalanobis','mahalanobis','mahalanobis'],descriptorProfiles),stride=methods.length*3+4,elementary=new Float64Array(test.length*stride),totalWeight=weights.reduce((s,v)=>s+v,0);
 const nativeElementary=await nativeElementaryDistances(a,b,test,scales,cov.inverseCovariances,weights,descriptorProfiles,{cancelled,progress:(n,t)=>progress(`Pli ${fold+1}/${foldCount} · distances C++ ${n}/${t}`)});if(nativeElementary)elementary.set(nativeElementary);
 for(let n=0;!nativeElementary&&n<test.length;n++){
  const r=test[n],offset=n*stride;
  for(let m=0;m<methods.length;m++){
   const method=methods[m],groups=complementarityError(a[r.i],b[r.j],Object.assign(scales.slice(),{familyMethods:[method,method,method],inverseCovariances:cov.inverseCovariances}),weights,'mixed').groups;
   elementary.set(groups,offset+m*3);
  }
  for(const [i,method]of ['rms','absolute','robust','worst'].entries())elementary[offset+methods.length*3+i]=complementarityError(a[r.i],b[r.j],scales,weights,method).incompatibility;
  if(n%128===0){if(cancelled())throw Error('Test annulé.');progress(`Pli ${fold+1}/${foldCount} · ${n}/${test.length} paires · ${combinations.length} critères`);await tick();}
 }
 let nativeCurves=null;
 if(hasNativeCompute()){nativeCurves=[];for(let start=0;start<combinations.length;start+=256){const list=combinations.slice(start,start+256),result=await nativeOrFallback({op:'curves',rows:test.map(r=>({y:r.y,w:r.w})),elementary:Array.from(elementary),stride,weights,combinations:list.map(c=>c.methods?{indices:c.methods.map((m,g)=>methods.indexOf(m)*3+g)}:{global:methods.length*3+['rms','absolute','robust','worst'].indexOf(c.method)})},{cancelled,progress:(n,t)=>progress(`Pli ${fold+1}/${foldCount} · courbes C++ ${start+n}/${combinations.length}`)});if(!result){nativeCurves=null;break;}nativeCurves.push(...result);}}
 for(let k=0;k<combinations.length;k++){
  if(nativeCurves){if(cancelled())throw Error('Test annulé.');const c=combinations[k],r=nativeCurves[k];for(let t=0;t<=100;t++)for(const [m,mode]of ['weighted','sample'].entries())for(let cell=0;cell<4;cell++)c.confusions[t][mode][cell]+=r.grid[t*8+m*4+cell];if(r.fold){c.folds.push(r.fold);c.curveSums??={roc:new Float64Array(101),pr:new Float64Array(101)};for(const type of ['roc','pr'])for(let i=0;i<=100;i++)c.curveSums[type][i]+=r[type][i];}continue;}

  if(cancelled())throw Error('Test annulé.');
  const c=combinations[k],indices=c.methods?.map((m,g)=>methods.indexOf(m)*3+g),globalIndex=c.method?methods.length*3+['rms','absolute','robust','worst'].indexOf(c.method):0;
  const scores=test.map((r,n)=>{const offset=n*stride,d=c.method?elementary[offset+globalIndex]:Math.sqrt(indices.reduce((sum,i,g)=>sum+weights[g]*elementary[offset+i]**2,0)/totalWeight);return {d,y:r.y,w:r.w};});
  const grids=confusionGrid(scores);
  for(let t=0;t<=100;t++)for(const mode of ['weighted','sample'])for(let cell=0;cell<4;cell++)c.confusions[t][mode][cell]+=grids[t][mode][cell];
  const curve=rankingCurve(scores);if(curve){
   c.folds.push({auc:curve.auc,ap:curve.ap,positive:curve.positive,negative:curve.negative});
   c.curveSums??={roc:new Float64Array(101),pr:new Float64Array(101)};
   for(const type of ['roc','pr'])for(let i=0;i<=100;i++){
    const x=i/100,points=curve[type];let n=1;while(n<points.length&&points[n][0]<x)n++;
    let y=points.at(-1)[1];if(n<points.length){const left=points[n-1],right=points[n],t=right[0]>left[0]?(x-left[0])/(right[0]-left[0]):1;y=left[1]+t*(right[1]-left[1]);}
    c.curveSums[type][i]+=y;
   }
  }
  if(k%16===0){progress(`Pli ${fold+1}/${foldCount} · critère ${k+1}/${combinations.length}`);await tick();}
 }
}

for(const c of combinations){c.curve={};for(const type of ['roc','pr'])c.curve[type]=Array.from({length:101},(_,i)=>[i/100,(c.curveSums?.[type][i]??0)/Math.max(1,c.folds.length)]);delete c.curveSums;c.ap=c.folds.length?c.folds.reduce((s,f)=>s+f.ap,0)/c.folds.length:NaN;c.auc=c.folds.length?c.folds.reduce((s,f)=>s+f.auc,0)/c.folds.length:NaN;c.std=c.folds.length?Math.sqrt(c.folds.reduce((s,f)=>s+(f.ap-c.ap)**2,0)/c.folds.length):NaN;}const results=combinations.filter(c=>c.folds.length>=2).sort((a,b)=>b.ap-a.ap||b.auc-a.auc);if(!results.length)throw Error('Pas assez de classes 0/1 réparties entre les groupes de patchs pour comparer les plis.');return {results,counts,sampled:rows.length,folds:foldCount,source:prepared?'base-GT':'paire-actuelle',groups:prepared?.groups};}
