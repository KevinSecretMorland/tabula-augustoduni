// Half-open bands [lower, upper), with the maximum in the last band.
export function sliceIndex(value,min,max,count){return Math.max(0,Math.min(count-1,Math.floor((value-min)/(max-min||1)*count)));}
export function partition(points,axis,count,roundoffTolerance=0){
 let min=Infinity,max=-Infinity;for(let i=axis;i<points.length;i+=3){min=Math.min(min,points[i]);max=Math.max(max,points[i]);}
 const ids=new Uint32Array(points.length/3),counts=new Uint32Array(count);
 for(let i=0;i<ids.length;i++){ids[i]=sliceIndex(points[i*3+axis]+roundoffTolerance,min,max,count);counts[ids[i]]++;}
 return {ids,counts,min,max,step:(max-min)/count};
}
// Maximum equal-width bands whose thickness is at least the estimated point spacing.
export function partitionLogicalMax(points,axis,spacing){
 if(!Number.isFinite(spacing)||spacing<=0)throw Error('Le pas moyen doit être strictement positif.');
 let min=Infinity,max=-Infinity;for(let i=axis;i<points.length;i+=3){min=Math.min(min,points[i]);max=Math.max(max,points[i]);}
 const ratio=(max-min)/spacing;
 const count=Math.max(1,Math.min(points.length/3,Math.floor(ratio+Number.EPSILON*Math.max(1,ratio)*8)));
 return partition(points,axis,count);
}
// Estimate local scan steps from adjacent source samples close in the slice plane.
// A robust upper percentile avoids treating missing samples / scan jumps as ordinary steps.
export function scanSliceSpacing(points,axis,estimate){const dims=[0,1,2].filter(d=>d!==axis),gaps=[];for(let i=1;i<points.length/3;i++){const z=Math.abs(points[i*3+axis]-points[(i-1)*3+axis]);if(z<estimate*.5||z>estimate*1.5)continue;const transverse=Math.hypot(...dims.map(d=>points[i*3+d]-points[(i-1)*3+d]));if(transverse<=z*5)gaps.push(z);}if(gaps.length<20)return {spacing:estimate,samples:gaps.length,measured:false};gaps.sort((a,b)=>a-b);const upper=gaps[Math.floor((gaps.length-1)*.99)];return {spacing:Math.max(estimate,upper),samples:gaps.length,measured:true};}
// Infer the ordinary axial scan step from the dominant scale of consecutive source gaps.
export function automaticSliceSpacing(points,axis){const gaps=[];let min=Infinity,max=-Infinity;for(let i=0;i<points.length/3;i++){const value=points[i*3+axis];min=Math.min(min,value);max=Math.max(max,value);if(i){const gap=Math.abs(value-points[(i-1)*3+axis]);if(gap>0&&Number.isFinite(gap))gaps.push(gap);}}if(!gaps.length)return {spacing:Math.max(max-min,1),measured:false,samples:0};const bins=new Map();for(const gap of gaps){const bin=Math.floor(Math.log2(gap)*8);if(!bins.has(bin))bins.set(bin,[]);bins.get(bin).push(gap);}const dominant=[...bins.entries()].sort((a,b)=>b[1].length-a[1].length||a[0]-b[0])[0][0],cluster=gaps.filter(g=>Math.abs(Math.floor(Math.log2(g)*8)-dominant)<=1).sort((a,b)=>a-b),estimate=cluster[Math.floor(cluster.length/2)],local=scanSliceSpacing(points,axis,estimate);return {...local,spacing:Math.max(estimate,local.spacing),estimated:estimate};}
