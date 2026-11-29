export const metricNames={rms:'Quadratique · RMS',absolute:'Écart absolu · L1',robust:'Huber · δ = 1',mahalanobis:'Mahalanobis régularisée',euclidean:'Euclidienne · L2',chebyshev:'Chebyshev · L∞',minkowski3:'Minkowski normalisée · p = 3',minkowski4:'Minkowski normalisée · p = 4',pseudoHuber:'Pseudo-Huber · δ = 1',cauchy:'Cauchy · échelle = 1',logcosh:'Log-cosh',welsch:'Welsch · échelle = 1',geman:'Geman–McClure · échelle = 1',angular:'Angulaire · radians',dtw:'DTW · profils de couches'};
export const familyDimensions=[[0,1],[2],[4,5,6,7]];
const opposite=d=>[0,2,6,7].includes(d);
function invert(matrix){const n=matrix.length,a=matrix.map((row,i)=>[...row,...Array.from({length:n},(_,j)=>+(i===j))]);for(let k=0;k<n;k++){let pivot=k;for(let i=k+1;i<n;i++)if(Math.abs(a[i][k])>Math.abs(a[pivot][k]))pivot=i;[a[k],a[pivot]]=[a[pivot],a[k]];const v=a[k][k];if(Math.abs(v)<1e-20)throw Error('Covariance singulière.');for(let j=0;j<2*n;j++)a[k][j]/=v;for(let i=0;i<n;i++)if(i!==k){const f=a[i][k];for(let j=0;j<2*n;j++)a[i][j]-=f*a[k][j];}}return a.map(row=>row.slice(n));}
export function prepareFamilyMetrics(a,b,scales,methods,profiles){if(methods.length!==3||methods.some(m=>!metricNames[m]))throw Error('Distance inconnue pour une caractéristique.');scales.familyMethods=methods.slice();scales.inverseCovariances=familyDimensions.map((dims,g)=>{if(methods[g]!=='mahalanobis')return null;const n=dims.length,mean=new Array(n).fill(0),moments=Array.from({length:n},()=>new Array(n).fill(0));let count=0;for(const [collection,sign]of [[a,1],[b,-1]])for(const patch of collection)for(const row of profiles(patch)){const x=dims.map(d=>row[d]*(sign===-1&&opposite(d)?-1:1)/scales[d]),delta=x.map((v,d)=>v-mean[d]);count++;for(let d=0;d<n;d++)mean[d]+=delta[d]/count;for(let r=0;r<n;r++)for(let c=0;c<n;c++)moments[r][c]+=delta[r]*(x[c]-mean[c]);}const cov=moments.map(row=>row.map(v=>v/Math.max(1,count-1))),ridge=Math.max(1e-6,cov.reduce((sum,row,i)=>sum+row[i],0)/n*.001);for(let d=0;d<n;d++)cov[d][d]+=ridge;return invert(cov);});return scales;}
// Residuals are already normalized and oriented for complementary surfaces.
// Robust choices are nonnegative discrepancy scores, not mathematical metrics.
export function familyDistance(residuals,method,inverse){
if(!metricNames[method])throw Error('Distance inconnue pour une caractéristique.');
if(!residuals.length)throw Error('Aucune caractéristique à comparer.');
if(['angular','dtw'].includes(method))throw Error('Cette distance nécessite les deux profils de caractéristiques.');
if(method==='logcosh')return Math.sqrt(residuals.reduce((sum,v)=>{const x=Math.abs(v);return sum+2*(x<1e-4?x*x/2: x+Math.log1p(Math.exp(-2*x))-Math.LN2);},0)/residuals.length);
if(method==='welsch')return Math.sqrt(residuals.reduce((sum,v)=>sum-Math.expm1(-v*v),0)/residuals.length);
if(method==='geman')return Math.sqrt(residuals.reduce((sum,v)=>{const x=Math.abs(v);return sum+(x>1?1/(1+(1/x)**2):x*x/(1+x*x));},0)/residuals.length);
if(method==='euclidean')return Math.hypot(...residuals);
if(method==='chebyshev')return residuals.reduce((m,v)=>Math.max(m,Math.abs(v)),0);
if(method==='minkowski3'||method==='minkowski4'){
 const p=method==='minkowski3'?3:4,max=residuals.reduce((m,v)=>Math.max(m,Math.abs(v)),0);
 return max===0?0:max*(residuals.reduce((sum,v)=>sum+(Math.abs(v)/max)**p,0)/residuals.length)**(1/p);
}
if(method==='pseudoHuber')return Math.sqrt(residuals.reduce((sum,v)=>{const x=Math.abs(v);return sum+2*x*(x/(Math.hypot(1,x)+1));},0)/residuals.length);
if(method==='cauchy')return Math.sqrt(residuals.reduce((sum,v)=>{const x=Math.abs(v);return sum+(x>1?2*Math.log(x)+Math.log1p((1/x)**2):Math.log1p(x*x));},0)/residuals.length);
if(method==='absolute')return residuals.reduce((s,v)=>s+Math.abs(v),0)/residuals.length;if(method==='mahalanobis'){if(!inverse)throw Error('Recalculez les correspondances pour estimer la covariance.');let squared=0;for(let r=0;r<residuals.length;r++)for(let c=0;c<residuals.length;c++)squared+=residuals[r]*inverse[r][c]*residuals[c];return Math.sqrt(Math.max(0,squared)/residuals.length);}return Math.sqrt(residuals.reduce((sum,v)=>{const x=Math.abs(v);return sum+(method==='robust'&&x>1?2*x-1:x*x);},0)/residuals.length);}

export const profileMetrics=new Set(['angular','dtw']);
function angularDistance(a,b){
 const na=Math.hypot(...a),nb=Math.hypot(...b);
 if(!na||!nb)return na===nb?0:Math.PI/2;
 const dot=a.reduce((s,v,i)=>s+(v/na)*(b[i]/nb),0);
 return Math.acos(Math.max(-1,Math.min(1,Math.abs(1-dot)<1e-14?1:dot)));
}
// Both sequences remain ordered in Z. A monotone path permits repeated layers.
// Two rolling rows keep working memory linear in the layer count.
function dtw(a,b,cost){
 let previous=new Float64Array(b.length+1).fill(Infinity),lengths=new Uint32Array(b.length+1);previous[0]=0;
 for(let i=0;i<a.length;i++){
  const current=new Float64Array(b.length+1).fill(Infinity),nextLengths=new Uint32Array(b.length+1);
  for(let j=1;j<=b.length;j++){
   let value=previous[j-1],length=lengths[j-1];
   if(previous[j]<value){value=previous[j];length=lengths[j];}
   if(current[j-1]<value){value=current[j-1];length=nextLengths[j-1];}
   current[j]=value+cost(a[i],b[j-1]);nextLengths[j]=length+1;
  }
  previous=current;lengths=nextLengths;
 }
 return Math.sqrt(previous[b.length]/lengths[b.length]);
}
export function profileFamilyDistance(ap,bp,g,method,scales,hasAnchor=false){
 const dims=method==='angular'&&g===2?[6,7]:familyDimensions[g];
 const vectors=(rows,complement)=>rows.map(row=>dims.map(d=>row[d]*(complement&&opposite(d)?-1:1)/(method==='angular'?1:scales[d])));
 const av=vectors(ap,false),bv=vectors(bp,true);
 const cost=(a,b)=>a.reduce((sum,v,i)=>sum+(v-b[i])**2,0)/a.length;
 if(method==='angular')return Math.sqrt(av.reduce((sum,a,i)=>sum+angularDistance(a,bv[i])**2,0)/av.length);
 const anchor=hasAnchor?cost(av[0],bv[0]):0,a=hasAnchor?av.slice(1):av,b=hasAnchor?bv.slice(1):bv;
 if(!a.length||!b.length)return Math.sqrt(anchor);
 let distance;
 if(method==='dtw')distance=dtw(a,b,cost);
 else throw Error('Distance de profils inconnue.');
 // Preserve the anchor's contribution: neighbouring anchors must stay distinct.
 return hasAnchor?Math.sqrt((anchor+a.length*distance**2)/(a.length+1)):distance;
}
