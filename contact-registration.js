// Exact 3D nearest neighbours; all fitted transforms are rigid in XY only.
export function pointTree(points){
 const build=(ids,depth)=>{if(!ids.length)return null;const axis=depth%3;ids.sort((a,b)=>points[a][axis]-points[b][axis]||a-b);const mid=ids.length>>1;return {id:ids[mid],axis,left:build(ids.slice(0,mid),depth+1),right:build(ids.slice(mid+1),depth+1)};};
 const root=build(points.map((_,i)=>i),0);
 return p=>{let best=null,d2=Infinity;const visit=node=>{if(!node)return;const q=points[node.id],d=(p[0]-q[0])**2+(p[1]-q[1])**2+(p[2]-q[2])**2;if(d<d2){d2=d;best=q;}const delta=p[node.axis]-q[node.axis],first=delta<0?node.left:node.right,second=delta<0?node.right:node.left;visit(first);if(delta*delta<=d2)visit(second);};visit(root);return {point:best,d2};};
}
export function movePoint(p,pose){const c=Math.cos(pose.angle),s=Math.sin(pose.angle);return [c*p[0]-s*p[1]+pose.x,s*p[0]+c*p[1]+pose.y,p[2],c*p[3]-s*p[4],s*p[3]+c*p[4],...p.slice(5)];}
export function registerContactXY(A,B,tolerance,options={}){
 const nearest=options.nearest??pointTree(A),sample=B.length<=192?B:Array.from({length:192},(_,i)=>B[Math.floor(i*(B.length-1)/191)]),span=A.reduce((v,p)=>Math.max(v,p[0]),-Infinity)-A.reduce((v,p)=>Math.min(v,p[0]),Infinity),seeds=[{angle:0,x:0,y:0},{angle:.15,x:0,y:0},{angle:-.15,x:0,y:0},{angle:0,x:span*.1,y:0},{angle:0,x:-span*.1,y:0}];
 if(options.requireOpposition===false)seeds.push({angle:Math.PI,x:0,y:0},{angle:Math.PI+.15,x:0,y:0},{angle:Math.PI-.15,x:0,y:0});
 const candidates=[];
 for(const seed of seeds){let pose={...seed},iterations=0;
  for(;iterations<24;iterations++){
   const matches=[];for(const p of sample){const moved=movePoint(p,pose),hit=nearest(moved);if(hit.point&&(options.requireOpposition===false||moved[3]*hit.point[3]+moved[4]*hit.point[4]<0))matches.push({p:moved,q:hit.point,d2:hit.d2});}
   if(matches.length<3)break;matches.sort((a,b)=>a.d2-b.d2);matches.length=Math.max(3,Math.ceil(matches.length*.85));
   let px=0,py=0,qx=0,qy=0;for(const m of matches){px+=m.p[0];py+=m.p[1];qx+=m.q[0];qy+=m.q[1];}px/=matches.length;py/=matches.length;qx/=matches.length;qy/=matches.length;
   let dot=0,cross=0;for(const m of matches){const x=m.p[0]-px,y=m.p[1]-py,u=m.q[0]-qx,v=m.q[1]-qy;dot+=x*u+y*v;cross+=x*v-y*u;}
   const angle=Math.atan2(cross,dot),c=Math.cos(angle),s=Math.sin(angle),dx=qx-c*px+s*py,dy=qy-s*px-c*py;
   pose={angle:pose.angle+angle,x:c*pose.x-s*pose.y+dx,y:s*pose.x+c*pose.y+dy};
   if(Math.hypot(dx,dy)<tolerance*1e-4&&Math.abs(angle)<1e-6){iterations++;break;}
  }
  let loss=0;for(const p of sample){const m=movePoint(p,pose),hit=nearest(m);loss+=Math.min(hit.d2,100*tolerance*tolerance);}
  candidates.push({...pose,loss:loss/sample.length,iterations});
 }
 return candidates.sort((a,b)=>a.loss-b.loss).slice(0,options.allCandidates?candidates.length:2);
}
