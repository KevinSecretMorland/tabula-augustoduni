import {saveCrossSession,loadCrossSession,restoreCrossMatrix,crossGTReference,sameCrossGT,crossSessionFrame} from './cross-session.js?v=source-z';
import {progressPercent,remainingTime} from './calculation-progress.js';
import {crossCatalog,crossPairIndex,crossPairJobs,createCrossEngine} from './cross-analysis.js?v=source-z';
import {createCrossScene,patchColors} from './cross-scene.js';
import {loadImported} from './cloud-import.js';
import {parseResolutions} from './circle-analysis.js';
import {complementarityMethods} from './correspondence-analysis.js';
import {metricNames} from './mixed-distances.js';
import {metricHelp} from './metric-menu.js';
import {zoneOrderNames} from './neighborhood-order.js';
import {defaultZonePriorities,defaultZoneWeights,normalizeZoneWeights,zoneCriteria} from './zone-priorities.js';
import {loadZoneWeightPreset} from './zone-weight-preset.js';
import {chooseNativeGTFile,readGTJSON} from './gt-file-read.js';
import {parseGTCollection} from './gt-import.js';
import {bankStatistics} from './gt-bank-learning.js';
import {releaseNativeDistances} from './native-distances.js';
import {externalizeDialog} from './detached-dialog.js';

const elements=new Map([...document.querySelectorAll('[id]')].map(el=>[el.id,el]));
const $=id=>elements.get(id);
const home=window.parent;
const fmt=value=>value.toLocaleString('fr-FR');
const scoreText=value=>value.toLocaleString('fr-FR',{minimumFractionDigits:1,maximumFractionDigits:1});
const form=$('crossSettingsForm'),field=name=>form.elements.namedItem(name);
const number=name=>field(name).valueAsNumber,checked=name=>field(name).checked;
const metricFields=['metricLocal','metricPatch','metricNormals'];
const weightsFields=defaultZonePriorities.map(key=>'weight-'+key);
const prioritiesFields=defaultZonePriorities.map((_,i)=>'priority-'+i);
const status=$('crossStatus'),matrix=$('crossMatrix'),body=$('crossMatrixBody');
const cellSize={w:94,h:32,head:220},batchSize=150;
let builtins=[],catalog=[],catalogOrder=[],order=[],scores=new Float64Array(),pairCodes=new Uint8Array(),overlapThresholds=new Uint8Array();
let rowBest=new Float64Array(), ranked=[],rankPosition=0,completed=0,measured=0,missing=0,failed=0;
let scene=null,settings=null,runFrame=null,runZoneStraightness=2,runFields=null,bank=[],runBank=[],bankRef=null,runGTRef=null,activeMs=0;
let bankLoading=false,weightsFileLoading=false,stateFileBusy=false,catalogReady=false;
let working=null,detailsJob=null,selected=null,detail=null,selectedPatch=null,paintPending=false,paintRank=false;
const errors=new Map();
const orderByScore=()=>$('crossOrder').value==='descending';
const busy=()=>!!working;

function options(el,values){
 for(const [value,label] of Object.entries(values))el.add(new Option(label,value));
}
function configField(group,name,label,type){
 const row=document.createElement('label'),input=document.createElement(type==='number'?'input':'select');
 row.textContent=label;input.name=name;
 if(type==='number'){
  input.type='number';input.min=0;input.max=100;input.step='any';input.required=true;
 }else options(input,zoneCriteria);
 row.append(input);group.append(row);return input;
}
options(field('method'),Object.fromEntries(Object.entries(complementarityMethods).map(([key,method])=>[key,method.label])));
options(field('order'),{...zoneOrderNames,weighted:'Note pondérée décroissante',priority:'Hiérarchie des priorités'});
for(const [i,key] of defaultZonePriorities.entries()){
 configField($('crossWeights'),weightsFields[i],zoneCriteria[key],'number').value=defaultZoneWeights[i];
 configField($('crossPriorities').lastElementChild,prioritiesFields[i],`Priorité ${i+1}`,'select').value=key;
}
for(const [i,name] of metricFields.entries()){
 options(field(name),metricNames);
 field(name).value=['rms','mahalanobis','robust'][i];
}
function updateMetricHelp(){
 for(const [i,name] of metricFields.entries()){
  const select=field(name),help=metricHelp(select.value,i);
  select.title=[help.description,help.warning].filter(Boolean).join(' ');
 }
}

function refreshFields(){
 updateMetricHelp();
 for(const name of metricFields)field(name).disabled=field('method').value!=='mixed';
 for(const name of ['excludeGT','neighbors','gpu'])field(name).disabled=!checked('useGT');
 $('crossPriorities').hidden=field('order').value!=='priority';
}
form.addEventListener('change',()=>{$('crossSettingsError').textContent='';refreshFields();});
form.addEventListener('submit',event=>event.preventDefault());

const namedFields=[...form.elements].filter(input=>input.name);
function readFields(){
 return Object.fromEntries(namedFields.map(input=>[input.name,input.type==='checkbox'?input.checked:input.value]));
}
function setFields(values){
 for(const input of namedFields){
  if(!Object.hasOwn(values,input.name))continue;
  if(input.type==='checkbox')input.checked=values[input.name];
  else input.value=values[input.name];
 }
 refreshFields();
}

function loadDefaults(){
 const workshop=home.tabulaWorkshopParameters?.()[0], source=workshop?.fields??{};
 const other=home.tabulaCrossDefaults?.()??{};
 const current={
  ...other,autoCircle:source.fitAutomatic,
  neighborhood:source.fitNeighborhood,stride:source.fitStride,resolutions:source.fitResolutions,
  width:source.patchWidth,gap:source.cloudGap,pointSize:source.cloudSize
 };
 for(const [name,value] of Object.entries(current)){
  const input=field(name);
  if(!input||value===undefined)continue;
  if(input.type==='checkbox')input.checked=Boolean(value);
  else if(input.tagName!=='SELECT'||[...input.options].some(option=>option.value===String(value)))input.value=value;
 }
 refreshFields();
}
loadDefaults();
for(const [dialog,title,close] of [
 ['crossSettings','Paramètres · Correspondances croisées','crossSettingsClose'],
 ['crossPatchDialog','Patchs source et cible · Correspondances croisées','crossPatchClose']
]){
 const panel=$(dialog);
 externalizeDialog(panel,{title});
 $(close).onclick=()=>panel.close();
}
$('crossSettingsOpen').onclick=()=>$('crossSettings').showModal();
$('crossShowPatches').onclick=()=>$('crossPatchDialog').showModal();
$('crossReturn').onclick=()=>{
 for(const id of ['crossSettings','crossPatchDialog'])if($(id).open)$(id).close();
 home.closeTabulaCross?.();
};
$('crossFrame').onclick=()=>scene?.frame();

const canResume=()=>Boolean(settings&&completed<scores.length);
const gtAvailable=()=>!settings?.match.useGT||Boolean(runBank.length);
function updateControls(){
 const locked=busy()||bankLoading||weightsFileLoading||stateFileBusy;
 $('crossStart').disabled=!catalogReady||catalog.length<2||locked;
 $('crossCancel').disabled=!working||Boolean(working.stop);
 $('crossPause').textContent=working||!canResume()?'Mettre en pause':'Reprendre';
 $('crossPause').disabled=working?Boolean(working.stop):locked||!canResume();
 $('crossSave').disabled=locked||!settings;
 $('crossLoad').disabled=!catalogReady||locked;
 $('crossSettingsOpen').disabled=busy()||stateFileBusy;
}
async function loadBank(file,{reattaching=false}={}){
 if(!file||file.cancelled)return false;
 bankLoading=true;updateControls();
 const summary=$('crossGTStatus'),reference=crossGTReference(file);
 summary.textContent='Chargement de la GT en cours, veuillez patienter…';
 $('crossGTLoad').disabled=$('crossGTClear').disabled=true;
 try{
  if(reattaching&&!sameCrossGT(reference,runGTRef))throw Error('La base GT ne correspond pas au calcul sauvegardé.');
  const data=await readGTJSON(file,(done,total)=>{
   const text=`Chargement de la GT · ${(100*done/Math.max(1,total)).toFixed(1)} %`;
   summary.textContent=text;
   if(reattaching)syncProgress(text);
  },'bank');
  const imported=parseGTCollection(data),stats=bankStatistics(imported);
  const usable=Boolean(stats.positive&&stats.negative&&!stats.withoutFeatures);
  bank=imported;bankRef=reference;
  field('useGT').checked=usable;
  const matchesRun=usable&&sameCrossGT(reference,runGTRef);
  if(matchesRun){
   runBank=imported;runGTRef=reference;
   if(!reattaching&&settings)syncProgress('Base GT rattachée · reprise disponible');
  }
  summary.textContent=`${file.name} · ${fmt(stats.pairs)} paires GT · ${fmt(stats.positive)} exemples positifs · ${fmt(stats.negative)} négatifs`+
   (stats.withoutFeatures?` · ${stats.withoutFeatures} GT sans caractéristiques.`:'.');
  if(settings?.match.useGT&&!gtAvailable())summary.textContent+=` Base attendue pour la reprise : ${runGTRef.name}.`;
  return matchesRun;
 }catch(error){summary.textContent=error.message;return false;}
 finally{
  await file.close?.().catch(()=>{});
  bankLoading=false;$('crossGTLoad').disabled=false;$('crossGTClear').disabled=!bank.length;
  updateControls();refreshFields();
 }
}
$('crossGTLoad').onclick=async()=>{
 if(bankLoading||busy())return;
 if(!window.webkit?.messageHandlers?.gtFileStream){$('crossGTFile').click();return;}
 $('crossGTLoad').disabled=true;
 try{await loadBank(await chooseNativeGTFile());}
 catch(error){$('crossGTStatus').textContent=error.message;}
 finally{$('crossGTLoad').disabled=false;}
};
$('crossGTFile').onchange=event=>{
 const file=event.target.files[0];event.target.value='';
 void loadBank(file);
};
$('crossGTClear').onclick=()=>{
 bank=[];bankRef=null;field('useGT').checked=false;$('crossGTClear').disabled=true;
 $('crossGTStatus').textContent='Aucune base GT chargée.';refreshFields();
};
$('crossWeightsLoad').onclick=()=>$('crossWeightsFile').click();
$('crossWeightsFile').onchange=async event=>{
 const file=event.target.files[0];event.target.value='';
 if(!file)return;
 weightsFileLoading=true;updateControls();
 try{
  const preset=await loadZoneWeightPreset(file);
  defaultZonePriorities.forEach((key,i)=>field(weightsFields[i]).value=preset.weights[key]);
  field('order').value='weighted';
  $('crossWeightsStatus').textContent=`${file.name} · poids appliqués au classement des zones.`;
  refreshFields();
 }catch(error){$('crossWeightsStatus').textContent=error.message;}
 finally{weightsFileLoading=false;updateControls();}
};
$('crossWeightsClear').onclick=()=>{
 weightsFields.forEach((name,i)=>field(name).value=defaultZoneWeights[i]);
 $('crossWeightsStatus').textContent='Poids par défaut rétablis.';
};

function configuration({checkBank=true}={}){
 if(!(checkBank?form.reportValidity():form.checkValidity()))throw Error('Vérifiez les champs signalés.');
 const weights=['useLocal','usePatch','useNormals'].map(name=>Number(checked(name)));
 if(!weights.some(Boolean))throw Error('Sélectionnez au moins une caractéristique.');
 const zoneWeights=weightsFields.map(number),priorities=prioritiesFields.map(name=>field(name).value);
 normalizeZoneWeights(zoneWeights);
 if(field('order').value==='priority'&&new Set(priorities).size!==priorities.length)throw Error('Attribuez un critère différent à chaque priorité.');
 if(checkBank&&checked('useGT')){
  const stats=bankStatistics(bank);
  if(stats.withoutFeatures||!stats.positive||!stats.negative)
   throw Error('Chargez une GT enrichie contenant les deux classes ou décochez le classifieur GT.');
 }
 return {
  workshop:{autoCircle:checked('autoCircle'),neighborhood:number('neighborhood'),
   width:number('width'),stride:number('stride'),resolutions:parseResolutions(field('resolutions').value),gap:number('gap'),pointSize:number('pointSize')},
  match:{method:field('method').value,weights,familyMethods:metricFields.map(name=>field(name).value),
   candidates:number('candidates'),minBend:number('minBend'),minLocal:number('minLocal'),minPatch:number('minPatch'),
   useGT:checked('useGT'),excludeGT:checked('excludeGT'),neighbors:number('neighbors'),gpu:checked('gpu')},
  coherence:{minQuality:number('minQuality')/100,minSize:number('minSize'),tolerance:number('tolerance'),order:field('order').value,
   group:checked('group'),zones:number('zones'),patchPairs:number('patchPairs'),weights:zoneWeights,priorities}
 };
}
async function fetchRaw(entry){
 if(entry.imported)return loadImported(entry.file);
 const response=await fetch('clouds/'+encodeURIComponent(entry.file));
 if(!response.ok)throw Error('Fichier source inaccessible.');
 return new Float64Array(await response.arrayBuffer());
}

function allCatalogEntries(){
 return [...new Map([...builtins,...(home.tabulaCrossCatalog?.()??[])].map(entry=>[entry.file,entry])).values()];
}
function availableCatalog(){return crossCatalog(allCatalogEntries());}
function setCatalog(){
 catalog=availableCatalog();
 catalogOrder=catalog.map((_,i)=>i);
}
function resetResults(){
 const n=catalog.length,total=n*(n-1)/2;
 activeMs=0;
 scores=new Float64Array(total).fill(NaN);pairCodes=new Uint8Array(total);overlapThresholds=new Uint8Array(total);
 rowBest=new Float64Array(n).fill(-Infinity);order=catalogOrder;
 ranked=[];rankPosition=0;completed=measured=missing=failed=0;errors.clear();
 selected=detail=selectedPatch=null;
 scene?.clear();
 $('crossSceneStatus').textContent='Sélectionnez un score dans le tableau.';
 $('crossFrame').disabled=$('crossShowPatches').disabled=true;
 if($('crossPatchDialog').open)$('crossPatchDialog').close();
 body.style.width=(cellSize.head+n*cellSize.w)+'px';
 body.style.height=((n+1)*cellSize.h)+'px';
 matrix.scrollTo(0,0);
 $('crossProgress').max=Math.max(1,total);$('crossProgress').value=0;
 $('crossProgressSummary').textContent='';
 queuePaint(true);
}
function shade(value){return `hsl(${Math.round(value*1.35)} 52% 30%)`;}
function cell(label,x,y,classes,click=null,title=label){
 const node=document.createElement(click?'button':'div');
 node.className='cross-cell '+classes;
 node.style.left=x+'px';node.style.top=y+'px';node.textContent=label;node.title=title;
 if(click){node.type='button';node.onclick=click;}
 return node;
}
function paintMatrix(){
 const {w,h,head}=cellSize,left=matrix.scrollLeft,top=matrix.scrollTop,n=order.length;
 if(!matrix.clientWidth||!matrix.clientHeight)return;
 const firstCol=Math.max(0,Math.floor(left/w)),firstRow=Math.max(0,Math.floor(top/h));
 const endCol=Math.min(n,firstCol+Math.ceil(matrix.clientWidth/w)+1),endRow=Math.min(n,firstRow+Math.ceil(matrix.clientHeight/h)+1);
 const nodes=[],active=document.activeElement?.dataset?.pair;
 for(let i=firstRow;i<endRow;i++){
  const a=order[i],entry=catalog[a],y=(i+1)*h;
  nodes.push(cell(entry.shortName,left,y,'cross-axis cross-source',null,entry.name));
  for(let j=firstCol;j<endCol;j++){
   const b=order[j],index=crossPairIndex(a,b),value=scores[index],x=head+j*w;
   if(a===b||!Number.isFinite(value)){
    const title=a===b?'Même fragment':pairCodes[index]===2?(errors.get(index)??'Calcul impossible pour cette paire'):pairCodes[index]===1?'Placement indéterminé':'En attente';
    nodes.push(cell('—',x,y,'cross-empty',null,title));continue;
   }
   const label=scoreText(value),title=`${entry.shortName} ↔ ${catalog[b].shortName} · ${label} / 100`;
   const button=cell(label,x,y,selected?.index===index?'cross-selected':'',()=>selectPair(a,b),title);
   button.style.background=shade(value);
   button.setAttribute('aria-label',title);button.dataset.pair=a+'|'+b;nodes.push(button);
  }
 }
 for(let j=firstCol;j<endCol;j++){
  const entry=catalog[order[j]];
  nodes.push(cell(entry.shortName,head+j*w,top,'cross-axis',null,entry.name));
 }
 nodes.push(cell('Source  ↓   /   Cible  →',left,top,'cross-axis cross-source cross-corner'));
 body.replaceChildren(...nodes);
 if(active)body.querySelector(`[data-pair="${active}"]`)?.focus({preventScroll:true});
}
function queuePaint(rebuildRank=false){
 paintRank||=rebuildRank;
 if(paintPending)return;
 paintPending=true;
 requestAnimationFrame(()=>{
  paintPending=false;
  if(paintRank){paintRank=false;rebuildRanking();}
  paintMatrix();
 });
}
function rebuildRanking(){
 const descending=orderByScore();
 order=descending?catalogOrder.slice().sort((a,b)=>rowBest[b]-rowBest[a]||a-b):catalogOrder;
 if(descending){
  ranked=[];
  for(let b=1;b<catalog.length;b++)for(let a=0;a<b;a++){
   const index=crossPairIndex(a,b);
   if(Number.isFinite(scores[index]))ranked.push(index);
  }
  ranked.sort((a,b)=>scores[b]-scores[a]||a-b);
  rankPosition=Math.min(rankPosition,Math.max(0,ranked.length-1));
 }
 showRank();
}
function decode(index){
 const b=Math.floor((1+Math.sqrt(1+8*index))/2);
 return [index-b*(b-1)/2,b];
}
function showRank(){
 $('crossRankbar').hidden=!orderByScore();
 if(!orderByScore())return;
 const start=Math.floor(rankPosition/batchSize)*batchSize,end=Math.min(ranked.length,start+batchSize),selector=$('crossRank');
 selector.replaceChildren(...ranked.slice(start,end).map((index,i)=>{
  const [a,b]=decode(index);
  return new Option(`${fmt(start+i+1)}. ${catalog[a].shortName} ↔ ${catalog[b].shortName} · ${scoreText(scores[index])}`,start+i);
 }));
 selector.value=String(rankPosition);
 $('crossRankCount').textContent=ranked.length?`${fmt(rankPosition+1)} / ${fmt(ranked.length)} · Entrée pour afficher`:'Aucun score calculé';
 $('crossRankPrevious').disabled=rankPosition<1;
 $('crossRankNext').disabled=rankPosition+1>=ranked.length;
}
function chooseRank(position){
 if(!ranked.length)return;
 rankPosition=position;showRank();
 const [a,b]=decode(ranked[position]),{w,h,head}=cellSize;
 matrix.scrollTo(Math.max(0,order.indexOf(b)*w-(matrix.clientWidth-head-w)/2),
  Math.max(0,order.indexOf(a)*h-(matrix.clientHeight-2*h)/2));
 selectPair(a,b);
}
$('crossRankPrevious').onclick=()=>chooseRank(rankPosition-1);
$('crossRankNext').onclick=()=>chooseRank(rankPosition+1);
$('crossRank').onchange=event=>chooseRank(Number(event.target.value));
$('crossRank').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();chooseRank(rankPosition);}};
$('crossOrder').onchange=()=>{rankPosition=0;matrix.scrollTo(0,0);queuePaint(true);};
matrix.addEventListener('scroll',()=>queuePaint());
new ResizeObserver(()=>queuePaint()).observe(matrix);

function syncProgress(stage=''){
 const summary=$('crossProgressSummary');
 const eta=working&&!working.stop?remainingTime(completed,scores.length,activeMs+performance.now()-working.started):null;
 summary.textContent=progressPercent(completed,scores.length)+
  (eta?' · temps restant ≈ '+eta:working&&!working.stop?' · estimation en cours…':'');
 const total=scores.length;
 $('crossProgress').value=completed;
 status.textContent=`${fmt(completed)} / ${fmt(total)} paires · ${fmt(measured)} scores · ${fmt(missing)} indéterminées · ${fmt(failed)} en erreur${stage?' · '+stage:''}`;
 status.title=status.textContent;
}
let runEngine=null;
async function runComparisons(){
 if(busy()||!canResume()||!gtAvailable())return;
 const task={stop:null,started:performance.now()},cancelled=()=>task.stop!==null;
 working=task;updateControls();
 if(detailsJob){
  detailsJob.cancelled=true;
  await detailsJob.done;
 }
 task.started=performance.now();
 const engine=runEngine??=createCrossEngine(settings,{loadRaw:fetchRaw,bank:runBank,frame:runFrame,zoneStraightnessVersion:runZoneStraightness});
 let lastPaint=0;
 syncProgress('Préparation…');
 try{
  for(const [a,b] of crossPairJobs(catalog.length)){
   if(cancelled())break;
   const index=crossPairIndex(a,b);
   if(pairCodes[index])continue;
   const entries=[catalog[a],catalog[b]],name=entries.map(entry=>entry.shortName).join(' ↔ ');
   const progress=stage=>{
    const now=performance.now();
    if(cancelled()||now-lastPaint<180)return;
    syncProgress(name+' · '+stage);queuePaint();lastPaint=now;
   };
   try{
    const {score,overlapThreshold}=await engine.compare(entries,{progress,cancelled});
    if(cancelled())break;
    pairCodes[index]=1;overlapThresholds[index]=overlapThreshold??0;
    if(Number.isFinite(score)){
     scores[index]=score;measured++;rowBest[a]=Math.max(rowBest[a],score);rowBest[b]=Math.max(rowBest[b],score);
    }else missing++;
   }catch(error){
    if(cancelled())break;
    pairCodes[index]=2;failed++;
    if(errors.size<2048)errors.set(index,error.message);
   }
   completed++;
   if(performance.now()-lastPaint>=180){syncProgress(name);queuePaint();lastPaint=performance.now();}
  }
 }finally{
  activeMs+=Math.max(0,(task.stopAt??performance.now())-task.started);
  if(!detailsJob)await releaseNativeDistances();
  working=null;
  if(task.stop!=='pause')runEngine=null;
  syncProgress(task.stop==='pause'?'En pause · sauvegarde et reprise disponibles':
   task.stop==='cancel'?'Calcul annulé · résultats disponibles':'Calcul terminé');
  updateControls();queuePaint(true);
 }
}
function startRun(next,fields){
 if(busy()||stateFileBusy)return;
 settings=next;runFrame=null;runZoneStraightness=2;runFields=fields;runBank=settings.match.useGT?bank:[];runGTRef=settings.match.useGT?bankRef:null;
 runEngine=null;setCatalog();resetResults();void runComparisons();
}
$('crossStart').onclick=()=>{
 if(busy())return;
 try{
  const next=configuration(),fields=readFields(),dialog=$('crossConfirm'),count=availableCatalog().length,total=count*(count-1)/2;
  if(!total)throw Error('Il faut au moins deux fragments.');
  $('crossConfirmText').textContent=`${fmt(count)} fragments, soit ${fmt(total)} ${total===1?'paire':'paires'} à comparer. Le calcul peut durer longtemps.`+
   (settings?' Le nouveau calcul remplacera les résultats dans cette fenêtre.':'');
  dialog.returnValue='cancel';
  dialog.onclose=()=>{if(dialog.returnValue==='start')startRun(next,fields);};
  dialog.showModal();
 }catch(error){
  $('crossSettingsError').textContent=error.message;
  status.textContent=error.message;
  $('crossSettings').showModal();
 }
};
function requestStop(reason){
 if(!working||working.stop)return;
 working.stop=reason;working.stopAt=performance.now();
 updateControls();syncProgress(reason==='pause'?'Mise en pause…':'Annulation en cours…');
}
$('crossCancel').onclick=()=>requestStop('cancel');
$('crossPause').onclick=()=>{
 if(working){requestStop('pause');return;}
 if(!canResume()||stateFileBusy||bankLoading)return;
 if(gtAvailable()){void runComparisons();return;}
 void resumeWithGT();
};

async function attachSavedGT(){
 if(gtAvailable())return true;
 if(sameCrossGT(bankRef,runGTRef)&&bank.length){runBank=bank;return true;}
 const bridge=window.webkit?.messageHandlers?.gtFileStream;
 if(bridge&&runGTRef?.bookmark){
  try{if(await loadBank(await chooseNativeGTFile(bridge,runGTRef),{reattaching:true}))return true;}
  catch(error){$('crossGTStatus').textContent=error.message;}
 }
 return false;
}
async function resumeWithGT(){
 stateFileBusy=true;updateControls();
 try{
  if(await attachSavedGT()){
   stateFileBusy=false;void runComparisons();
  }else{
   const text=`Chargez « ${runGTRef.name} » dans Paramètres pour reprendre le calcul.`;
   syncProgress(text);$('crossSettingsError').textContent=text;
   $('crossSettings').showModal();
  }
 }finally{stateFileBusy=false;updateControls();}
}

$('crossSave').onclick=async()=>{
 if(busy()||stateFileBusy||!settings)return;
 stateFileBusy=true;updateControls();
 try{
  const state={version:1,settings,coordinateFrame:runFrame,zoneStraightnessVersion:runZoneStraightness,fields:runFields,catalog,scores,pairCodes,overlapThresholds,activeMs,
   errors:[...errors],gt:runGTRef,view:{order:$('crossOrder').value,rankPosition,patchCount:limit(),left:matrix.scrollLeft,top:matrix.scrollTop}};
  const progress=bytes=>syncProgress(`Sauvegarde de l’état · ${(bytes/1048576).toLocaleString('fr-FR',{maximumFractionDigits:1})} Mio`);
  syncProgress('Sauvegarde de l’état…');
  await saveCrossSession(state,{progress});
  syncProgress('État sauvegardé');
 }catch(error){syncProgress(error.name==='AbortError'?'Sauvegarde annulée':error.message);}
 finally{stateFileBusy=false;updateControls();}
};

function applySavedState(state,restored){
 // Validation is synchronous and leaves the live matrix in place on failure.
 const original=readFields(),savedFrame=crossSessionFrame(state);
 try{
  if(namedFields.some(input=>typeof state.fields[input.name]!==(input.type==='checkbox'?'boolean':'string')))
   throw Error('Paramètres du calcul incomplets.');
  setFields(state.fields);
  if(JSON.stringify(configuration({checkBank:false}))!==JSON.stringify(state.settings))
   throw Error('Paramètres du calcul incompatibles.');
  if(state.settings.match.useGT&&(!state.gt||typeof state.gt.name!=='string'||!Number.isSafeInteger(state.gt.size)||state.gt.size<1))
   throw Error('Référence de la base GT manquante.');
 }catch(error){setFields(original);throw error;}
 // Finish a restored matrix using the same filter that produced its stored scores.
 settings=state.settings;runFrame=savedFrame;runZoneStraightness=state.zoneStraightnessVersion===2?2:state.zoneStraightnessVersion===1||state.filterZoneStraightness===true?1:0;runFields=state.fields;runGTRef=state.settings.match.useGT?state.gt:null;
 runBank=sameCrossGT(bankRef,runGTRef)?bank:[];runEngine=null;
 catalog=restored.catalog;catalogOrder=catalog.map((_,i)=>i);
 resetResults();
 ({scores,pairCodes,overlapThresholds,rowBest,completed,measured,missing,failed,activeMs}=restored);
 for(const [id,reason] of restored.errors)errors.set(id,reason);
 const view=state.view??{};
 $('crossOrder').value=view.order==='descending'?'descending':'catalog';
 rankPosition=Number.isSafeInteger(view.rankPosition)?Math.max(0,view.rankPosition):0;
 $('crossPatchCount').value=Number.isInteger(view.patchCount)&&view.patchCount>=1&&view.patchCount<=10?view.patchCount:10;
 rebuildRanking();
 matrix.scrollTo(Math.max(0,Number(view.left)||0),Math.max(0,Number(view.top)||0));
 if(!gtAvailable())$('crossGTStatus').textContent=`Base GT du calcul : ${runGTRef.name}. Rechargez ce fichier si Tabula ne peut pas le rouvrir.`;
 syncProgress(canResume()?'État chargé · reprise disponible':'État chargé · calcul terminé');
 queuePaint();
}
async function loadState(file){
 if(!file||file.cancelled)return;
 stateFileBusy=true;updateControls();
 try{
  const state=await loadCrossSession(file,{progress:(done,total)=>syncProgress(`Chargement de l’état · ${progressPercent(done,total)}`)});
  const restored=restoreCrossMatrix(state,allCatalogEntries());
  if(detailsJob){detailsJob.cancelled=true;await detailsJob.done;}
  applySavedState(state,restored);
 }catch(error){syncProgress(error.message);}
 finally{stateFileBusy=false;updateControls();}
}
$('crossLoad').onclick=async()=>{
 if(busy()||stateFileBusy)return;
 if(!window.webkit?.messageHandlers?.gtFileStream){$('crossStateFile').click();return;}
 stateFileBusy=true;updateControls();
 try{await loadState(await chooseNativeGTFile());}
 catch(error){syncProgress(error.message);}
 finally{stateFileBusy=false;updateControls();}
};
$('crossStateFile').onchange=event=>{
 const file=event.target.files[0];event.target.value='';
 if(!file||busy()||stateFileBusy)return;
 void loadState(file);
};

function limit(){return Math.min(10,Math.max(1,Math.round(Number($('crossPatchCount').value)||10)));}
function renderPatches(){
 if(!detail)return;
 const count=limit(),container=$('crossPatchRows'),doc=container.ownerDocument;
 scene?.highlight(detail,count,selectedPatch);
 const highlight=i=>{
  selectedPatch=i;scene?.highlight(detail,count,i);
  [...container.rows].forEach((row,j)=>row.setAttribute('aria-selected',String(i===j)));
 };
 container.replaceChildren(...detail.rows.slice(0,count).map((item,i)=>{
  const tr=doc.createElement('tr'),a=detail.patchMaps[0].get(item.a),b=detail.patchMaps[1].get(item.b);
  tr.tabIndex=0;tr.setAttribute('aria-selected',String(i===selectedPatch));
  const values=[i+1,a.id+1,a.layer+1,b.id+1,b.layer+1,scoreText(item.score),scoreText(item.values.geometry)+' %'];
  values.forEach((value,j)=>{
   const td=doc.createElement('td');td.textContent=value;
   if(j===0){
    const dot=doc.createElement('span');dot.className='cross-row-dot';dot.style.background='#'+patchColors[i].toString(16);td.prepend(dot);
   }
   tr.append(td);
  });
  tr.onclick=()=>highlight(i);
  tr.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();highlight(i);}};
  return tr;
 }));
}
const countField=$('crossPatchCount');
function applyPatchCount(){
 if(selectedPatch>=limit())selectedPatch=null;
 renderPatches();
}
countField.oninput=()=>{if(countField.value&&countField.validity.valid)applyPatchCount();};
countField.onchange=()=>{countField.value=String(limit());applyPatchCount();};
function selectPair(a,b){
 if(stateFileBusy)return;
 if(!gtAvailable()){
  const text=`Rattachez « ${runGTRef.name} » dans Paramètres pour recalculer les patchs.`;
  syncProgress(text);$('crossSettingsError').textContent=text;
  $('crossSettings').showModal();return;
 }
 const index=crossPairIndex(a,b);
 if(!Number.isFinite(scores[index]))return;
 if(selected?.index===index&&selected.a===a&&selected.b===b&&(detail||detailsJob)){
  $('crossPatchDialog').showModal();return;
 }
 const previous=detailsJob;
 if(previous)previous.cancelled=true;
 selected={a,b,index};detail=null;selectedPatch=null;queuePaint();
 scene?.clear();
 $('crossFrame').disabled=true;$('crossShowPatches').disabled=false;
 $('crossPatchRows').replaceChildren();
 const relation=`${catalog[a].shortName} ↔ ${catalog[b].shortName} · ${scoreText(scores[index])} / 100`;
 const output=$('crossPatchStatus'),caption=$('crossSceneStatus');
 output.textContent=caption.textContent=relation+' · préparation des patchs…';
 $('crossPatchDialog').showModal();
 const task={cancelled:false},cancelled=()=>task.cancelled;
 detailsJob=task;
 task.done=(async()=>{
  try{
   if(previous)await previous.done;
   if(cancelled())return;
   const forward=a<b,entries=forward?[catalog[a],catalog[b]]:[catalog[b],catalog[a]];
   const engine=createCrossEngine(settings,{loadRaw:fetchRaw,bank:runBank,frame:runFrame,zoneStraightnessVersion:runZoneStraightness});
   let last=0;
   function drawScene(models,assembly){
    try{
     scene??=createCrossScene($('crossViewport'));
     scene.show({models,assembly},settings.workshop);$('crossFrame').disabled=false;
    }catch(error){caption.textContent=relation+' · scène 3D indisponible : '+error.message;scene=null;}
   }
   const result=await engine.compare(entries,{details:true,cancelled,previousOverlap:overlapThresholds[index]||null,onModels:models=>{
    if(!cancelled())drawScene(forward?models:models.slice().reverse(),null);
   },progress:stage=>{
    const now=performance.now();if(cancelled()||now-last<210)return;
    output.textContent=caption.textContent=relation+' · '+stage;last=now;
   }});
   if(cancelled())return;
   if(!forward){
    result.models.reverse();result.patchMaps.reverse();
    result.rows=result.rows.map(row=>({...row,a:row.b,b:row.a}));
    for(const item of result.assembly.hypotheses){
     const {rotationZ:angle,translation:[x,y,z]}=item.placement,c=Math.cos(angle),s=Math.sin(angle);
     item.placement={rotationZ:-angle,translation:[-c*x-s*y,s*x-c*y,-z]};
    }
   }
   detail=result;
   caption.textContent=relation;
   const [source,cible]=result.models;
   const zLabel=runFrame?'Plans moyens alignés en Z':'Z d’origine';
   const slices=`${zLabel} · coupes source / cible ${fmt(source.state.count)} / ${fmt(cible.state.count)} · bande analysée ${fmt(source.width)} couches`;
   const grouping=settings.coherence.group?(result.overlapThreshold===null?' · aucun seuil stable, zones conservées':` · recouvrement automatique ${result.overlapThreshold} %`):'';
   output.textContent=`${relation} · ${slices}${grouping}${result.rows.length?'':' · aucun patch avec un score exploitable.'}`;
   if(result.assembly.hypotheses.length||!scene)drawScene(result.models,result.assembly);
   renderPatches();
  }catch(error){if(!cancelled())output.textContent=caption.textContent=relation+' · '+error.message;}
  finally{
   if(detailsJob===task){
    if(!working)await releaseNativeDistances();
    if(detailsJob===task)detailsJob=null;
   }
  }
 })();
}

try{
 const response=await fetch('clouds/catalog.json');
 if(!response.ok)throw Error('Catalogue des nuages inaccessible.');
 builtins=await response.json();
 setCatalog();resetResults();catalogReady=true;updateControls();
 status.textContent=`${fmt(catalog.length)} fragments · ${fmt(scores.length)} ${scores.length===1?'paire':'paires'} à comparer.`;
}catch(error){status.textContent=error.message;}
