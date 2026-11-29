import assert from 'node:assert/strict';
import * as THREE from './vendor/three.module.js';
import {alignGTPairZ} from './src/gt-workshop-parameters.js';
const models=[{state:{center:[1,2,10]}},{state:{center:[4,5,14]}}],groups=[new THREE.Group(),new THREE.Group()];
groups[0].position.set(-20,4,87);groups[1].position.set(20,8,-43);groups.forEach(g=>g.rotation.set(.3,-.5,.4));
const origin=alignGTPairZ(models,groups);assert.equal(origin,12);
for(const z of [9.2,10,11.0063,14]){
 const heights=groups.map((g,i)=>new THREE.Vector3(1,2,z-models[i].state.center[2]).applyMatrix4(g.matrixWorld).z);
 assert(Math.abs(heights[0]-heights[1])<1e-12);assert(Math.abs(heights[0]-(z-origin))<1e-12);
}
assert.deepEqual(groups.map(g=>[g.position.x,g.position.y]),[[-20,4],[20,8]]);
assert(groups.every(g=>g.rotation.x===0&&g.rotation.y===0&&g.rotation.z===.4));
alignGTPairZ(models,groups);assert.deepEqual(groups.map(g=>g.position.z),[-2,2]);
const next=[{state:{center:[0,0,-10]}},{state:{center:[0,0,-6]}}];alignGTPairZ(next,groups);assert.deepEqual(groups.map(g=>g.position.z),[-2,2]);
console.log('Chargement GT : mêmes Z source à même hauteur, centres différents et anciennes poses éliminés, XY et rotation Z conservés, nouvelles paires et appels répétés validés.');
