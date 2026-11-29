import {registerContactXY,movePoint} from './contact-registration.js';
const median=a=>{const s=a.filter(v=>Number.isFinite(v)&&v>1e-10).sort((a,b)=>a-b);return s.length?s[s.length>>1]:0;};
export function contactProfiles(surface){
 const groups=new Map();for(const p of surface.points){const layer=p[5]??p[2];if(!groups.has(layer))groups.set(layer,[]);groups.get(layer).push(p);}
 return [...groups].map(([layer,points])=>{
  let ordered;
  if(surface.contourCenter){const [cx,cy]=surface.contourCenter;ordered=points.slice().sort((a,b)=>Math.atan2(a[1]-cy,a[0]-cx)-Math.atan2(b[1]-cy,b[0]-cx));let gap=-1,cut=0;for(let i=0;i<ordered.length;i++){const a=ordered[i],b=ordered[(i+1)%ordered.length];let d=Math.atan2(b[1]-cy,b[0]-cx)-Math.atan2(a[1]-cy,a[0]-cx);if(d<=0)d+=2*Math.PI;if(d>gap){gap=d;cut=i+1;}}ordered=ordered.slice(cut).concat(ordered.slice(0,cut));}
  else{const [nx,ny]=surface.normal;ordered=points.slice().sort((a,b)=>(ny*a[0]-nx*a[1])-(ny*b[0]-nx*b[1]));}
  const distances=ordered.slice(1).map((p,i)=>Math.hypot(p[0]-ordered[i][0],p[1]-ordered[i][1])),spacing=median(distances),runs=[];let run=[];
  for(let i=0;i<ordered.length;i++){if(i&&distances[i-1]>4*spacing&&run.length){runs.push(run);run=[];}if(!run.length||Math.hypot(ordered[i][0]-run.at(-1)[0],ordered[i][1]-run.at(-1)[1])>1e-10)run.push(ordered[i]);}if(run.length)runs.push(run);
  const z=points.reduce((s,p)=>s+p[2]/points.length,0);return {layer,z,runs,spacing};
 }).sort((a,b)=>a.z-b.z||a.layer-b.layer);
}
function sampleProfiles(profiles,step){return profiles.map(profile=>{const segments=[],samples=[];for(const run of profile.runs){if(run.length===1){samples.push([...run[0].slice(0,2),profile.z,...run[0].slice(3,5),profile.layer]);continue;}const spans=run.slice(1).map((p,i)=>Math.hypot(p[0]-run[i][0],p[1]-run[i][1])),length=spans.reduce((a,b)=>a+b,0),count=Math.max(1,Math.ceil(length/step));for(let i=1;i<run.length;i++)segments.push([run[i-1],run[i]]);let segment=0,offset=0;for(let n=0;n<count;n++){const distance=(n+.5)*length/count;while(segment<spans.length-1&&offset+spans[segment]<distance)offset+=spans[segment++];const t=(distance-offset)/spans[segment],a=run[segment],b=run[segment+1];samples.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),profile.z,a[3]+t*(b[3]-a[3]),a[4]+t*(b[4]-a[4]),profile.layer]);}}return {...profile,segments,samples};});}
function nearestOnProfile(p,profile){if(!profile)return {point:null,d2:Infinity};let point=null,d2=Infinity;const consider=q=>{const d=(p[0]-q[0])**2+(p[1]-q[1])**2+(p[2]-q[2])**2;if(d<d2){d2=d;point=q;}};for(const [a,b]of profile.segments){const dx=b[0]-a[0],dy=b[1]-a[1],length=dx*dx+dy*dy,t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/length)),nx=a[3]+t*(b[3]-a[3]),ny=a[4]+t*(b[4]-a[4]),norm=Math.hypot(nx,ny)||1;consider([a[0]+t*dx,a[1]+t*dy,profile.z,nx/norm,ny/norm]);}if(!profile.segments.length)for(const q of profile.samples)consider(q);return {point,d2};}
function prepareContactProfiles(surfaceA,surfaceB,tolerance){
 const raw=[contactProfiles(surfaceA),contactProfiles(surfaceB)],spacing=median(raw.flat().map(p=>p.spacing));
 const lengths=raw.map(list=>list.reduce((sum,p)=>sum+p.runs.reduce((s,r)=>s+r.slice(1).reduce((x,v,i)=>x+Math.hypot(v[0]-r[i][0],v[1]-r[i][1]),0),0),0));
 const step=Math.max(spacing||tolerance/2,(lengths[0]+lengths[1])/8192,1e-8);
 const profiles=raw.map(p=>sampleProfiles(p,step));
 // Match physical Z levels once. No Z shift or independent per-layer fitting.
 const zStep=median(raw.flatMap(list=>list.slice(1).map((p,i)=>p.z-list[i].z))),zGate=zStep?zStep*.6:Math.min(tolerance,1e-6),possible=[];
 profiles[0].forEach((a,i)=>profiles[1].forEach((b,j)=>{if(Math.abs(a.z-b.z)<=zGate+1e-10)possible.push({i,j,d:Math.abs(a.z-b.z)});}));possible.sort((a,b)=>a.d-b.d||a.i-b.i||a.j-b.j);const pairs=[],used=[new Set(),new Set()];for(const p of possible)if(!used[0].has(p.i)&&!used[1].has(p.j)){pairs.push(p);used[0].add(p.i);used[1].add(p.j);}
 const paired=[new Map(),new Map()];for(const p of pairs){paired[0].set(profiles[0][p.i].layer,profiles[1][p.j].layer);paired[1].set(profiles[1][p.j].layer,profiles[0][p.i].layer);}
 const frame=(surface,list,side)=>{const [nx,ny]=surface.normal;const point=p=>{const x=p[0]-surface.center[0],y=p[1]-surface.center[1];return [side*(ny*x-nx*y),side*(nx*x+ny*y),p[2],side*(ny*p[3]-nx*p[4]),side*(nx*p[3]+ny*p[4]),p[5]];};return list.map(p=>({...p,samples:p.samples.map(point),segments:p.segments.map(([a,b])=>[point(a),point(b)])}));};
 const A=frame(surfaceA,profiles[0],1),B=frame(surfaceB,profiles[1],-1),mapA=new Map(A.map(p=>[p.layer,p])),samplesA=A.flatMap(p=>p.samples),samplesB=B.flatMap(p=>p.samples);
 if(!samplesA.length||!samplesB.length)throw Error('Profils insuffisants pour comparer les contours.');
 const measure=pose=>{const moved=B.map(p=>({...p,samples:p.samples.map(q=>movePoint(q,pose)),segments:p.segments.map(([a,b])=>[movePoint(a,pose),movePoint(b,pose)])})),maps=[mapA,new Map(moved.map(p=>[p.layer,p]))];
  const direction=(list,f)=>{let similarity=0,coverage=0,penetration=0,normalSum=0,normalCount=0,squared=0,distCount=0;for(const profile of list){const other=maps[1-f].get(paired[f].get(profile.layer)),count=profile.samples.length||1;let close=0,covered=0,inside=0;for(const p of profile.samples){const {point:q,d2}=nearestOnProfile(p,other);if(!q)continue;close+=Math.exp(-d2/(2*tolerance*tolerance));squared+=d2/count;distCount+=1/count;if(d2<=4*tolerance*tolerance){covered++;const dot=Math.max(-1,Math.min(1,(p[3]*q[3]+p[4]*q[4])/(Math.hypot(p[3],p[4])||1)));normalSum+=Math.acos(Math.max(-1,Math.min(1,-dot)))/count;normalCount+=1/count;if((p[0]-q[0])*q[3]+(p[1]-q[1])*q[4]<-tolerance)inside++;}}similarity+=close/count;coverage+=covered/count;penetration+=inside/count;}return {similarity:similarity/list.length,coverage:coverage/list.length,penetration:penetration/list.length,squared,distCount,normalSum,normalCount};};
  const ab=direction(A,0),ba=direction(moved,1),sum=ab.similarity+ba.similarity;return {score:sum?200*ab.similarity*ba.similarity/sum:0,contact:50*(ab.coverage+ba.coverage),penetration:50*(ab.penetration+ba.penetration),gap:100-50*(ab.coverage+ba.coverage),rms:ab.distCount+ba.distCount?Math.sqrt((ab.squared+ba.squared)/(ab.distCount+ba.distCount)):null,normalAngleDegrees:ab.normalCount+ba.normalCount?180/Math.PI*(ab.normalSum+ba.normalSum)/(ab.normalCount+ba.normalCount):null,pose};};
 const nearest=p=>nearestOnProfile(p,mapA.get(paired[1].get(p[5])));
 return {measure,nearest,samplesA,samplesB,step,lengths,matchedLayers:pairs.length,layers:profiles.map(p=>p.length)};
}

export function measureProfilePlacements(a,b,tolerance,placements){
 const {measure,lengths,matchedLayers}=prepareContactProfiles(a,b,tolerance);
 const [nx,ny]=a.normal,angleA=Math.atan2(ny,nx),angleB=Math.atan2(b.normal[1],b.normal[0]);
 return placements.map(({rotationZ,translation})=>{
  const c=Math.cos(rotationZ),s=Math.sin(rotationZ);
  const dx=c*b.center[0]-s*b.center[1]+translation[0]-a.center[0];
  const dy=s*b.center[0]+c*b.center[1]+translation[1]-a.center[1];
  const pose={angle:rotationZ-angleA-Math.PI+angleB,x:ny*dx-nx*dy,y:nx*dx+ny*dy};
  return {...measure(pose),length:Math.min(...lengths),matchedLayers};
 });
}

export function profileCompatibility(surfaceA,surfaceB,tolerance){
 const {measure,nearest,samplesA,samplesB,step,matchedLayers,layers}=prepareContactProfiles(surfaceA,surfaceB,tolerance);
 const initial=measure({angle:0,x:0,y:0,iterations:0});let best=initial;
 for(const pose of registerContactXY(samplesA,samplesB,tolerance,{nearest,requireOpposition:false,allCandidates:true})){const result=measure(pose);if(result.score>best.score+1e-9)best=result;}
 return {...best,initialScore:initial.score,gain:best.score-initial.score,samplingStep:step,samples:[samplesA.length,samplesB.length],matchedLayers,layers,method:'layer-profile-xy-v3'};
}
