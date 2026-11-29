import assert from 'node:assert/strict';import {trainGraph,kdIndex} from './src/graph-learning.js';const points=Array.from({length:80},(_,i)=>[Math.sin(i),Math.cos(i),i/7]),nearest=kdIndex(points);for(const x of [[0,0,0],[2,1,3]])assert.deepEqual(nearest(x,7).map(p=>p.i),points.map((p,i)=>({i,d:p.reduce((s,v,j)=>s+(v-x[j])**2,0)})).sort((a,b)=>a.d-b.d||a.i-b.i).slice(0,7).map(p=>p.i));const rows=Array.from({length:80},(_,i)=>({x:[(i<40?-3:3)+Math.sin(i)*.2,Math.cos(i)*.1,0],label:i===0?0:i===40?1:-1})),model=await trainGraph(rows,{neighbors:8});assert(model.score([-3,0,0])<.1);assert(model.score([3,0,0])>.9);assert(model.edges<rows.length**2);await assert.rejects(()=>trainGraph(rows.map(r=>({...r,label:r.label===0?-1:r.label}))),/classe 0/);await assert.rejects(()=>trainGraph(rows,{cancelled:()=>true}),/annulé/);console.log('Graphe : voisins exacts, propagation des deux classes, graphe creux, absence de négatifs et annulation OK');
const {neighborhoodLabels}=await import('./src/graph-learning.js');const label=neighborhoodLabels([{x:[0,0,0],label:1},{x:[.01,0,0],label:-1},{x:[10,0,0],label:-1}],.5);assert.equal(label({x:[0,0,0],label:1}),1);assert.equal(label({x:[.01,0,0],label:-1}),-1);assert.equal(label({x:[10,0,0],label:-1}),0);assert.equal(label({x:[.01,0,0],label:0}),0);assert.throws(()=>neighborhoodLabels(rows,-1));console.log('Étiquettes automatiques : positifs conservés, voisins non étiquetés, autres 0, négatifs confirmés prioritaires OK');

const {restoreGraph}=await import('./src/graph-learning.js');
const saved=JSON.parse(JSON.stringify(model.serialize())),restored=restoreGraph(saved);
for(const query of [[-3,0,0],[3,0,0],[0,0,0],...rows.map(r=>r.x)])assert.equal(restored.score(query),model.score(query));
assert.deepEqual(Array.from(restored.scores),Array.from(model.scores));
assert.throws(()=>restoreGraph({...saved,scale:[0,1,1]}),/invalides/);
assert.throws(()=>restoreGraph({...saved,scores:[2]}),/invalides/);
assert.throws(()=>restoreGraph({...saved,version:2}),/invalide/);
console.log('Sauvegarde et restauration JSON : scores strictement identiques, normalisation et validation du fichier vérifiées.');
