import {contactProfiles} from './profile-contact.js';

function anchorPath(state,patch,clockwise){
 const point=i=>[state.raw[i*3],state.raw[i*3+1],state.raw[i*3+2]-state.center[2],0,0,patch.layer];
 const anchor=point(patch.anchor),piece=patch.pieces.find(p=>p.layer===patch.layer);
 const contour=piece?.indices.length?contactProfiles({points:Array.from(piece.indices,point),contourCenter:state.center.slice(0,2)})[0]:null;
 const run=contour?.runs.find(list=>list.some(p=>p[0]===anchor[0]&&p[1]===anchor[1]));
 if(!run)return {points:[anchor],distances:[0]};
 const points=clockwise?run.slice().reverse():run;
 const index=points.findIndex(p=>p[0]===anchor[0]&&p[1]===anchor[1]),distances=[0];
 for(let i=1;i<points.length;i++)distances.push(distances[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
 points[index]=anchor;
 return {points,distances:distances.map(d=>d-distances[index])};
}

function pointAt({points,distances},distance){
 const upper=distances.findIndex(d=>d>=distance);
 if(upper<=0)return points[upper===0?0:points.length-1];
 if(distances[upper]===distance)return points[upper];
 const a=points[upper-1],b=points[upper];
 const fraction=(distance-distances[upper-1])/(distances[upper]-distances[upper-1]);
 return [0,1,2].map(i=>a[i]+(b[i]-a[i])*fraction).concat(0,0,a[5]);
}

// The selected anchors define the visual origin on each of the two contours.
export function patchTraversalLinks(stateA,patchA,stateB,patchB){
 const a=anchorPath(stateA,patchA,true),b=anchorPath(stateB,patchB,false);
 const start=Math.max(a.distances[0],b.distances[0]),end=Math.min(a.distances.at(-1),b.distances.at(-1));
 const offsets=start<-1e-9?[start*.8,start*.4]:[];
 offsets.push(0);
 if(end>1e-9)offsets.push(end*.4,end*.8);
 return offsets.map(d=>[pointAt(a,d),pointAt(b,d)]);
}
