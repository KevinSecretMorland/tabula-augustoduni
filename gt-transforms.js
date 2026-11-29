import {identity,rigidFit,transform} from './icp-analysis.js';
export const multiplyTransforms=(a,b)=>Array.from({length:16},(_,i)=>{const r=Math.floor(i/4),c=i%4;return [0,1,2,3].reduce((s,k)=>s+a[r*4+k]*b[k*4+c],0);});
export const validGTMatrix=m=>Array.isArray(m)&&m.length===16&&m.every(Number.isFinite)&&Math.abs(m[12])+Math.abs(m[13])+Math.abs(m[14])+Math.abs(m[15]-1)<1e-9;
export function fragmentICPTransforms(targetBefore,sourceBefore,increment){return [{role:'fixed',matrixOrder:'row-major',rawToSceneBeforeICP:targetBefore.slice(),icpIncrement:identity(),rawToSceneAfterICP:targetBefore.slice()},{role:'mobile',matrixOrder:'row-major',rawToSceneBeforeICP:sourceBefore.slice(),icpIncrement:increment.slice(),rawToSceneAfterICP:multiplyTransforms(increment,sourceBefore)}];}
export function resolveGTTransforms(gt,raws){
 const explicit=gt.fragments.map(f=>f.transformation);
 if(explicit.every(t=>t?.matrixOrder==='row-major'&&validGTMatrix(t.rawToSceneBeforeICP)&&validGTMatrix(t.icpIncrement)&&validGTMatrix(t.rawToSceneAfterICP)))return explicit;
 // Older GT files retain point coordinates in the saved scene. Recover its
 // target pose from corresponding target raw coordinates, never guess it.
 const seen=new Set(),a=[],b=[];for(let at=0;at<gt.rows.length&&a.length<300;at+=12){const j=gt.rows[at+1]-1;if(seen.has(j))continue;seen.add(j);a.push(Array.from(raws[0].subarray(j*3,j*3+3)));b.push(Array.from(gt.rows.subarray(at+9,at+12)));}
 if(a.length<3||!validGTMatrix(gt.rawSourceToRawTarget))throw Error('Ce fichier ancien ne permet pas de restaurer la pose : matrices par fragment absentes ou moins de trois points fixes distincts.');
 let nonCollinear=false;for(let i=2;i<a.length&&!nonCollinear;i++){const u=a[1].map((x,d)=>x-a[0][d]),v=a[i].map((x,d)=>x-a[0][d]);nonCollinear=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>1e-9;}if(!nonCollinear)throw Error('Pose ancienne indéterminée : points fixes alignés.');const target=rigidFit(a,b);let error=0;for(let i=0;i<a.length;i++)error=Math.max(error,Math.hypot(...transform(a[i],target).map((x,d)=>x-b[i][d])));if(error>1e-3)throw Error('La pose sauvegardée ne correspond pas aux points des fragments.');
 const source=multiplyTransforms(target,gt.rawSourceToRawTarget);return fragmentICPTransforms(target,source,identity());
}
