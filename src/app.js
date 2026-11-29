import {saveSessionFile,loadSessionFile,cameraState,restoreCamera} from './session-file.js';
import {chooseNativeGTFile} from './gt-file-read.js';
import {pairCircleScale} from './automatic-circles.js';
import {enhanceInterface} from './interface-ux.js?v=native-windows-20261117';
import {parametersForGTPair,alignGTPairZ} from './gt-workshop-parameters.js?v=gtprogress1';
import {pickFragment} from './fragment-picking.js';
import * as THREE from 'three';
import {OrbitControls} from './free-camera-controls.js?v=filters1';
import {defaultPrefs,defaultLayout,readSetting,validLayout} from './display-settings.js';
import {installSceneGuides} from './scene-guides.js';
import {installCloudViewer} from './cloud-viewer.js?v=cross-correspondences';
const workshop=document.getElementById('application'),viewport=document.getElementById('viewport'),scene=new THREE.Scene();scene.background=new THREE.Color('#141d20');
const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));viewport.append(renderer.domElement);
const camera=new THREE.PerspectiveCamera(36,1,.1,10000);camera.position.set(350,-390,680);
camera.up.set(0,0,1);
const guides=installSceneGuides(scene);
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;
new ResizeObserver(()=>{const {clientWidth:width,clientHeight:height}=viewport;if(!width||!height)return;renderer.setSize(width,height);camera.aspect=width/height;camera.updateProjectionMatrix();}).observe(viewport);
function frame(){requestAnimationFrame(frame);if(workshop.hidden)return;controls.update();renderer.render(scene,camera);}frame();
let activeFragment=0;const fragmentNames=['',''];const fragmentGroups=[new THREE.Group(),new THREE.Group()];for(const g of fragmentGroups)scene.add(g);
const cloudViewer=installCloudViewer({scene:fragmentGroups[0],camera,controls,guides,canvas:renderer.domElement,isActive:()=>activeFragment===0,fragmentIndex:0});
const secondHost=document.createElement('div');secondHost.hidden=true;document.getElementById('parametersPanel').append(secondHost);
const secondViewer=installCloudViewer({scene:fragmentGroups[1],camera,controls,guides,canvas:renderer.domElement,parameterHost:secondHost,isActive:()=>activeFragment===1,fragmentIndex:1});const fragmentViewers=[cloudViewer,secondViewer];secondViewer.setActive(false);
const fragmentBar=document.createElement('div');fragmentBar.className='fragment-bar';fragmentBar.innerHTML='<button id="fragmentSwitch">Paramètres · Fragment 1 ⇄</button><button id="compareOpen" aria-controls="comparisonWindow">Correspondances</button>';document.getElementById('parametersPanel').prepend(fragmentBar);
function syncPose(){}
function activateFragment(index){activeFragment=index;cloudViewer.panel.hidden=activeFragment!==0;secondHost.hidden=activeFragment!==1;fragmentViewers.forEach((v,i)=>v.setActive(i===activeFragment));document.getElementById('fragmentSwitch').textContent=`Paramètres · Fragment ${activeFragment+1} ⇄`;syncPose();}document.getElementById('fragmentSwitch').onclick=()=>activateFragment(1-activeFragment);
window.addEventListener('tabula-fragment-loaded',e=>{const {index,bounds}=e.detail,g=fragmentGroups[index];for(const viewer of fragmentViewers)viewer.panel.querySelector('[data-control="fitAutomatic"],#fitAutomatic')?.dispatchEvent(new Event('change')); fragmentNames[index]=fragmentViewers[index].snapshot().state?.entry.name??'';document.getElementById('sizeLabel').textContent=fragmentNames.map((name,i)=>name?`Fragment ${i+1} : ${name}`:'').filter(Boolean).join(' · ');if(!g.userData.moved)g.position.x=(index?1:-1)*(bounds[1][0]-bounds[0][0])*.7;syncPose();fitFragments();});
let fragmentDrag=null;const dragRay=new THREE.Raycaster(),dragPlane=new THREE.Plane();renderer.domElement.addEventListener('pointerdown',e=>{if(e.button!==0||e.ctrlKey||e.metaKey)return;const rect=renderer.domElement.getBoundingClientRect(),hit=pickFragment(fragmentGroups,camera,rect,e.clientX,e.clientY);if(hit===null&&!e.shiftKey)return;if(hit!==null)activateFragment(hit);dragRay.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2),camera);dragPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()),fragmentGroups[activeFragment].position);const start=dragRay.ray.intersectPlane(dragPlane,new THREE.Vector3());if(!start)return;fragmentDrag={rotate:e.altKey,rotationZ:fragmentGroups[activeFragment].rotation.z,client:[e.clientX,e.clientY],start,position:fragmentGroups[activeFragment].position.clone(),index:activeFragment};controls.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);},{capture:true});renderer.domElement.addEventListener('pointermove',e=>{if(!fragmentDrag)return;if(Math.hypot(e.clientX-fragmentDrag.client[0],e.clientY-fragmentDrag.client[1])<4)return;window.tabulaDraggingFragment=true;if(fragmentDrag.rotate){const g=fragmentGroups[fragmentDrag.index];g.rotation.z=fragmentDrag.rotationZ+(e.clientX-fragmentDrag.client[0])*.008;g.userData.moved=true;syncPose();return;}const rect=renderer.domElement.getBoundingClientRect();dragRay.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2),camera);const p=dragRay.ray.intersectPlane(dragPlane,new THREE.Vector3());if(p){const g=fragmentGroups[fragmentDrag.index];g.position.copy(fragmentDrag.position).add(p.sub(fragmentDrag.start));g.userData.moved=true;syncPose();}});for(const event of ['pointerup','pointercancel'])renderer.domElement.addEventListener(event,()=>{fragmentDrag=null;window.tabulaDraggingFragment=false;controls.enabled=true;});
window.applyTabulaFragmentPositions=poses=>{poses.forEach((p,i)=>{fragmentGroups[i].position.fromArray(p.position);if(p.rotation)fragmentGroups[i].rotation.fromArray(p.rotation);else{fragmentGroups[i].rotation.x=p.rotationX??0;fragmentGroups[i].rotation.z=p.rotationZ;}fragmentGroups[i].userData.moved=true;});syncPose();};
let syncingPatchParameters=false;const gtNeighborhoodOverrides=new Map();
for(const [index,viewer]of fragmentViewers.entries())for(const eventName of ['input','change'])viewer.panel.addEventListener(eventName,event=>{
 if(syncingPatchParameters)return;const source=event.target,key=source.dataset.control??source.id;
 if(key==='fitAutomatic'){const target=fragmentViewers[1-index].panel.querySelector('[data-control="fitAutomatic"],#fitAutomatic');if(target&&target.checked!==source.checked){syncingPatchParameters=true;try{target.checked=source.checked;target.dispatchEvent(new Event('change',{bubbles:true}));}finally{syncingPatchParameters=false;}}return;}
 if(key!=='fitNeighborhood'&&key!=='patchWidth')return;
 const value=Number(source.value),minimum=key==='fitNeighborhood'?3:1;if(source.value===''||!Number.isInteger(value)||value<minimum)return;
 if(key==='fitNeighborhood')for(const fragment of fragmentViewers){const entry=fragment.parameters().source;if(entry)gtNeighborhoodOverrides.set(entry.file,source.value);}
 const target=fragmentViewers[1-index].panel.querySelector(`[data-control="${key}"],#${key}`);if(!target||target.value===source.value)return;
 syncingPatchParameters=true;try{target.value=source.value;target.dispatchEvent(new Event('input',{bubbles:true}));}finally{syncingPatchParameters=false;}
});
window.addEventListener('tabula-z-selection',e=>{if(window.tabulaRestoringParameters)return;const {index,intervals}=e.detail;fragmentViewers[1-index].setZIntervals(intervals);});
window.tabulaAutomaticCircleLength=()=>pairCircleScale(fragmentViewers.map(v=>v.snapshot()));
window.tabulaFragments=()=>fragmentViewers.map((v,i)=>({...v.snapshot(),autoCircleLength:v.snapshot().autoCircle?window.tabulaAutomaticCircleLength():null,position:fragmentGroups[i].position.toArray(),rotationZ:fragmentGroups[i].rotation.z,rotationX:fragmentGroups[i].rotation.x,rotation:fragmentGroups[i].rotation.toArray()}));
const sessionBar=document.createElement('div');sessionBar.className='row';sessionBar.innerHTML='<button id="saveWorkshop">Sauvegarder les paramètres</button><button id="loadWorkshop">Charger les paramètres</button><input id="workshopFile" type="file" accept=".json,application/json" hidden><p id="workshopFileStatus" class="note" role="status"></p><details><summary>Aperçu du fichier de paramètres</summary><pre id="parameterJSON" style="max-height:160px;overflow:auto;white-space:pre-wrap;font-size:11px"></pre></details>';document.getElementById('parametersPanel').prepend(sessionBar);
function workshopSnapshot(){
 return {format:'tabula-workshop',version:1,fragments:fragmentViewers.map(v=>v.parameters()),
  positions:fragmentGroups.map(g=>({position:g.position.toArray(),rotation:g.rotation.toArray()})),activeFragment,
  preferences:readSetting('tabula-display',defaultPrefs),layout:readSetting('tabula-layout',defaultLayout),camera:cameraState(camera,controls)};
}
async function restoreWorkshop(data,{session=false}={}){
 if(data?.format!=='tabula-workshop'||data.version!==1||!Array.isArray(data.fragments)||data.fragments.length!==2)
  throw Error('Fichier de paramètres incompatible.');
 if(session)await Promise.all(fragmentViewers.map((v,i)=>v.checkSessionSource(data.fragments[i]?.source)));
 window.tabulaRestoringParameters=true;syncingPatchParameters=true;
 try{
  for(let i=0;i<2;i++)await fragmentViewers[i].applyParameters(data.fragments[i],{clearMissing:session});
  document.getElementById('optionsFrame').removeAttribute('src');
  if(data.preferences)localStorage.setItem('tabula-display',JSON.stringify({...defaultPrefs,...data.preferences}));
  if(data.layout&&validLayout(data.layout))localStorage.setItem('tabula-layout',JSON.stringify(data.layout));
  await applySettings();
  data.positions?.forEach((pose,i)=>{
   if(pose.position?.length===3&&pose.position.every(Number.isFinite)){
    fragmentGroups[i].position.fromArray(pose.position);fragmentGroups[i].userData.moved=true;
   }
   if(pose.rotation?.length===4)fragmentGroups[i].rotation.fromArray(pose.rotation);
  });
  restoreCamera(data.camera,camera,controls);activateFragment(data.activeFragment===1?1:0);
  if(session){
   fragmentViewers.forEach((v,i)=>v.restoreSession(data.analysis?.[i]));
   document.getElementById('sizeLabel').textContent=fragmentViewers.map((v,i)=>{
    fragmentNames[i]=v.snapshot().state?.entry.name??'';
    return fragmentNames[i]?`Fragment ${i+1} : ${fragmentNames[i]}`:'';
   }).filter(Boolean).join(' · ');
  }
 }finally{window.tabulaRestoringParameters=false;syncingPatchParameters=false;}
}
document.getElementById('saveWorkshop').onclick=()=>{
 const data=workshopSnapshot(),text=JSON.stringify(data,null,2);
 document.getElementById('parameterJSON').textContent=text;
 document.getElementById('workshopFileStatus').textContent='Fichier de paramètres prêt : tabula-parametres.json';
 const url=URL.createObjectURL(new Blob([text],{type:'application/json'})),link=document.createElement('a');
 link.href=url;link.download='tabula-parametres.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
document.getElementById('loadWorkshop').onclick=()=>document.getElementById('workshopFile').click();
document.getElementById('workshopFile').onchange=async event=>{
 const file=event.target.files[0];if(!file)return;
 const status=document.getElementById('workshopFileStatus');status.textContent='Chargement des paramètres…';
 try{await restoreWorkshop(JSON.parse(await file.text()));status.textContent='Paramètres chargés. Relancez les ajustements des cercles.';}
 catch(error){status.textContent=error.message;}
 finally{event.target.value='';}
};
const compareOpen=document.getElementById('compareOpen');
const comparisonWindow=document.getElementById('comparisonWindow');
const comparisonFrame=document.getElementById('comparisonFrame');
function focusComparison(){
 if(comparisonWindow.hidden)return;
 const back=comparisonFrame.contentDocument?.getElementById('returnWorkshop');
 (back??comparisonFrame).focus({preventScroll:true});
}
comparisonFrame.addEventListener('load',focusComparison);
compareOpen.onclick=()=>{
 workshop.hidden=true;
 comparisonWindow.hidden=false;
 if(!comparisonFrame.hasAttribute('src'))comparisonFrame.src='compare.html';
 focusComparison();
};
window.closeTabulaComparison=()=>{
 comparisonWindow.hidden=true;
 workshop.hidden=false;
 compareOpen.focus({preventScroll:true});
};

const crossOpen=document.createElement('button');
crossOpen.id='crossOpen';
crossOpen.textContent='Correspondances croisées';
crossOpen.setAttribute('aria-controls','crossWindow');
document.querySelector('.header-actions').prepend(crossOpen);
const crossWindow=document.createElement('div'),crossFrame=document.createElement('iframe');
crossWindow.id='crossWindow';
crossWindow.className='internal-fullscreen';
crossWindow.hidden=true;
crossFrame.title='Correspondances croisées';
crossWindow.append(crossFrame);
workshop.after(crossWindow);
crossFrame.addEventListener('load',()=>crossFrame.contentDocument?.getElementById('crossSettingsOpen')?.focus());
crossOpen.onclick=()=>{
 workshop.hidden=true;
 crossWindow.hidden=false;
 if(!crossFrame.hasAttribute('src'))crossFrame.src='cross.html';
 else crossFrame.contentDocument?.getElementById('crossReturn')?.focus();
};
window.closeTabulaCross=()=>{
 crossWindow.hidden=true;
 workshop.hidden=false;
 crossOpen.focus({preventScroll:true});
};
window.tabulaCrossDefaults=()=>comparisonFrame.contentWindow?.tabulaCrossDefaults?.();
window.tabulaCrossCatalog=()=>fragmentViewers.flatMap(viewer=>viewer.catalogEntries());


const sessionFile=document.getElementById('sessionFile');
let sessionBusy=false;
function reportSession(message){
 document.getElementById('sessionStatus').textContent=message;
 const compareStatus=comparisonFrame.contentDocument?.getElementById('comparisonSessionStatus');
 if(compareStatus)compareStatus.textContent=message;
}
function setSessionBusy(value){
 sessionBusy=value;
 workshop.querySelector('main').inert=value;
 const compareMain=comparisonFrame.contentDocument?.querySelector('main');
 if(compareMain)compareMain.inert=value;
 for(const [doc,ids] of [[document,['saveSession','loadSession']],
  [comparisonFrame.contentDocument,['saveComparisonSession','loadComparisonSession']]]){
  for(const id of ids){const button=doc?.getElementById(id);if(button)button.disabled=value;}
 }
}
async function comparisonForSession(){
 const loaded=comparisonFrame.contentWindow?.tabulaComparisonSession;if(loaded)return loaded;
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{comparisonFrame.removeEventListener('load',ready);reject(Error('La fenêtre Correspondances ne répond pas.'));},15000);
  function ready(){clearTimeout(timer);resolve();}
  comparisonFrame.addEventListener('load',ready,{once:true});
  if(!comparisonFrame.hasAttribute('src'))comparisonFrame.src='compare.html';
 });
 const bridge=comparisonFrame.contentWindow?.tabulaComparisonSession;
 if(!bridge)throw Error('La fenêtre Correspondances ne peut pas être restaurée.');
 return bridge;
}
window.tabulaSaveSession=async()=>{
 if(sessionBusy)return;
 setSessionBusy(true);
 try{
  const state={workshop:{...workshopSnapshot(),analysis:fragmentViewers.map(v=>v.sessionSnapshot())},
   comparison:comparisonFrame.contentWindow?.tabulaComparisonSession?.snapshot()??null,
   activeView:comparisonWindow.hidden?'workshop':'comparison'};
  reportSession('Choisissez où sauvegarder la session…');
  await saveSessionFile(state,{progress:bytes=>reportSession(`Sauvegarde de la session · ${(bytes/1048576).toFixed(1)} Mio écrits`)});
  reportSession('Session sauvegardée.');
 }catch(error){reportSession(error.name==='AbortError'?'Sauvegarde annulée.':error.message);}
 finally{setSessionBusy(false);}
};
async function restoreSessionFile(file){
 reportSession('Chargement de la session, veuillez patienter…');
 const state=await loadSessionFile(file,{progress:(bytes,total)=>reportSession(`Chargement de la session · ${(100*bytes/Math.max(1,total)).toFixed(0)} %`)});
 reportSession('Réouverture des nuages source…');
 await restoreWorkshop(state.workshop,{session:true});
 let missingGT=false;
 if(state.comparison||comparisonFrame.contentWindow?.tabulaComparisonSession){
  const bridge=await comparisonForSession();
  const inputs=state.comparison?.workshopFragments;
  const separate=inputs&&JSON.stringify(inputs)!==JSON.stringify(state.workshop.fragments);
  if(separate)await restoreWorkshop({...state.workshop,fragments:inputs,analysis:null},{session:true});
  if(state.activeView==='comparison'){workshop.hidden=true;comparisonWindow.hidden=false;}
  try{({missingGT}=await bridge.restore(state.comparison,reportSession));}
  finally{if(separate)await restoreWorkshop(state.workshop,{session:true});}
 }
 if(state.activeView==='comparison'){workshop.hidden=true;comparisonWindow.hidden=false;focusComparison();}
 else{comparisonWindow.hidden=true;workshop.hidden=false;}
 reportSession(missingGT?'Session reprise · fichier source GT à rattacher.':'Session reprise.');
}
window.tabulaLoadSession=async()=>{
 if(sessionBusy)return;
 setSessionBusy(true);
 try{
  const file=await chooseNativeGTFile();
  if(file?.cancelled)return;
  if(file)await restoreSessionFile(file);
  else sessionFile.click();
 }catch(error){reportSession(error.message);}
 finally{setSessionBusy(false);}
};
sessionFile.onchange=async()=>{
 const file=sessionFile.files?.[0];if(!file||sessionBusy)return;
 setSessionBusy(true);
 try{await restoreSessionFile(file);}
 catch(error){reportSession(error.message);}
 finally{sessionFile.value='';setSessionBusy(false);}
};
document.getElementById('saveSession').onclick=window.tabulaSaveSession;
document.getElementById('loadSession').onclick=window.tabulaLoadSession;

const perspective=new THREE.Vector3(1,-1,2).normalize();
document.getElementById('face').onclick=()=>{let d=camera.position.distanceTo(controls.target);camera.position.copy(controls.target).add(new THREE.Vector3(0,0,d));camera.up.set(0,1,0);controls.update();};
document.getElementById('perspective').onclick=()=>{let d=camera.position.distanceTo(controls.target);camera.up.set(0,0,1);camera.position.copy(controls.target).addScaledVector(perspective,d);controls.update();};
document.getElementById('capture').onclick=()=>{renderer.render(scene,camera);renderer.domElement.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='tabula-coupes.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});};

for(const [id,direction,up] of [['viewXZ',[0,-1,0],[0,0,1]],['viewYZ',[1,0,0],[0,0,1]]])document.getElementById(id).onclick=()=>{const d=camera.position.distanceTo(controls.target);camera.up.set(...up);camera.position.copy(controls.target).addScaledVector(new THREE.Vector3(...direction),d);controls.update();};
function fitFragments(){const bounds=new THREE.Box3();for(const g of fragmentGroups){g.updateWorldMatrix(true,true);const cloud=g.children.find(child=>child.userData.cloud);if(cloud)bounds.union(new THREE.Box3().setFromObject(cloud));}if(bounds.isEmpty())return;const center=bounds.getCenter(new THREE.Vector3()),extent=bounds.getSize(new THREE.Vector3()).length(),d=extent/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov)/2))*1.2/Math.min(camera.aspect,1);guides.update([bounds.min.toArray(),bounds.max.toArray()],[0,0,0]);controls.target.copy(center);camera.up.set(0,0,1);camera.position.copy(center).addScaledVector(perspective,d);camera.far=Math.max(camera.far,d*10);controls.maxDistance=Math.max(controls.maxDistance,d*10);camera.updateProjectionMatrix();controls.update();}document.getElementById('fitScene').onclick=fitFragments;
const $=id=>document.getElementById(id);
function applySettings(){
 const prefs=readSetting('tabula-display',defaultPrefs);scene.background.set(prefs.background);
 const color=parseInt(prefs.panelColor.slice(1),16);$('parametersPanel').style.background=`rgba(${color>>16},${(color>>8)&255},${color&255},${prefs.panelOpacity})`;
 $('parametersPanel').style.setProperty('--panel-font',prefs.panelFont+'px');
 $('parametersPanel').hidden=!prefs.showSidebar;
 document.querySelectorAll('.view-label,.view-bottom').forEach(el=>el.hidden=!prefs.showLabels);
 let layout=readSetting('tabula-layout',defaultLayout);if(!validLayout(layout))layout=defaultLayout;
 for(const [id,b]of Object.entries(layout)){const el=$(id);el.style.gridColumn=`${b.x+1} / span ${b.w}`;el.style.gridRow=`${b.y+1} / span ${b.h}`;}
 if(!prefs.showSidebar){$('scenePanel').style.gridColumn='1 / -1';$('scenePanel').style.gridRow='1 / -1';}
 guides.setPreferences(prefs);return Promise.all(fragmentViewers.map(v=>v.setPreferences(prefs)));
}
function closeOptions(){$('internalOptions').close();applySettings();$('headerOptions').focus();}
let optionsPopup=null;$('headerOptions').onclick=()=>{if(optionsPopup&&!optionsPopup.closed){optionsPopup.focus();optionsPopup.webkit?.messageHandlers?.windowControl?.postMessage({op:'show'});}else optionsPopup=window.open('options.html','tabula-options','width=900,height=900');};
$('internalOptions').addEventListener('cancel',e=>{e.preventDefault();closeOptions();});
window.addEventListener('message',e=>{if(e.origin===location.origin&&e.source===$('optionsFrame').contentWindow&&e.data==='tabula-close-options')closeOptions();});
window.addEventListener('storage',e=>{if(['tabula-display','tabula-layout'].includes(e.key))applySettings();});
window.addEventListener('tabula-preferences',applySettings);
applySettings();

window.tabulaPrepareGTPair=async (entries,restored=null)=>{const settings=Array.isArray(restored)&&restored.length===2?restored.map((saved,i)=>({...structuredClone(saved),source:entries[i]})):parametersForGTPair(fragmentViewers[activeFragment].parameters(),entries,gtNeighborhoodOverrides);window.tabulaRestoringParameters=true;syncingPatchParameters=true;try{for(let i=0;i<2;i++)await fragmentViewers[i].applyParameters(settings[i]);}finally{window.tabulaRestoringParameters=false;syncingPatchParameters=false;}alignGTPairZ(fragmentViewers.map(v=>v.snapshot()),fragmentGroups);syncPose();fitFragments();};

window.tabulaWorkshopParameters=()=>fragmentViewers.map(v=>v.parameters());

enhanceInterface('workshop');
