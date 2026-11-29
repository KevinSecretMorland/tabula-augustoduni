import {layerTransverseSpread,patchIsTooStraight} from './correspondence-analysis.js?v=straight-zones';

export const dominantStraightCoverage=.85;

// A short turn at the end can mask a long straight edge in the whole-layer fit.
export function layerHasDominantStraightRun(raw,indices,threshold){
 if((indices.size??indices.length)<12)return false;
 const points=[],seen=new Set();
 let x0,y0,sx=0,sy=0,sxx=0,sxy=0,syy=0;
 for(const i of indices){
  if(x0===undefined){x0=raw[3*i];y0=raw[3*i+1];}
  const x=raw[3*i]-x0,y=raw[3*i+1]-y0,key=`${x}:${y}`;
  if(seen.has(key))continue;
  seen.add(key);points.push({x,y,t:0});
  sx+=x;sy+=y;sxx+=x*x;sxy+=x*y;syy+=y*y;
 }
 const n=points.length;
 if(n<12)return false;
 const angle=.5*Math.atan2(2*(sxy-sx*sy/n),sxx-syy-(sx*sx-sy*sy)/n);
 const ux=Math.cos(angle),uy=Math.sin(angle);
 for(const point of points)point.t=point.x*ux+point.y*uy;
 points.sort((a,b)=>a.t-b.t);
 const requiredSpan=dominantStraightCoverage*(points[n-1].t-points[0].t);
 if(!(requiredSpan>0))return false;
 const gaps=[];
 for(let i=1;i<n;i++)gaps.push(Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y));
 const orderedGaps=gaps.slice().sort((a,b)=>a-b),maxGap=4*orderedGaps[Math.floor(orderedGaps.length/2)];

 const moments=new Float64Array((n+1)*5),breaks=new Uint32Array(n);
 for(let i=0;i<n;i++){
  const {x,y}=points[i],j=5*i;
  moments[j+5]=moments[j]+x;moments[j+6]=moments[j+1]+y;moments[j+7]=moments[j+2]+x*x;
  moments[j+8]=moments[j+3]+x*y;moments[j+9]=moments[j+4]+y*y;
  if(i)breaks[i]=breaks[i-1]+Number(gaps[i-1]>maxGap);
 }
 const minimum=Math.ceil(n*dominantStraightCoverage),limit=(threshold/100)**2;
 for(let count=n-1;count>=minimum;count--){
  for(let start=0;start+count<=n;start++){
   const end=start+count;
   if(breaks[end-1]!==breaks[start]||points[end-1].t-points[start].t<requiredSpan)continue;
   const a=5*start,b=5*end,x=moments[b]-moments[a],y=moments[b+1]-moments[a+1];
   const xx=moments[b+2]-moments[a+2]-x*x/count;
   const xy=moments[b+3]-moments[a+3]-x*y/count;
   const yy=moments[b+4]-moments[a+4]-y*y/count;
   const major=(xx+yy+Math.hypot(xx-yy,2*xy))/2;
   if(major>0&&Math.max(0,(xx/major)*(yy/major)-(xy/major)**2)<limit)return true;
  }
 }
 return false;
}

export function createZoneStraightnessFilter(models,patchMaps,threshold,{dominantRuns=true}={}){
 if(!(threshold>0))return null;
 const checked=new WeakMap();
 function sideIsStraight(pairs,f){
  const {raw,bands}=models[f].state,key=f?'b':'a';
  const layers=new Map();
  for(const id of new Set(pairs.map(pair=>pair[key]))){
   for(const point of patchMaps[f].get(id).indices){
    const layer=bands.ids[point];
    if(!layers.has(layer))layers.set(layer,new Set());
    layers.get(layer).add(point);
   }
  }
  return patchIsTooStraight([...layers.values()],points=>{
   const spread=layerTransverseSpread(raw,points);
   if(dominantRuns&&spread!==null&&spread>=threshold&&layerHasDominantStraightRun(raw,points,threshold))return 0;
   return spread;
  },threshold);
 }
 return block=>{
  if(!checked.has(block))checked.set(block,sideIsStraight(block.pairs,0)||sideIsStraight(block.pairs,1));
  return !checked.get(block);
 };
}

export async function filterStraightZones(blocks,keep,{cancelled=()=>false,progress=()=>{}}={}){
 if(!keep||!blocks.length)return blocks;
 const filtered=[];
 let next=performance.now()+12;
 for(const [i,block] of blocks.entries()){
  if(cancelled())throw Error('Filtrage des zones annulé.');
  if(keep(block))filtered.push(block);
  if(performance.now()>=next){
   progress(`Filtrage des zones trop droites · ${i+1} / ${blocks.length}`);
   await new Promise(resolve=>setTimeout(resolve,0));
   next=performance.now()+12;
  }
 }
 if(cancelled())throw Error('Filtrage des zones annulé.');
 return filtered;
}
