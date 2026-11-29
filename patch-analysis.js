import {fitPratt} from './circle-analysis.js';
export function patchFit(raw,indices,axis,contour){const unique=[...new Set(indices)],dims=[0,1,2].filter(d=>d!==axis),fit=fitPratt(unique.map(i=>[raw[i*3+dims[0]],raw[i*3+dims[1]]]));const sign=contour.contains(fit.x,fit.y)?1:-1;return {indices:unique,fit:{...fit,convexity:sign,signedRadius:sign*fit.radius,curvature:sign/fit.radius},height:unique.reduce((s,i)=>s+raw[i*3+axis],0)/unique.length};}
export function patchProjectionHeight(state,anchor){const layer=state.bands.ids[anchor];return state.raw[anchor*3+2]-state.center[2]+(layer-(state.count-1)/2)*state.gap;}
export function projectPatchPoint(state,index,height){return [state.raw[index*3]-state.center[0],state.raw[index*3+1]-state.center[1],height];}
