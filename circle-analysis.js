import {circleCount} from './automatic-circles.js';
// Pratt's constrained algebraic circle fit, using centered, RMS-scaled moments.
// Constraint: B² + C² − 4AD = 1. Reference: Chernov & Lesort,
// Least squares fitting of circles and lines, https://arxiv.org/abs/cs/0301001.
export function parseLayers(text,count){
 text=text.trim();if(text==='0'||text==='')return null;
 const selected=new Set();for(const token of text.split(',')){const match=token.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);if(!match)throw Error('Utilisez 314-324, 314,324 ou 0 pour toutes les couches.');const a=Number(match[1]),b=Number(match[2]??a);if(a<1||b<a||b>count)throw Error(`Les couches doivent être comprises entre 1 et ${count}, dans l’ordre croissant pour une plage.`);for(let n=a;n<=b;n++)selected.add(n-1);}return selected;
}
export function parseResolutions(text){const values=text.split(';').map(s=>Number(s.trim().replace(',','.')));if(values.length>12||values.some(v=>!Number.isFinite(v)||v<0)||text.split(';').some(s=>!s.trim()))throw Error('Saisissez jusqu’à 12 pas positifs séparés par ; (0 = tous les points).');return [...new Set(values)].sort((a,b)=>a-b);}
// Keep the original point closest to each occupied cell's center in the slice plane.
export function sampleIndices(raw,indices,axis,step){if(!step)return indices;const dims=[0,1,2].filter(i=>i!==axis),cells=new Map();for(const i of indices){const x=raw[i*3+dims[0]],y=raw[i*3+dims[1]],a=Math.floor(x/step),b=Math.floor(y/step),key=`${a}:${b}`,d=(x/step-a-.5)**2+(y/step-b-.5)**2,old=cells.get(key);if(!old||d<old.d)cells.set(key,{i,d});}return [...cells.values()].map(v=>v.i).sort((a,b)=>a-b);}
export function fitPratt(points){
 const n=points.length;if(n<3)throw Error('Moins de 3 points');let mx=0,my=0;const anchor=points[0];for(const [x,y]of points){if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Coordonnées non finies');mx+=x-anchor[0];my+=y-anchor[1];}mx=anchor[0]+mx/n;my=anchor[1]+my/n;
 let scale=0;for(const [x,y]of points)scale+=(x-mx)**2+(y-my)**2;scale=Math.sqrt(scale/n);if(!(scale>0))throw Error('Points confondus');
 let xx=0,yy=0,xy=0,xz=0,yz=0,zz=0;for(const [a,b]of points){const x=(a-mx)/scale,y=(b-my)/scale,z=x*x+y*y;xx+=x*x/n;yy+=y*y/n;xy+=x*y/n;xz+=x*z/n;yz+=y*z/n;zz+=z*z/n;}
 const mz=xx+yy,cov=xx*yy-xy*xy;if(cov<=1e-12*mz*mz)throw Error('Points alignés ou quasi alignés');
 const a2=4*cov-3*mz*mz-zz,a1=zz*mz+4*cov*mz-xz*xz-yz*yz-mz**3,a0=xz*xz*yy+yz*yz*xx-zz*cov-2*xz*yz*xy+mz*mz*cov;
 let root=0,converged=false;for(let k=0;k<100;k++){const value=a0+root*(a1+root*(a2+4*root*root));if(Math.abs(value)<1e-14){converged=true;break;}const derivative=a1+root*(2*a2+16*root*root),next=root-value/derivative;if(!Number.isFinite(next)||next< -1e-12)break;if(Math.abs(next-root)<1e-14){root=Math.max(0,next);converged=true;break;}root=Math.max(0,next);}
 if(!converged)throw Error('Pratt : convergence impossible');const det=root*root-root*mz+cov;if(Math.abs(det)<1e-12)throw Error('Cercle indéterminé');const cx=(xz*(yy-root)-yz*xy)/(2*det),cy=(yz*(xx-root)-xz*xy)/(2*det),radius=scale*Math.sqrt(cx*cx+cy*cy+mz+2*root),x=mx+cx*scale,y=my+cy*scale;if(![x,y,radius].every(Number.isFinite)||radius<=0)throw Error('Cercle indéterminé');let error=0;for(const [a,b]of points)error+=(Math.hypot(a-x,b-y)-radius)**2;return {x,y,radius,curvature:1/radius,rmse:Math.sqrt(error/n),n};
}
// Balanced 2D kd-tree. Each neighborhood includes its anchor and N-1 nearest points.
export function neighborhoodSearch(raw,indices,axis,limits=null){
 const dims=[0,1,2].filter(d=>d!==axis),coord=(i,d)=>raw[i*3+dims[d]];
 function build(list,depth=0){if(!list.length)return null;const d=depth%2;list.sort((a,b)=>coord(a,d)-coord(b,d)||a-b);const mid=Math.floor(list.length/2);return {i:list[mid],d,left:build(list.slice(0,mid),depth+1),right:build(list.slice(mid+1),depth+1)};}
 const root=build([...indices]);return (anchor,count)=>{if(!Number.isInteger(count)||count<3)throw Error('Choisissez un nombre entier de points, au moins 3.');count=circleCount(count,indices.length,limits);if(count>indices.length)throw Error(`Seulement ${indices.length} points disponibles (N = ${count})`);const best=[],limit=count-1;
 function visit(node){if(!node)return;const delta=coord(anchor,node.d)-coord(node.i,node.d),near=delta<=0?node.left:node.right,far=delta<=0?node.right:node.left;visit(near);if(node.i!==anchor){const distance=(coord(anchor,0)-coord(node.i,0))**2+(coord(anchor,1)-coord(node.i,1))**2;best.push({i:node.i,distance});best.sort((a,b)=>a.distance-b.distance||a.i-b.i);if(best.length>limit)best.pop();}if(best.length<limit||delta*delta<=best.at(-1).distance)visit(far);}
 visit(root);return [anchor,...best.filter(v=>!limits||v.distance<=(limits.diameter/2)**2).map(v=>v.i)];};
}
// Open chain in angular order, cut at its largest angular gap; no closing segment.
export function segmentNormals(raw,indices,axis,fit,contour=null){
 const dims=[0,1,2].filter(d=>d!==axis),ordered=indices.map(i=>({i,a:Math.atan2(raw[i*3+dims[1]]-fit.y,raw[i*3+dims[0]]-fit.x)})).sort((a,b)=>a.a-b.a||a.i-b.i);let cut=0,big=-1;for(let i=0;i<ordered.length;i++){const gap=(i+1<ordered.length?ordered[i+1].a:ordered[0].a+2*Math.PI)-ordered[i].a;if(gap>big){big=gap;cut=(i+1)%ordered.length;}}const chain=[...ordered.slice(cut),...ordered.slice(0,cut)],normals=[];for(let j=1;j<chain.length;j++){const a=chain[j-1].i,b=chain[j].i,dx=raw[b*3+dims[0]]-raw[a*3+dims[0]],dy=raw[b*3+dims[1]]-raw[a*3+dims[1]],length=Math.hypot(dx,dy),origin=[0,0,0],vector=[0,0,0];for(let d=0;d<3;d++)origin[d]=(raw[a*3+d]+raw[b*3+d])/2;if(!length){normals.push({a,b,origin,vector:null});continue;}let nx=-dy/length,ny=dx/length;if(nx*(origin[dims[0]]-fit.x)+ny*(origin[dims[1]]-fit.y)<0){nx=-nx;ny=-ny;}if(contour){const outward=contour.outward(origin[dims[0]],origin[dims[1]]);if(nx*outward[0]+ny*outward[1]<0){nx=-nx;ny=-ny;}}vector[dims[0]]=nx;vector[dims[1]]=ny;normals.push({a,b,origin,vector});}return normals;
}

// A closed contour estimated from the full source slice, shared by every resolution.
export function sliceContour(raw,indices,axis){
 const dims=[0,1,2].filter(d=>d!==axis),unique=new Map();for(const i of indices){const x=raw[i*3+dims[0]],y=raw[i*3+dims[1]];unique.set(`${x}:${y}`,[x,y]);}const points=[...unique.values()];if(points.length<3)return null;const cx=points.reduce((s,p)=>s+p[0],0)/points.length,cy=points.reduce((s,p)=>s+p[1],0)/points.length;points.sort((a,b)=>Math.atan2(a[1]-cy,a[0]-cx)-Math.atan2(b[1]-cy,b[0]-cx)||Math.hypot(a[0]-cx,a[1]-cy)-Math.hypot(b[0]-cx,b[1]-cy));
 const edges=points.map((a,i)=>{const b=points[(i+1)%points.length],dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy;return {a,b,dx,dy,l2};}).filter(e=>e.l2>0);
 const area=edges.reduce((s,e)=>s+e.a[0]*e.b[1]-e.b[0]*e.a[1],0),orientation=area>=0?1:-1;
 return {contains(x,y){let inside=false;for(const {a,b}of edges)if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;return inside;},outward(x,y){let best=Infinity,result=[0,0];for(const e of edges){const t=Math.max(0,Math.min(1,((x-e.a[0])*e.dx+(y-e.a[1])*e.dy)/e.l2)),d=(x-e.a[0]-t*e.dx)**2+(y-e.a[1]-t*e.dy)**2;if(d<best){best=d;const l=Math.sqrt(e.l2);result=[orientation*e.dy/l,-orientation*e.dx/l];}}return result;}};
}

export function referenceNormal(raw,indices,normals){const origin=[0,1,2].map(d=>indices.reduce((s,i)=>s+raw[i*3+d],0)/indices.length),sum=[0,0,0];for(const n of normals)if(n.vector)for(let d=0;d<3;d++)sum[d]+=n.vector[d];const length=Math.hypot(...sum);return {origin,vector:length>1e-12?sum.map(v=>v/length):null};}

export function normalDifference(reference,normal){if(!reference||!normal)return null;const dot=reference.reduce((s,v,d)=>s+v*normal[d],0),angle=Math.acos(Math.max(-1,Math.min(1,dot)))*180/Math.PI,difference=normal.map((v,d)=>v-reference[d]);return {angle,difference,distance:Math.hypot(...difference)};}
