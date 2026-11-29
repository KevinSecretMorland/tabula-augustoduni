import * as THREE from 'three';
export function installSceneGuides(scene){
 const root=new THREE.Group();scene.add(root);let prefs={},bounds=[[-5,-5,-5],[5,5,5]],center=[0,0,0];
 const groups={};let extent=10;
 function clear(){root.traverse(o=>{o.geometry?.dispose();if(o.material){for(const m of Array.isArray(o.material)?o.material:[o.material]){m.map?.dispose();m.dispose();}}});root.clear();}
 function label(text,position,color,size){const canvas=document.createElement('canvas');canvas.width=512;canvas.height=96;const ctx=canvas.getContext('2d');ctx.font='40px sans-serif';ctx.textAlign='center';ctx.fillStyle=color;ctx.fillText(text,256,62);const texture=new THREE.CanvasTexture(canvas),sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthTest:false}));sprite.position.copy(position);sprite.scale.set(size*5.3,size,1);groups.axes.add(sprite);}
 function update(nextBounds=bounds,nextCenter=center){bounds=nextBounds;center=nextCenter;clear();for(const key of ['axes','grid','base','box']){groups[key]=new THREE.Group();root.add(groups[key]);}
 const low=new THREE.Vector3(...bounds[0]),high=new THREE.Vector3(...bounds[1]),span=high.clone().sub(low);extent=Math.max(span.x,span.y,span.z,1);const margin=extent*.08,z=low.z-margin*.35;
 const baseLow=new THREE.Vector3(low.x-margin,low.y-margin,z),baseHigh=new THREE.Vector3(high.x+margin,high.y+margin,z);
 const plane=new THREE.Mesh(new THREE.PlaneGeometry(baseHigh.x-baseLow.x,baseHigh.y-baseLow.y),new THREE.MeshBasicMaterial({color:0x53615d,transparent:true,opacity:.12,side:THREE.DoubleSide,depthWrite:false}));plane.position.set((low.x+high.x)/2,(low.y+high.y)/2,z);groups.base.add(plane);
 const target=extent/10,power=10**Math.floor(Math.log10(target)),factor=target/power,step=(factor<=1?1:factor<=2?2:factor<=5?5:10)*power;
 const vertices=[];for(let x=Math.ceil(baseLow.x/step)*step;x<=baseHigh.x;x+=step)vertices.push(x,baseLow.y,z,x,baseHigh.y,z);for(let y=Math.ceil(baseLow.y/step)*step;y<=baseHigh.y;y+=step)vertices.push(baseLow.x,y,z,baseHigh.x,y,z);
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));groups.grid.add(new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0x82928c,transparent:true,opacity:.3})));
 const origin=baseLow.clone(),colors=['#eb766e','#83c48c','#7eaef2'];
 for(let axis=0;axis<3;axis++){const dir=new THREE.Vector3();dir.setComponent(axis,1);const length=(axis===2?high.z-z:baseHigh.getComponent(axis)-origin.getComponent(axis))+margin*.5;groups.axes.add(new THREE.ArrowHelper(dir,origin,length,colors[axis],extent*.055,extent*.02));const end=origin.clone().addScaledVector(dir,length+margin*.4);label('XYZ'[axis],end,colors[axis],extent*.055);
 for(let t=0;t<=length-margin*.5;t+=step){const pos=origin.clone().addScaledVector(dir,t);const tickEnd=pos.clone();tickEnd.setComponent(axis===0?1:0,tickEnd.getComponent(axis===0?1:0)-extent*.015);const tick=new THREE.BufferGeometry().setFromPoints([pos,tickEnd]);groups.axes.add(new THREE.Line(tick,new THREE.LineBasicMaterial({color:colors[axis]})));const offset=pos.clone();offset.setComponent(axis===0?1:0,offset.getComponent(axis===0?1:0)-extent*.065);const value=pos.getComponent(axis)+center[axis];label(Number(value.toPrecision(4)).toLocaleString('fr-FR'),offset,colors[axis],extent*.032);}}
 groups.box.add(new THREE.Box3Helper(new THREE.Box3(low,high),0xb6a586));apply();return step;
 }
 function apply(){for(const key of Object.keys(groups))groups[key].visible=prefs['show'+key[0].toUpperCase()+key.slice(1)]??(key!=='box');}
 update();return {update,setPreferences(value){prefs=value;apply();},get extent(){return extent;}};
}
