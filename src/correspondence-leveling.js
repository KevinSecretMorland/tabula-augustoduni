import {levelingTransform} from './gt-leveling.js';
import {partition,partitionLogicalMax,automaticSliceSpacing} from './cloud-slices.js';

export const legacyLeveledComparisonFrame='leveled-xy-z0-v1';
export const leveledComparisonFrame='leveled-xy-z0-v2';

export function comparisonFrameFromSave(value){
 if(value==null)return null;
 if(value===legacyLeveledComparisonFrame||value===leveledComparisonFrame)return value;
 throw Error('Repère Z sauvegardé incompatible.');
}

export function levelComparisonState(state,frame=leveledComparisonFrame){
 if(state.axis!==2)throw Error('Choisissez les coupes Z dans l’atelier.');
 // Estimate scan spacing in the original sampling frame. The leveling
 // rotation changes Z gaps between adjacent points on the same scan line.
 const count=state.count??partitionLogicalMax(state.raw,2,automaticSliceSpacing(state.raw,2).spacing).counts.length;
 const {matrix,center,angleDegrees}=levelingTransform(state.raw,0);
 const raw=new Float64Array(state.raw.length);
 let extent=0;
 for(let i=0;i<raw.length;i+=3){
  const x=state.raw[i]-center[0],y=state.raw[i+1]-center[1],z=state.raw[i+2]-center[2];
  raw[i]=matrix[0]*x+matrix[1]*y+matrix[2]*z+center[0];
  raw[i+1]=matrix[4]*x+matrix[5]*y+matrix[6]*z+center[1];
  raw[i+2]=matrix[8]*x+matrix[9]*y+matrix[10]*z;
  extent=Math.max(extent,Math.abs(x),Math.abs(y),Math.abs(z));
 }
 // Keep mathematically coplanar samples together when a horizontal cut lands
 // on their scan plane and the leveling rotation introduces roundoff.
 const tolerance=64*Number.EPSILON*extent;
 const bands=partition(raw,2,count,tolerance);
 return {...state,raw,bands,count,center:[state.center[0],state.center[1],0],leveling:{matrix,angleDegrees,...(frame===leveledComparisonFrame?{referenceZ:0}:{})}};
}
