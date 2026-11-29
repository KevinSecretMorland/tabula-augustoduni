export const maxTreeDepth=12;
const pause=()=>new Promise(r=>setTimeout(r,0));
export async function trainForest(rows,{features,trees=32,depth=6,minLeaf=8,seed=731,cancelled=()=>false,progress=()=>{}}={}){
 if(!rows.some(r=>r.y===0)||!rows.some(r=>r.y===1))throw Error('L’arbre nécessite les classes 0 et 1.');
 if(!features?.length||!Number.isInteger(trees)||trees<1||trees>128||!Number.isInteger(depth)||depth<1||depth>maxTreeDepth||!Number.isInteger(minLeaf)||minLeaf<2)throw Error('Paramètres des arbres invalides.');
 let state=seed>>>0;const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296),totals=[0,0];for(const r of rows)totals[r.y]+=r.w??1;const weight=r=>(r.w??1)/totals[r.y],importance=new Array(rows[0].x.length).fill(0),forest=[];
 const impurity=(p,n)=>p+n?2*p*n/(p+n):0;
 function build(ids,level){if(cancelled())throw Error('Apprentissage des arbres annulé.');let p=0,n=0;for(const i of ids){const r=rows[i];if(r.y)p+=weight(r);else n+=weight(r);}const node={p:(p+1e-12)/(p+n+2e-12)};if(level>=depth||ids.length<2*minLeaf||!p||!n)return node;
  const candidates=features.slice();for(let i=candidates.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}let best=null;const before=impurity(p,n);
  for(const f of candidates.slice(0,Math.max(1,Math.ceil(Math.sqrt(features.length))))){const finite=ids.map(i=>rows[i].x[f]).filter(Number.isFinite);if(finite.length<minLeaf*2)continue;let lo=Infinity,hi=-Infinity;for(const v of finite){lo=Math.min(lo,v);hi=Math.max(hi,v);}if(!(hi>lo))continue;
   const bins=Array.from({length:32},()=>({p:0,n:0,c:0}));let mp=0,mn=0,mc=0;for(const i of ids){const r=rows[i],v=r.x[f],w=weight(r);if(!Number.isFinite(v)){if(r.y)mp+=w;else mn+=w;mc++;continue;}const b=bins[Math.min(31,Math.floor((v-lo)/(hi-lo)*32))];b[r.y?'p':'n']+=w;b.c++;}
   let lp=0,ln=0,lc=0;for(let k=0;k<31;k++){lp+=bins[k].p;ln+=bins[k].n;lc+=bins[k].c;for(const missingLeft of [false,true]){const a=lp+(missingLeft?mp:0),b=ln+(missingLeft?mn:0),count=lc+(missingLeft?mc:0);if(count<minLeaf||ids.length-count<minLeaf)continue;const gain=before-impurity(a,b)-impurity(p-a,n-b);if(gain>1e-12&&(!best||gain>best.gain))best={f,t:lo+(hi-lo)*(k+1)/32,missingLeft,gain};}}}
  if(!best)return node;const left=[],right=[];for(const i of ids){const v=rows[i].x[best.f];(Number.isFinite(v)?v<best.t:best.missingLeft)?left.push(i):right.push(i);}if(!left.length||!right.length)return node;importance[best.f]+=best.gain;return {...node,f:best.f,t:best.t,missingLeft:best.missingLeft,left:build(left,level+1),right:build(right,level+1)};
 }
 for(let t=0;t<trees;t++){forest.push(build(Array.from({length:rows.length},()=>Math.floor(random()*rows.length)),0));progress(t+1,trees);await pause();}const sum=importance.reduce((a,b)=>a+b,0);return restoreForest({format:'tabula-refinement-forest',version:1,forest,features,importance:importance.map(v=>sum?v/sum:0),settings:{trees,depth,minLeaf,seed}});
}
export function restoreForest(data){
 if(data?.format!=='tabula-refinement-forest'||data.version!==1||!Array.isArray(data.forest)||data.forest.length<1||data.forest.length>128||!Array.isArray(data.features)||!data.features.length||data.features.some(i=>!Number.isInteger(i)||i<0||i>10)||!Array.isArray(data.importance)||data.importance.length!==11||data.importance.some(v=>!Number.isFinite(v)||v<0))throw Error('Modèle d’arbres invalide.');
 let count=0;function check(n,depth=0){if(++count>100000||depth>maxTreeDepth||!n||!Number.isFinite(n.p)||n.p<0||n.p>1)throw Error('Nœud d’arbre invalide.');if(n.f!==undefined){if(!data.features.includes(n.f)||!Number.isFinite(n.t)||typeof n.missingLeft!=='boolean')throw Error('Règle d’arbre invalide.');check(n.left,depth+1);check(n.right,depth+1);}}data.forest.forEach(n=>check(n));
 return {score(x){let total=0;for(let n of data.forest){while(n.f!==undefined)n=(Number.isFinite(x[n.f])?x[n.f]<n.t:n.missingLeft)?n.left:n.right;total+=n.p;}return total/data.forest.length;},serialize:()=>structuredClone(data),importance:data.importance};
}
