import {descriptorProfiles,complementarityError} from './correspondence-analysis.js';
import {familyDistance} from './mixed-distances.js';
export const gpuMethodCodes={rms:0,absolute:1,robust:2,mahalanobis:3,euclidean:4,chebyshev:5,minkowski3:6,minkowski4:7,pseudoHuber:8,cauchy:9,logcosh:10,welsch:11,geman:12,angular:13};
export function prepareDistancePlan(sets,{scales,method='rms',weights=[1,1,1]}){
 const rows=sets.map(list=>list.map(descriptorProfiles)),layers=rows[0][0]?.length;
 if(!layers||rows.some(list=>list.some(p=>p.length!==layers)))throw Error('Profils de couches incompatibles.');
 const tables=rows.map(list=>{const values=new Float64Array(list.length*layers*8);list.forEach((p,i)=>p.forEach((r,l)=>values.set(r,(i*layers+l)*8)));return values;});
 const methods=method==='mixed'?(scales.familyMethods??['rms','rms','rms']):Array(3).fill(method==='absolute'?'absolute':method==='robust'?'robust':'rms'),dims=[[0,1],[2],[4,5,6,7]],residuals=dims.map(d=>new Float64Array(d.length));
 const fallback=methods.includes('dtw'),bCount=sets[1].length;
 function groups(index){
  const ai=Math.floor(index/bCount),bi=index%bCount;
  if(fallback)return complementarityError(sets[0][ai],sets[1][bi],scales,weights,method).groups;
  const result=[0,0,0],a=tables[0],b=tables[1];
  for(let l=0;l<layers;l++){
   const ao=(ai*layers+l)*8,bo=(bi*layers+l)*8;
   for(let g=0;g<3;g++){
    let value;const metric=methods[g];
    if(metric==='angular'){
     const d=g===2?6:g===0?0:2,av0=a[ao+d],bv0=b[bo+d]*((d===0||d===2||d>=6)?-1:1),av1=g===1?0:a[ao+d+1],bv1=g===1?0:b[bo+d+1]*((d+1===0||d+1===2||d+1>=6)?-1:1);
     const na=g===1?Math.abs(av0):Math.hypot(av0,av1),nb=g===1?Math.abs(bv0):Math.hypot(bv0,bv1);
     if(!na||!nb)value=na===nb?0:Math.PI/2;
     else{let dot=0;dot+=(av0/na)*(bv0/nb);if(g!==1)dot+=(av1/na)*(bv1/nb);value=Math.acos(Math.max(-1,Math.min(1,Math.abs(1-dot)<1e-14?1:dot)));}
    }else{
     const r=residuals[g];for(let i=0;i<dims[g].length;i++){const d=dims[g][i];r[i]=(a[ao+d]-b[bo+d]*((d===0||d===2||d>=6)?-1:1))/scales[d];}
     if(metric==='rms'||metric==='absolute'||metric==='geman'){let sum=0;for(let i=0;i<r.length;i++){const x=Math.abs(r[i]);sum+=metric==='rms'?x*x:metric==='absolute'?x:(x>1?1/(1+(1/x)**2):x*x/(1+x*x));}value=metric==='absolute'?sum/r.length:Math.sqrt(sum/r.length);}else value=familyDistance(r,metric,scales.inverseCovariances?.[g]);
    }
    if(method==='worst')result[g]=Math.max(result[g],value);else result[g]+=method==='absolute'?value:value*value;
   }
  }
  for(let g=0;g<3;g++)if(method!=='worst')result[g]=method==='absolute'?result[g]/layers:Math.sqrt(result[g]/layers);
  return result;
 }
 return {groups,tables,layers,aCount:sets[0].length,bCount,scales,methods,method,weights,gpuSupported:!fallback&&layers<=512&&tables.every(a=>a.byteLength<=512*1024*1024)};
}
export function encodeFloat32(values){const floats=Float32Array.from(values);if(floats.some((v,i)=>!Number.isFinite(v)||(values[i]!==0&&(Math.abs(v)<1e-30||Math.abs(v)>1e30))))throw Error('Valeurs hors précision GPU.');const bytes=new Uint8Array(floats.buffer);let text='';for(let i=0;i<bytes.length;i+=32768)text+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(text);}
export function decodeFloat32(text){const binary=atob(text),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);if(bytes.byteLength%4)throw Error('Lot GPU incomplet.');return new Float32Array(bytes.buffer);}
export function metalConfiguration(plan){if(Array.from(plan.scales).some(s=>s<1e-30||s>1e30))throw Error('Normalisation hors précision GPU.');if(!plan.gpuSupported)throw Error('Méthode conservée sur CPU.');const inverse=Array(48).fill(0);for(let g=0;g<3;g++){const m=plan.scales.inverseCovariances?.[g];if(m)for(let i=0;i<m.length;i++)for(let j=0;j<m.length;j++)inverse[g*16+i*4+j]=m[i][j];}
 return {op:'prepare',a:encodeFloat32(plan.tables[0]),b:encodeFloat32(plan.tables[1]),aCount:plan.aCount,bCount:plan.bCount,layers:plan.layers,scales:Array.from(plan.scales),methods:plan.methods.map(m=>gpuMethodCodes[m]),inverse,globalMethod:{mixed:0,rms:1,absolute:2,robust:3,worst:4}[plan.method]};
}
