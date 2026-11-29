// Locality is controlled by support extent, never by clipping the fitted radius.
const cache=new WeakMap();
function perimeter(raw,ids,axis){
 const dims=[0,1,2].filter(d=>d!==axis),p=ids.map(i=>[raw[i*3+dims[0]],raw[i*3+dims[1]]]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]),unique=p.filter((v,i)=>!i||v[0]!==p[i-1][0]||v[1]!==p[i-1][1]);if(unique.length<3)return 0;
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]),half=points=>{const h=[];for(const p of points){while(h.length>1&&cross(h.at(-2),h.at(-1),p)<=0)h.pop();h.push(p);}return h;},a=half(unique),b=half([...unique].reverse()),h=[...a.slice(0,-1),...b.slice(0,-1)];if(h.length<3)return 0;return h.reduce((s,p,i)=>s+Math.hypot(p[0]-h[(i+1)%h.length][0],p[1]-h[(i+1)%h.length][1]),0);
}
export function fragmentCircleScale(state){
 if(!state?.raw||!state.bands?.ids)return 0;const {raw,axis,bands}=state;let entries=cache.get(raw);if(!entries){entries=[];cache.set(raw,entries);}const found=entries.find(e=>e.axis===axis&&e.ids===bands.ids);if(found)return found.scale;
 const counts=new Map();for(const l of bands.ids)counts.set(l,(counts.get(l)??0)+1);const layers=[...counts.keys()].filter(l=>counts.get(l)>=3).sort((a,b)=>a-b),chosen=new Set();for(let i=0;i<Math.min(9,layers.length);i++)chosen.add(layers[Math.floor((i+.5)*layers.length/Math.min(9,layers.length))]);const buckets=new Map([...chosen].map(l=>[l,[]]));for(let i=0;i<bands.ids.length;i++)buckets.get(bands.ids[i])?.push(i);const values=[...buckets.values()].map(ids=>perimeter(raw,ids,axis)).filter(x=>x>0).sort((a,b)=>a-b),scale=values.length?values[Math.floor(values.length/2)]*.1:0;entries.push({axis,ids:bands.ids,scale});if(entries.length>2)entries.shift();return scale;
}
export function pairCircleScale(models){const values=models.filter(m=>m?.autoCircle).map(m=>fragmentCircleScale(m.state)).filter(v=>v>0);return values.length?Math.min(...values):0;}
export function circleLimits(raw,ids,axis,enabled,sharedLength=0){if(!enabled)return null;const local=perimeter(raw,ids,axis)*.1;return {diameter:sharedLength>0?Math.min(local,sharedLength):local,fraction:.1};}
export function circleCount(requested,available,limits){return limits?Math.min(requested,available,Math.max(3,Math.floor(available*limits.fraction))):requested;}
export function circleSummary(rows){let min=Infinity,max=0;for(const r of rows)if(r.fit){min=Math.min(min,r.neighbors.length);max=Math.max(max,r.neighbors.length);}return max?`${min}–${max} points réellement utilisés`:'aucun ajustement local valide';}
