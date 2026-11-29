import assert from 'node:assert/strict';import {mechanicalContact} from './src/mechanical-contact.js';
import {measureProfilePlacements} from './src/profile-contact.js';
import {patchTraversalLinks} from './src/patch-traversal-preview.js';
function shape(count,side,wrong=false,layers=3){const points=[];for(let z=0;z<layers;z++)for(let i=0;i<count;i++){const x=-2+4*i/(count-1),y=wrong?.25*Math.cos(x*4):.12*x*x+.2*Math.sin(x*2),dy=wrong?-Math.sin(4*x):.24*x+.4*Math.cos(2*x),n=Math.hypot(dy,1);points.push([x,y,z*.05,-side*dy/n,side/n,z]);}return {points,center:[0,1,2].map(d=>points.reduce((s,p)=>s+p[d]/points.length,0)),normal:[0,side]};}
const a=shape(201,1),good=mechanicalContact(a,shape(57,-1),.05),bad=mechanicalContact(a,shape(57,-1,true),.05);assert(good.score>95);assert(good.score>bad.score+25);assert(good.contact>95);assert(good.rms<.01);
const denser=mechanicalContact(a,shape(401,-1),.05);assert(Math.abs(good.score-denser.score)<1);
const duplicated=shape(57,-1);duplicated.points.push(...duplicated.points.map(p=>p.slice()));const duplicateScore=mechanicalContact(a,duplicated,.05);assert(Math.abs(duplicateScore.score-good.score)<.01);
const misoriented=shape(57,-1);for(const p of misoriented.points){p[3]=-p[3];p[4]=-p[4];}misoriented.normal=[0,1];const normals=mechanicalContact(a,misoriented,.05);assert(normals.score>95);assert(normals.normalAngleDegrees>170);
const oneLayer=mechanicalContact(a,shape(57,-1,false,1),.05);assert(oneLayer.score<good.score-30);assert.equal(oneLayer.matchedLayers,1);
const close=structuredClone(a),far=structuredClone(a);for(const p of close.points)p[2]+=.01;for(const p of far.points)p[2]+=.02;const near=mechanicalContact(a,close,.05),further=mechanicalContact(a,far,.05);assert(near.score>=further.score);
console.log(`Profils : forme compatible ${good.score.toFixed(1)} %, incompatible ${bad.score.toFixed(1)} % ; densité 57/201/401 et doublons sans biais, couches manquantes pénalisées, diagnostic des normales séparé.`);

const previewState=(y,z)=>({raw:Float64Array.from([-2,-1,0,1,2].flatMap(x=>[x,y,z])),center:[0,0,z-.25]});
const aPatch={anchor:2,layer:3,pieces:[{layer:3,indices:new Uint32Array([3,1,2,4,0])}]};
const bPatch={...aPatch,layer:5,pieces:[{layer:5,indices:[4,1,3,2,0]}]};
const direct=patchTraversalLinks(previewState(1,2),aPatch,previewState(-1,3),bPatch);
assert.equal(direct.length,5);
assert.deepEqual(direct[2],[[0,1,.25,0,0,3],[0,-1,.25,0,0,5]]);
assert(direct[0].every(p=>p[0]<0)&&direct.at(-1).every(p=>p[0]>0));
const crossed=patchTraversalLinks(previewState(1,2),aPatch,previewState(1,3),bPatch);
assert(crossed[0][0][0]<0&&crossed[0][1][0]>0,'the visual inspection preserves the reversed traversal');
assert.deepEqual(patchTraversalLinks(previewState(1,2),{...aPatch,pieces:[]},previewState(-1,3),bPatch),[direct[2]]);
console.log('Traits de contrôle : ancrages exacts, parcours horaire/antihoraire et inversion visible, même avec des couches différentes.');

const original=shape(57,-1),angle=.67,shift=[4,-7],c=Math.cos(angle),s=Math.sin(angle);
const transformed=structuredClone(original);
const rotate=(x,y)=>[c*x-s*y,s*x+c*y];
transformed.points=original.points.map(([x,y,z,nx,ny,layer])=>{
 const [a,b]=rotate(x,y);
 return [a+shift[0],b+shift[1],z,...rotate(nx,ny),layer];
});
const center=rotate(...original.center);
transformed.center=[center[0]+shift[0],center[1]+shift[1],original.center[2]];
transformed.normal=rotate(...original.normal);
const [dx,dy]=rotate(shift[0],-shift[1]);
const fixed=measureProfilePlacements(a,transformed,.05,[
 {rotationZ:-angle,translation:[-dx,dy,0]},
 {rotationZ:-angle,translation:[-dx+2,dy+2,0]}
]);
const [untransformed]=measureProfilePlacements(a,original,.05,[{rotationZ:0,translation:[0,0,0]}]);
const [recalibrated]=measureProfilePlacements(a,original,.05,[good.placement]);
assert(Math.abs(fixed[0].score-untransformed.score)<1e-7&&fixed[0].score>95);
assert(Math.abs(recalibrated.score-good.score)<1e-7);
assert(fixed[1].score<1);
console.log('Profils à placement imposé : rotation, translation, mesure bilatérale et pénalisation des profils éloignés vérifiées.');
