import {learningSplits,fragmentIdentity} from './gt-learning-data.js';
import {benchmarkDistances} from './distance-benchmark.js';
// Sample only stored supervised examples; never invent a Cartesian GT label.
export async function benchmarkGTBank(all,{limit=20000,progress=()=>{},cancelled=()=>false,...options}={}){
 if(!all.length)throw Error('Chargez une base GT pour le test croisé.');
 const split=learningSplits(all),groups=split.groups;
 if(groups.length<2)throw Error('Test croisé impossible : la base GT doit contenir au moins deux groupes sans fragments communs.');
 const folds=Math.min(5,groups.length),groupFold=new Map(groups.map((g,i)=>[g.groupId,i%folds])),buckets=[[],[]],counts=[0,0],capacity=Math.floor(limit/2);let seed=123456789,seen=0;
 for(const gt of all){const lists=gt.learning?.descriptors;if(!lists||!Array.isArray(gt.learning?.examples))throw Error('Une GT ne contient pas de caractéristiques exploitables. Actualisez sa géométrie avant le test.');const maps=lists.map(list=>new Map(list.map(d=>[d.id,d]))),group=split.assignment.get(fragmentIdentity(gt.fragments[0].name)).groupId;
 for(const e of gt.learning.examples){const at=(e.gtRow-1)*12,y=gt.rows[at+5];if(y!==0&&y!==1)continue;const a=maps[0].get(e.patchF1),b=maps[1].get(e.patchF2);if(!a||!b||a.anchor!==gt.rows[at+1]||b.anchor!==gt.rows[at])throw Error('Indices des caractéristiques GT incompatibles.');const row={a,b,y,fold:groupFold.get(group)},n=++counts[y];if(buckets[y].length<capacity)buckets[y].push(row);else{seed=(Math.imul(seed,1664525)+1013904223)>>>0;const k=Math.floor(seed/4294967296*n);if(k<capacity)buckets[y][k]=row;}if(++seen%4096===0){if(cancelled())throw Error('Test annulé.');progress(`Base GT : ${seen} exemples examinés`);await new Promise(r=>setTimeout(r,0));}}}
 const a=[],b=[],indices=[new Map(),new Map()],rows=[];for(const r of buckets.flat()){const pair=[r.a,r.b].map((d,f)=>{const map=indices[f],list=f?b:a;if(!map.has(d)){map.set(d,list.length);list.push(d);}return map.get(d);});rows.push({i:pair[0],j:pair[1],y:r.y,fold:r.fold,w:counts[r.y]/buckets[r.y].length});}
 if(!counts[0]||!counts[1])throw Error(`Base GT : ${counts[1]} exemples classe 1 et ${counts[0]} classe 0. Les deux classes avec géométrie sont nécessaires.`);
 return benchmarkDistances(a,b,null,{...options,progress,cancelled,prepared:{rows,counts,folds,groups:groups.map((g,i)=>({...g,fold:i%folds}))}});
}
