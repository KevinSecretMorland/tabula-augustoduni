import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from './vendor/three.module.js';
import {icp,identity,transform} from './src/icp-analysis.js';
const code=readFileSync(new URL('./src/icp-panel.js',import.meta.url),'utf8');
const worldCode=code.slice(code.indexOf('const world=f=>'),code.indexOf(';const save='));
const applyStart=code.indexOf('const cloud=groups[1].children.find',code.indexOf('result=await icp'));
const applyCode=code.slice(applyStart,code.indexOf('updateHighlights();',applyStart));
const groups=[new THREE.Group(),new THREE.Group()];
for(let f=0;f<2;f++){const points=[];for(let i=0;i<120;i++)points.push(Math.sin(i*13)*3+(f?.13:0),Math.cos(i*7)*2,Math.sin(i*3)*4+.00063);const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));const cloud=new THREE.Points(geo);cloud.userData.cloud=true;groups[f].add(cloud);groups[f].position.set(10,-3,27.123);groups[f].rotation.z=.17;groups[f].updateMatrixWorld(true);}
const models=()=>groups.map(()=>({state:{center:[0,0,0]}}));
const world=new Function('THREE','groups',worldCode+';return world;')(THREE,groups);
const apply=new Function('THREE','groups','models','source','result','sourcePose','transform',applyCode);
const originalZ=Array.from(groups[1].children[0].geometry.attributes.position.array).filter((_,i)=>i%3===2);
for(let run=0;run<3;run++){
 const source=world(1),target=world(0),before=Array.from(source).filter((_,i)=>i%3===2),g=groups[1],cloud=g.children[0],sourcePose=g.matrixWorld.clone().multiply(cloud.userData.icpRawToLocal??new THREE.Matrix4());
 const result=await icp(source,target,{mode:'xy',trim:1,iterations:12});assert(result.rms<1e-5,'Le recalage XY reste effectif');
 apply(THREE,groups,models,source,result,sourcePose,transform);
 assert.deepEqual(Array.from(cloud.geometry.attributes.position.array).filter((_,i)=>i%3===2),originalZ,'Z local inchangé');
 assert.deepEqual(Array.from(world(1)).filter((_,i)=>i%3===2),before,'Z scène inchangé après chaque ICP');
 assert.equal(g.position.z,27.123);
}
const bad=identity();bad[11]=.0063;
await assert.rejects(()=>icp(world(1),world(0),{mode:'xy',initial:bad}),/conserver Z/);
console.log('Scène réelle Three.js : 3 ICP successifs, Z de chaque point et position du groupe strictement identiques ; translation Z initiale refusée.');
