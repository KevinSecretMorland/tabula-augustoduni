import * as THREE from 'three';
import {OrbitControls} from './free-camera-controls.js';
import {installSceneGuides} from './scene-guides.js';
import {patchSceneVertices} from './correspondence-geometry.js';

export const patchColors=[0x75f0b0,0xffc36d,0x69cfff,0xf993dc,0xc9b4fc,0xf79584,0xd5e677,0x6ce8e3,0xffaad1,0xe3d1a4];

export function createCrossScene(viewport){
 const scene=new THREE.Scene(),root=new THREE.Group(),renderer=new THREE.WebGLRenderer({antialias:true});
 scene.background=new THREE.Color('#141d20');
 scene.add(root);
 renderer.setPixelRatio(Math.min(devicePixelRatio,2));
 viewport.append(renderer.domElement);
 const camera=new THREE.PerspectiveCamera(36,1,.001,10000),controls=new OrbitControls(camera,renderer.domElement);
 camera.up.set(0,0,1);
 controls.enableDamping=true;
 const fragments=[new THREE.Group(),new THREE.Group()],patches=[new THREE.Group(),new THREE.Group()];
 const guides=installSceneGuides(scene);
 guides.setPreferences({showGrid:true,showAxes:true,showBase:false,showBox:false});
 for(let f=0;f<2;f++){root.add(fragments[f]);fragments[f].add(patches[f]);}
 let bounds=new THREE.Box3(),displayStates=[];
 function empty(group,keep){
  for(const child of [...group.children]){
   if(child===keep)continue;
   child.geometry.dispose();child.material.dispose();group.remove(child);
  }
 }
 function clear(){
  for(let f=0;f<2;f++){empty(patches[f]);empty(fragments[f],patches[f]);}
  root.visible=false;displayStates=[];
 }
 function add(group,positions,color,size,highlight=false){
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  const points=new THREE.Points(geometry,new THREE.PointsMaterial({color,size,sizeAttenuation:false,depthTest:!highlight}));
  points.renderOrder=highlight?10:0;group.add(points);return points;
 }
 function frame(){
  if(bounds.isEmpty())return;
  const span=Math.max(1,bounds.getSize(new THREE.Vector3()).length());
  const distance=span/(2*Math.tan(camera.fov*Math.PI/360))*1.2;
  bounds.getCenter(controls.target);
  camera.position.copy(controls.target).addScaledVector(new THREE.Vector3(.34,-.5,1).normalize(),distance);
  camera.near=span/10000;camera.far=distance*50;camera.updateProjectionMatrix();controls.update();
 }
 function show({models,assembly},{gap,pointSize}){
  clear();
  const pose=assembly?.hypotheses[0]?.placement,colors=[0xa2c6d9,0xdbc09c];
  displayStates=models.map(model=>({...model.state,gap}));
  for(const [f,s] of displayStates.entries()){
   const coords=new Float32Array(s.raw.length);
   for(let i=0;i<s.raw.length/3;i++){
    const at=i*3;
    coords[at]=s.raw[at]-s.center[0];coords[at+1]=s.raw[at+1]-s.center[1];
    coords[at+2]=s.raw[at+2]-s.center[2]+(s.bands.ids[i]-(s.count-1)/2)*gap;
   }
   add(fragments[f],coords,colors[f],pointSize);
  }
  const [a,b]=displayStates;
  if(pose){
   const angle=pose.rotationZ,c=Math.cos(angle),s=Math.sin(angle);
   fragments[1].rotation.z=angle;
   fragments[1].position.set(pose.translation[0]+c*b.center[0]-s*b.center[1]-a.center[0],
    pose.translation[1]+s*b.center[0]+c*b.center[1]-a.center[1],0);
  }else{
   fragments[1].rotation.z=0;
   fragments[1].position.set(.6*((a.entry.bounds[1][0]-a.entry.bounds[0][0])+(b.entry.bounds[1][0]-b.entry.bounds[0][0])),0,0);
  }
  root.visible=true;root.updateMatrixWorld(true);
  bounds=new THREE.Box3().setFromObject(root);
  if(!bounds.isEmpty())guides.update([bounds.min.toArray(),bounds.max.toArray()],[0,0,0]);
  frame();
 }
 function highlight(detail,count,selected){
  for(const group of patches)empty(group);
  for(const [i,row] of detail.rows.slice(0,count).entries()){
   for(const [f,id] of [row.a,row.b].entries()){
    const patch=detail.patchMaps[f].get(id);
    const points=add(patches[f],Float32Array.from(patchSceneVertices(displayStates[f],patch)),patchColors[i],i===selected?7:4,true);
    if(i===selected)points.renderOrder=11;
   }
  }
 }
 const resize=new ResizeObserver(()=>{
  if(!viewport.clientWidth||!viewport.clientHeight)return;
  renderer.setSize(viewport.clientWidth,viewport.clientHeight,false);
  camera.aspect=viewport.clientWidth/viewport.clientHeight;
  camera.updateProjectionMatrix();
 });
 resize.observe(viewport);
 renderer.setAnimationLoop(()=>{
  if(!viewport.clientWidth||!viewport.clientHeight)return;
  controls.update();renderer.render(scene,camera);
 });
 return {clear,show,frame,highlight};
}
