import {createCalculationProgress} from './calculation-progress.js';
import {cameraState,restoreCamera} from './session-file.js';
import {chooseNativeGTFile} from './gt-file-read.js';
import {loadGTDetails} from './gt-stream-json.js';
import {patchTraversalLinks} from './patch-traversal-preview.js';
import {prioritiesFromGT} from './zone-priority-gt.js';
import {hasNativeCompute} from './native-compute.js';
import {releaseNativeDistances} from './native-distances.js';
import {enhanceInterface} from './interface-ux.js?v=ux-20261115';
import {storedPredictionCandidates} from './prediction-candidates.js';
import {preparePredictionFragments} from './prediction-preparation.js';
import {levelComparisonState,comparisonFrameFromSave} from './correspondence-leveling.js?v=shared-z-reference';
import {predictionSettingsChange} from './prediction-settings.js';
import {restorePredictionDisplay} from './prediction-display.js';
import {positionContactLabel} from './contact-label.js?v=drag-20261114';
import {contactSurface,mechanicalContact,mechanicalContactAsync,contactText} from './mechanical-contact.js?v=native-suite-20261116';
import {predictionFingerprint} from './prediction-file.js';
import {installNeighborhoodPanel} from './neighborhood-panel.js?v=dominant-run';
import {adjacentReference,referencePointLabels,allCorrespondenceLabels,filterCorrespondenceLabels} from './patch-reference.js';
import {installGroundTruthFile} from './gt-file-panel.js?v=native-gt-20261116';
import {installGTTableResize} from './gt-table-resize.js?v=gtprogress1';
import {selectedPatchGeometry} from './gt-fast-geometry.js?v=gtprogress1';
import {installGTGeometryPanel} from './gt-geometry-panel.js?v=gtprogress1';
import {PacketCache} from './packet-cache.js';
import {trainGTBank,bankStatistics,independentGTs} from './gt-bank-learning.js?v=cpp-20261115';
import {installGTImport,resolveGTFragments,importedGTLabels} from './gt-import.js?v=native-gt-20261116';
import {compactPatchDescriptors,attachLearningExamples,selectedGeometryAnchors} from './gt-learning-data.js?v=gtprogress1';
import {installGTCollection} from './gt-collection.js?v=gtprogress1';
import {installGTNameImport} from './gt-name-panel.js?v=gtprogress1';
import {installBenchmark} from './benchmark-panel.js';
import {groundTruthPointLabels} from './unlabeled-policy.js';
import {installUnlabeledRegions} from './unlabeled-regions.js?v=gtprogress1';
import {metricNames} from './mixed-distances.js';
import {installMetricMenus} from './metric-menu.js';
import {installLearning} from './learning-panel.js?v=progress-eta';
import {patchSceneVertices} from './correspondence-geometry.js?v=sceneml1';
import {correspondenceClass,patchCentralAnchor,comparisonCoverage,comparisonBand} from './icp-classes.js?v=shared-z-reference';
import {installICP} from './icp-panel.js?v=gtprogress1';
import {patchCurvatures,passesCurvature,orderCorrespondences} from './correspondence-filters.js?v=filters1';
import {markConsecutive} from './consecutive-patches.js?v=filters1';
import {installFeatureSpace,allFeatureDistances} from './feature-space.js?v=native-distances-20261116';
import {installSceneGuides} from './scene-guides.js';
import {pickFragment} from './fragment-picking.js';
import * as THREE from 'three';import {OrbitControls} from './free-camera-controls.js?v=filters1';import {comparisonPatches,bestCorrespondences,complementarityMethods,complementarityScore,complementarityError,FEATURE_PAGE_SIZE} from './correspondence-analysis.js?v=straight-zones';
installGTTableResize();
const $=id=>document.getElementById(id),scene=new THREE.Scene();scene.background=new THREE.Color('#141d20');const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));$('compareViewport').append(renderer.domElement);const camera=new THREE.PerspectiveCamera(36,1,.001,100000),controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;camera.up.set(0,0,1);const groups=[new THREE.Group(),new THREE.Group()],overlays=[new THREE.Group(),new THREE.Group()];for(let i=0;i<2;i++){scene.add(groups[i]);groups[i].add(overlays[i]);}const correspondenceGuides=installSceneGuides(scene);correspondenceGuides.setPreferences({showGrid:true,showAxes:true,showBase:false,showBox:false});let featureRevision=0,externalFeatureWindow=null;let icpLabels=null,importedPairLabels=null,activeImportedGT=null;let comparisonWorkshop=null;let models=[],patchSets=[[],[]],pairs=[],selected=null,busy=false,ticket=0,lastScales=[],matchPage=0,lastMethod='rms',lastMinPatchBend=0,lastStraightCorners=false,featureData=null,lastWeights=[1,1,1],featurePage=0,featureStart=0,featureTicket=0,featurePacketSize=100000;let patchReference=null,showAllPositivePatches=false,neighborhood=null;
const selectFeaturePair=(localIndex,positivePair)=>{if(positivePair){selected=positivePair;renderTable();activatePair(positivePair);return;}const index=featureStart+localIndex,i=Math.floor(index/patchSets[1].length),j=index%patchSets[1].length,existing=pairs.find(p=>p.a===patchSets[0][i]&&p.b===patchSets[1][j]),result=complementarityError(patchSets[0][i],patchSets[1][j],lastScales,lastWeights,lastMethod);selected=existing??{a:patchSets[0][i],b:patchSets[1][j],rank:'—',...result,score:complementarityScore(result.incompatibility)};matchPage=learning.global&&$('showAllMLResults').checked?predictionPage(selected):Math.max(0,Math.floor([...new Set(filteredPairs().map(p=>p.a.id))].indexOf(selected.a.id)/100));renderTable();activatePair(selected);};
const featureSpace=installFeatureSpace($('featureViewport'),selectFeaturePair);
function truthLabel(p){return regions.label(p,importedPairLabels?.get(`${p.a.anchor}|${p.b.anchor}`)??correspondenceClass(p.a,p.b,icpLabels));}
function positivePairs(){return pairs.filter(p=>truthLabel(p)===1);}
function featurePairAt(localIndex,start=featureStart){const index=start+localIndex,a=patchSets[0][Math.floor(index/patchSets[1].length)],b=patchSets[1][index%patchSets[1].length],result=complementarityError(a,b,lastScales,lastWeights,lastMethod);return {a,b,rank:'—',...result,score:complementarityScore(result.incompatibility)};}
let groundTruth=null,benchmark=null,gtCollection=null,gtGeometry=null,geometryRevision=0,importedBank=[],bankReference=null,bankRevision=0,bankModelCache=null;const featurePacketCache=new PacketCache();
function useImportedBank(){return importedBank.length>0&&$('gtBankUse').checked;}
function bankSource(){return independentGTs(importedBank,models.map(m=>m.state?.entry.name??''),$('gtBankExcludeCurrent').checked);}
function bankSummary(){if(!useImportedBank())return null;const {included,excluded}=bankSource(),stats=bankStatistics(included);return `${stats.pairs} GT pour l’apprentissage · ${stats.positive} classe 1 · ${stats.negative} classe 0 · ${stats.unknown} non étiquetés · ${excluded} GT exclues car fragments communs · ${stats.withoutFeatures} GT sans caractéristiques.`;}
function updateBankControls(){const active=useImportedBank();$('gtBankSummary').textContent=bankSummary()??`${importedBank.length} GT importées · apprentissage local actif.`;$('mlSampleSize').disabled=active;$('mlNegative').disabled=active;$('mlNegative').title=active?'Décochez la base importée pour apprendre à partir des étiquettes des fragments courants.':'';$('mlNeighborLabel').textContent=active?'Voisins du classifieur k-NN':'Voisins du graphe';$('mlTrain').textContent=active?'Apprendre sur toutes les GT importées':'Apprendre les classes par graphe';$('mlSourceNote').textContent=active?'Base GT complète : k-NN équilibré sur tous les exemples supervisés. Normalisation et covariance estimées uniquement sur cette base. Le maximum de nœuds concerne le graphe local.':'Graphe sur un échantillon du paquet courant et tous les exemples locaux. Tout reste en mémoire.';}

const regions=installUnlabeledRegions({renderer,camera,controls,groups,onChange:()=>{benchmark?.invalidate();learning.invalidateExamples();learning.counts();syncAllPositiveFeatures();drawGroundTruth();gtCollection?.capture();},onBegin:()=>{if($('icpPanel').hidden)$('openICP').click();if($('icpROISelect').getAttribute('aria-pressed')==='true')$('icpROISelect').click();}});
const matchProgress=createCalculationProgress({root:$('comparisonProgressBox'),bar:$('comparisonProgress'),summary:$('comparisonProgressSummary')});

function straightPatchSummary(){
 if(!lastMinPatchBend)return '';
 const [a,b]=patchSets.map(set=>(set.skippedStraight??0).toLocaleString('fr-FR'));
 return ` · Patchs trop droits écartés (seuil ${lastMinPatchBend.toLocaleString('fr-FR')} %) · F1 ${a} · F2 ${b}`;
}
async function prepareSavedPredictionData(progress,header){
 const context=header?.context,level=comparisonFrameFromSave(context?.coordinateFrame),next=comparisonModels(level),frameChanged=level!==usesLeveling;
 const current={fragments:next.map(m=>({name:m.state?.entry.name,width:m.width,neighborhood:m.neighborhood,autoCircle:m.autoCircle??false,autoCircleLength:m.autoCircleLength??null,stride:m.stride,resolutions:m.visible,sliceCount:m.state?.count})),method:$('complementarityMethod').value,minPatchBend:Number($('minPatchBend').value),metrics:metricIds.map(id=>$(id).value),weights:['featureCurvature','featurePatch','featureAngles'].map(id=>$(id).checked?1:0)};
 const minPatchBend=context?.minPatchBend??0,straightCorners=minPatchBend>0&&context?.straightCorners===true,changed=predictionSettingsChange(context,current,Object.keys(complementarityMethods),Array.from($(metricIds[0]).options,o=>o.value));
 if(changed){progress('Restauration des paramètres du fichier de prédictions…');$('minPatchBend').value=String(minPatchBend);$('complementarityMethod').value=context.method;metricIds.forEach((id,i)=>$(id).value=context.metrics[i]);['featureCurvature','featurePatch','featureAngles'].forEach((id,i)=>$(id).checked=Boolean(context.weights[i]));$('complementarityMethod').onchange();}
 const normalizationChanged=context&&(minPatchBend!==lastMinPatchBend||straightCorners!==lastStraightCorners||JSON.stringify(context.scales)!==JSON.stringify(Array.from(lastScales??[]))||JSON.stringify(context.familyMethods??null)!==JSON.stringify(lastScales?.familyMethods??null)||JSON.stringify(context.inverseCovariances??null)!==JSON.stringify(lastScales?.inverseCovariances??null));if(!featureData?.length||normalizationChanged||frameChanged){const reusable=!frameChanged&&minPatchBend===lastMinPatchBend&&straightCorners===lastStraightCorners&&patchSets.every(s=>s.length)&&predictionFingerprint(patchSets)===header.identity?patchSets:null;const own=++ticket;busy=true;$('calculateMatches').disabled=true;$('cancelMatches').disabled=false;$('featurePacketSize').disabled=true;try{const prepared=await preparePredictionFragments(next,header,{build:(model,notify,cancelled)=>comparisonPatches(model,notify,cancelled,{minPatchBend,straightCorners}),existingSets:reusable,progress,cancelled:()=>own!==ticket});useComparisonModels(next,level);patchSets=prepared.sets;lastScales=prepared.scales;lastWeights=prepared.weights;lastMethod=prepared.method;lastMinPatchBend=minPatchBend;lastStraightCorners=straightCorners;pairs=[];selected=null;matchPage=0;featureStart=0;featurePage=0;featurePacketCache.clear();featureData=new Float32Array(0);$('comparisonStatus').textContent='Descripteurs prêts · recherche exhaustive des correspondances évitée · restauration des scores sauvegardés.';}finally{busy=false;$('calculateMatches').disabled=false;$('cancelMatches').disabled=true;$('featurePacketSize').disabled=false;}}
}
const learning=installLearning({getPredictionInputs:()=>patchSets.every(s=>s.length)?{sets:patchSets,metricContext:{scales:lastScales,weights:lastWeights,method:lastMethod}}:null,preparePredictionData:prepareSavedPredictionData,getPredictionBusy:()=>busy,getPredictionView:()=>({positive:$('showPositiveCorrespondences').checked,negative:$('showNegativeCorrespondences').checked}),onPredictionsLoaded:async header=>{restorePredictionDisplay($,header.viewState);selected=null;patchReference=null;showAllPositivePatches=true;$('matchCSV').disabled=false;featureSpace.select(null);$('matchInfo').hidden=true;$('featureInfo').hidden=true;matchPage=0;labelPairs=null;labelData=null;$('comparisonStatus').textContent=`Résultats ${header.sourceKind==='all-gt-knn'?'du classifieur GT':'du graphe'} chargés depuis le fichier · ${header.count.toLocaleString('fr-FR')} scores ML · filtres géométriques de visualisation remis à zéro${straightPatchSummary()}.`;if(!featureData?.length)await loadFeaturePage(0);},getPredictionIdentity:()=>predictionFingerprint(patchSets),getModelContext:()=>({fragments:models.map(m=>({name:m.state?.entry.name,width:m.width,neighborhood:m.neighborhood,autoCircle:m.autoCircle??false,autoCircleLength:m.autoCircleLength??null,stride:m.stride,resolutions:m.visible,sliceCount:m.state?.count})),...(usesLeveling?{coordinateFrame:usesLeveling}:{}),method:lastMethod,weights:lastWeights,metrics:metricIds.map(id=>$(id).value),scales:Array.from(lastScales??[]),familyMethods:lastScales?.familyMethods??null,inverseCovariances:lastScales?.inverseCovariances??null,...(lastMinPatchBend>0?{minPatchBend:lastMinPatchBend}:{}),...(lastStraightCorners?{straightCorners:true}:{})}),getPairCounts:()=>patchSets.map(p=>p.length),globalPairAt:i=>({a:patchSets[0][Math.floor(i/patchSets[1].length)],b:patchSets[1][i%patchSets[1].length]}),getExternalSummary:bankSummary,getExternalTraining:()=>useImportedBank()?options=>{const {included}=bankSource();const key=JSON.stringify([bankRevision,included.map(gt=>gt.fragments.map(f=>f.name)),lastMethod,lastWeights,metricIds.map(id=>$(id).value),options.neighbors]);if(bankModelCache?.key===key){options.progress('Modèle de la base GT conservé · préparation des prédictions.');return bankModelCache.promise;}const promise=trainGTBank(included,{...options,progress:text=>{options.progress(text);$('gtImportStatus').textContent=text;},method:lastMethod,familyMethods:metricIds.map(id=>$(id).value),weights:lastWeights}).catch(error=>{if(bankModelCache?.key===key)bankModelCache=null;throw error;});bankModelCache={key,promise};return promise;}:null,getLabel:truthLabel,isUnlabeled:p=>regions.contains(p),getPairs:()=>pairs,getPositive:positivePairs,getData:()=>featureData,getStart:()=>featureStart,pairAt:featurePairAt,getSelected:()=>selected,changed:()=>{neighborhood?.invalidate();if(learning.external){$('fragmentClassMode').value='ml';$('showFragmentLabels').checked=true;$('mlShow').checked=true;$('gtImportStatus').textContent=$('mlStatus').textContent;}repaintFeatures();renderTable();}});
function displayClassifier(){
 if(learning.active)return i=>learning.classifier(i);
 return (icpLabels||regions.zones.length)&&$('icpClassColors').checked?featureClassify:null;
}
window.tabulaFeatureBridge={snapshot:()=>({revision:featureRevision,data:featureData,positives:positivePairs(),minimum:Number($('minimumScore').value||0),allowed:featureAllowed,classifier:displayClassifier(),selected:selected?.groups??null,packetSize:featurePacketSize,status:$('featurePageStatus').textContent+' · '+$('icpClassDisplayCount').textContent}),setPacketSize:value=>{$('featurePacketSize').value=String(value);applyPacketSize();},select:selectFeaturePair,page:delta=>loadFeaturePage(featurePage+delta).catch(e=>$('featurePageStatus').textContent=e.message)};
$('externalFeatureSpace').onclick=()=>{externalFeatureWindow=window.open('feature-external.html?v=externalcurves1','_blank','width=1100,height=850');if(externalFeatureWindow)externalFeatureWindow.focus();else $('comparisonStatus').textContent='Autorisez la fenêtre externe pour ce site afin d’ouvrir l’espace 3D.';};

let packetTimer;function applyPacketSize(){clearTimeout(packetTimer);const value=Number($('featurePacketSize').value);if(!Number.isInteger(value)||value<1||value>1000000){$('featurePacketSize').setCustomValidity('Choisissez un entier de 1 à 1 000 000.');$('featurePacketSize').reportValidity();return;}$('featurePacketSize').setCustomValidity('');const page=Math.floor(featureStart/value);featurePacketSize=value;if(patchSets[0].length&&patchSets[1].length)loadFeaturePage(page).catch(e=>$('featurePageStatus').textContent=e.message);}$('featurePacketSize').onchange=applyPacketSize;$('featurePacketSize').oninput=()=>{clearTimeout(packetTimer);packetTimer=setTimeout(applyPacketSize,300);};
$('featurePointSize').oninput=()=>{const value=Number($('featurePointSize').value);if(Number.isFinite(value)&&value>=1&&value<=20)featureSpace.setPointSize(value);};$('featureGrid').onchange=()=>featureSpace.setGrid($('featureGrid').checked);
async function loadFeaturePage(page=0,reportProgress=()=>{}){const run=++featureTicket,total=patchSets[0].length*patchSets[1].length;featurePage=Math.max(0,Math.min(page,Math.max(0,Math.ceil(total/featurePacketSize)-1)));featureStart=featurePage*featurePacketSize;featureSpace.show(null);featureData=null;$('previousFeaturePage').disabled=true;$('nextFeaturePage').disabled=true;const packetKey=`${featureStart}|${featurePacketSize}`;let values=featurePacketCache.get(packetKey);if(!values){values=await allFeatureDistances(patchSets[0],patchSets[1],lastScales,lastWeights,lastMethod,(i,n,info={})=>{
 if(run!==featureTicket)return;
 $('featurePageStatus').textContent=info.text??`Distances ${info.backend==='cpp'?'C++ · ':''}du paquet : ${i}/${n}…`;
 reportProgress(i,n,info);
 },()=>run!==featureTicket,{start:featureStart,end:featureStart+featurePacketSize,limit:featurePacketSize});if(run!==featureTicket)return;featurePacketCache.set(packetKey,values);}if(run!==featureTicket)return;featureData=values;await learning.prepare(values);if(run!==featureTicket)return;featureSpace.show(values,Number($('minimumScore').value||0),true,null,featureAllowed,displayClassifier());if(selected)featureSpace.select(selected.groups);$('featurePageStatus').textContent=`Paires ${total?featureStart+1:0}–${featureStart+values.length/4} / ${total.toLocaleString('fr-FR')}${values.backend==='cpp'?' · distances C++':''}`;$('previousFeaturePage').disabled=featurePage===0;$('nextFeaturePage').disabled=featureStart+values.length/4>=total;featureRevision++;renderPatches();}
for(const [id,delta]of [['previousFeaturePage',-1],['nextFeaturePage',1]])$(id).onclick=()=>loadFeaturePage(featurePage+delta).catch(e=>$('featurePageStatus').textContent=e.message);
$('toggleFeatureSpace').onclick=()=>{$('icpPanel').hidden=true;const show=$('featureViewport').hidden;$('featureViewport').hidden=!show;$('featureLegend').hidden=!show;$('featurePages').hidden=!show;$('compareViewport').hidden=show;$('toggleFeatureSpace').textContent=show?'Scène des fragments':'Espace des caractéristiques 3D';};
const contactCache=new Map();

function updateContactAnnotation(){contactLabelAnchor=null;const label=$('contactSceneLabel');label.hidden=true;if(!$('showContactPercent').checked||!$('icpPanel').hidden)return;const block=neighborhood?.blocks[0];let ids,result;if(block){contactLabelFragment=0;ids=[...new Set(block.pairs.flatMap(p=>patchSets[0][p.a].indices))];result=block.mechanicalContact;}else if(selected&&!showAllPositivePatches){contactLabelFragment=patchReference?.fragment??0;ids=(contactLabelFragment?selected.b:selected.a).indices;result=pairContact(selected);}if(!ids?.length||!Number.isFinite(result?.score))return;const state=models[contactLabelFragment].state,center=[0,0,0];for(const id of ids){center[0]+=(state.raw[id*3]-state.center[0])/ids.length;center[1]+=(state.raw[id*3+1]-state.center[1])/ids.length;center[2]+=(state.raw[id*3+2]-state.center[2]+(state.bands.ids[id]-(state.count-1)/2)*state.gap)/ids.length;}contactLabelAnchor=center;label.textContent=`Indice de compatibilité géométrique : ${result.score.toFixed(1)} %`;label.title=contactText(result);}
$('showContactPercent').onchange=()=>{if($('neighborContactLabels'))$('neighborContactLabels').checked=$('showContactPercent').checked;updateContactAnnotation();};
function pairContact(p,calculate=true){const tolerance=Number($('contactTolerance').value),key=`${p.a.id}|${p.b.id}|${tolerance}`;let value=contactCache.get(key);if(value?.a===p.a&&value?.b===p.b)return value.result;if(!calculate)return {pending:true};if(hasNativeCompute()){const entry={a:p.a,b:p.b,result:{pending:true}};contactCache.set(key,entry);const data=models.slice();(async()=>{try{const surfaces=[p.a,p.b].map((patch,f)=>contactSurface([patch],data[f].state.raw,data[f].rotationZ??0,data[f].state.center[2],data[f].state.center.slice(0,2)));entry.result=await mechanicalContactAsync(...surfaces,tolerance,{cancelled:()=>contactCache.get(key)!==entry});}catch(error){entry.result={error:error.message};}if(contactCache.get(key)===entry){if(selected?.a===p.a&&selected?.b===p.b){$('matchInfo').textContent+='\n'+contactText(entry.result);$('featureInfo').textContent+='\n'+contactText(entry.result);updateContactAnnotation();}renderTable();}})();if(contactCache.size>512)contactCache.delete(contactCache.keys().next().value);return entry.result;}let result;try{result=mechanicalContact(...[p.a,p.b].map((patch,f)=>contactSurface([patch],models[f].state.raw,models[f].rotationZ??0,models[f].state.center[2],models[f].state.center.slice(0,2))),tolerance);}catch(error){result={error:error.message};}if(contactCache.size>=512)contactCache.delete(contactCache.keys().next().value);contactCache.set(key,{a:p.a,b:p.b,result});return result;}
$('contactTolerance').onchange=()=>{const v=Number($('contactTolerance').value);if(!(v>0)){ $('contactTolerance').reportValidity();return;}contactCache.clear();neighborhood?.invalidate();renderTable();if(selected)activatePair(selected);};
function activatePair(p,referenceFragment=0){neighborhood?.clearDisplay();patchReference={fragment:referenceFragment,index:referenceFragment?p.b.id:p.a.id};showAllPositivePatches=false;featureRevision++;selected=p;featureSpace.select(p.groups);$('matchInfo').hidden=false;$('matchInfo').textContent=`Patch F1 n°${p.a.id+1} · point ${p.a.anchor+1}, couche ${p.a.layer+1}\nPatch F2 n°${p.b.id+1} · point ${p.b.anchor+1}, couche ${p.b.layer+1}\n${complementarityMethods[lastMethod].label}\nIncompatibilité ${number(p.incompatibility)} · complémentarité ${number(p.score)} %\nLargeur 2D+ : ${p.a.pieces.length} / ${p.b.pieces.length} couches · ${usesLeveling?'plans moyens alignés en Z':'Z source'}\nF1 : ${p.a.pieces.map(piece=>`couche ${piece.layer+1} : ${piece.indices.length} points`).join('; ')}\nF2 : ${p.b.pieces.map(piece=>`couche ${piece.layer+1} : ${piece.indices.length} points`).join('; ')}\nZ F1 : ${number(models[0].state.raw[p.a.indices[0]*3+2])} · ${p.a.pieces[0].layer+1}–${p.a.pieces.at(-1).layer+1}\nZ F2 : couches ${p.b.pieces[0].layer+1}–${p.b.pieces.at(-1).layer+1}`;$('featureInfo').hidden=false;$('featureInfo').textContent=$('matchInfo').textContent+`\nX ${number(p.groups[0])} · Y ${number(p.groups[1])} · Z ${number(p.groups[2])}`;const ml=learning.score(p),other=referenceFragment?p.a:p.b;$('matchInfo').textContent=`Candidat F${referenceFragment?1:2} · patch ${other.id+1} · couche ${other.layer+1}\n${Number.isFinite(ml)?'Score ML '+number(ml)+' · classe '+(ml>=Number($('mlThreshold').value)?1:0):'Complémentarité '+number(p.score)+' %'}\n← / → : patch de référence précédent / suivant\n${contactText(pairContact(p))}`;$('featureInfo').textContent+='\n'+contactText(pairContact(p));renderPatches();}
for(const [value,method]of Object.entries(complementarityMethods)){const option=document.createElement('option');option.value=value;option.textContent=method.label;$('complementarityMethod').append(option);}const metricIds=['localDistanceMetric','patchDistanceMetric','normalDistanceMetric'];for(const [i,id]of metricIds.entries()){for(const [value,label]of Object.entries(metricNames)){const option=document.createElement('option');option.value=value;option.textContent=label;$(id).append(option);}$(id).value=['rms','mahalanobis','robust'][i];}const metricMenus=installMetricMenus(metricIds.map(id=>$(id)));$('benchmarkMethodCount').textContent=`${Object.keys(metricNames).length**3} combinaisons (${Object.keys(metricNames).length} distances pour chacune des 3 familles)`;$('complementarityMethod').value='mixed';function showMethod(){metricMenus.sync();$('familyMetrics').hidden=$('complementarityMethod').value!=='mixed';$('methodDescription').textContent=complementarityMethods[$('complementarityMethod').value].description;}showMethod();
const traversalGeometry=new THREE.BufferGeometry();
const traversalPositions=new THREE.BufferAttribute(new Float32Array(5*6),3);
traversalGeometry.setAttribute('position',traversalPositions);
const traversalLines=new THREE.LineSegments(traversalGeometry,new THREE.LineBasicMaterial({color:0xf4d38b,transparent:true,opacity:.75,depthTest:false}));
traversalLines.frustumCulled=false;traversalLines.renderOrder=12;traversalLines.visible=false;scene.add(traversalLines);
const traversalPoint=new THREE.Vector3();
let traversalPreview=[];
function updateTraversalPreview(){
 traversalLines.visible=traversalPreview.length>0&&$('icpPanel').hidden;
 if(!traversalLines.visible)return;
 for(const [i,pair] of traversalPreview.entries())for(const [f,p] of pair.entries()){
  const state=models[f].state,z=p[2]+(p[5]-(state.count-1)/2)*state.gap;
  traversalPoint.set(p[0]-state.center[0],p[1]-state.center[1],z);
  groups[f].localToWorld(traversalPoint);
  traversalPositions.setXYZ(i*2+f,traversalPoint.x,traversalPoint.y,traversalPoint.z);
 }
 traversalGeometry.setDrawRange(0,traversalPreview.length*2);
 traversalPositions.needsUpdate=true;
}
new ResizeObserver(()=>{const v=$('compareViewport');if(!v.clientWidth||!v.clientHeight)return;renderer.setSize(v.clientWidth,v.clientHeight);camera.aspect=v.clientWidth/v.clientHeight;camera.updateProjectionMatrix();}).observe($('compareViewport'));let contactLabelAnchor=null,contactLabelFragment=0;function frame(){requestAnimationFrame(frame);if((window.opener??window.parent).document.getElementById('comparisonWindow')?.hidden)return;controls.update();updateTraversalPreview();renderer.render(scene,camera);positionContactLabel($('contactSceneLabel'),contactLabelAnchor,groups[contactLabelFragment],camera,$('compareViewport'),$('showContactPercent').checked&&$('icpPanel').hidden);}frame();function clear(group){for(const child of [...group.children]){child.geometry?.dispose();child.material?.dispose();group.remove(child);}}
function fitScene(){const bounds=new THREE.Box3();for(const g of groups){g.updateMatrixWorld(true);const cloud=g.children.find(c=>c.userData.cloud);if(cloud)bounds.union(new THREE.Box3().setFromObject(cloud));}if(bounds.isEmpty())return;correspondenceGuides.update([bounds.min.toArray(),bounds.max.toArray()],[0,0,0]);const center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3()).length(),distance=size/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov)/2))*1.2;controls.target.copy(center);camera.position.copy(center).addScaledVector(new THREE.Vector3(1,-1,2).normalize(),distance);camera.near=Math.max(size/10000,.00001);camera.far=Math.max(distance*20,100);camera.updateProjectionMatrix();controls.update();}
let sourceModels=[],leveledModels=new Map(),usesLeveling=null;
function comparisonModels(level){
 if(!level)return sourceModels;
 if(!leveledModels.has(level)){
  leveledModels.set(level,sourceModels.map(model=>{
   if(!model.state)return model;
   try{return {...model,state:levelComparisonState(model.state,level)};}
   catch(error){return {...model,levelingError:error.message};}
  }));
 }
 return leveledModels.get(level);
}
function updateFragmentSummary(){
 $('fragmentSummary').textContent=models.map((model,i)=>{
  const state=model.state;
  if(!state)return `Fragment ${i+1} non chargé`;
  const band=comparisonBand(model);
  const leveling=state.leveling?` · plan moyen Z = 0 · inclinaison corrigée ${number(state.leveling.angleDegrees)}°`:
   model.levelingError?' · '+model.levelingError:'';
  const circles=model.autoCircle?` maximum · adaptation automatique · étendue ${number(model.autoCircleLength)}`:' (fixe)';
  return `Fragment ${i+1}\n${state.entry.name}\nCoupes : ${state.count} · axe ${['X','Y','Z'][state.axis]}${leveling}\nPas de coupe : ${number(state.bands.step)} · écartement : ${state.gap}\nPoints/cercle : ${model.neighborhood}${circles} · espacement : ${model.stride}\nRésolutions : ${model.visible.join(' ; ')} · largeur 2D+ : ${model.width} couches · bande ${state.leveling?.referenceZ===0?'centrée sur Z = 0 · ':''}${band.first+1}–${band.last+1}`;
 }).join('\n\n');
}
function syncRegionVertices(){
 for(const zone of regions.zones){
  const positions=groups[zone.fragment].children.find(child=>child.userData.cloud)?.geometry.getAttribute('position');
  if(!positions)continue;
  const vertices=new Float32Array(3*zone.indices.size);
  let offset=0;
  for(const index of zone.indices){
   vertices.set([positions.getX(index),positions.getY(index),positions.getZ(index)],offset);
   offset+=3;
  }
  zone.mesh.geometry.dispose();
  zone.mesh.geometry=new THREE.BufferGeometry();
  zone.mesh.geometry.setAttribute('position',new THREE.BufferAttribute(vertices,3));
 }
}
function drawComparisonClouds(useWorkshopPose=false){
 for(const [f,group] of groups.entries()){
  const retained=new Set([overlays[f],...regions.zones.filter(zone=>zone.fragment===f).map(zone=>zone.mesh)]);
  for(const child of [...group.children]){
   if(retained.has(child))continue;
   child.geometry?.dispose();child.material?.dispose();group.remove(child);
  }
  fragmentLabelMeshes[f]=null;
  clear(overlays[f]);
  const model=models[f],state=model?.state;
  if(!state)continue;
  const positions=new Float32Array(state.raw.length);
  for(let i=0;i<positions.length;i++){
   const axis=i%3;
   const gap=axis===state.axis?(state.bands.ids[Math.floor(i/3)]-(state.count-1)/2)*state.gap:0;
   positions[i]=state.raw[i]-state.center[axis]+gap;
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  const points=new THREE.Points(geometry,new THREE.PointsMaterial({color:f?0xc7b394:0xa8c3d8,size:1.5,sizeAttenuation:false}));
  points.userData.cloud=true;group.add(points);
  if(useWorkshopPose){group.position.fromArray(model.position);group.rotation.set(model.rotationX??0,0,model.rotationZ??0);}
  if(state.leveling){group.position.z=0;group.rotation.x=0;group.rotation.y=0;}
  else if(useWorkshopPose&&model.rotation)group.rotation.fromArray(model.rotation);
  else if(!useWorkshopPose){group.position.z=model.position[2];group.rotation.x=model.rotationX??0;group.rotation.y=model.rotation?.[1]??0;}
 }
 syncRegionVertices();
}
function useComparisonModels(next,level){
 if(usesLeveling===level)return;
 usesLeveling=level;models=next;labelPairs=null;contactCache.clear();
 neighborhood?.invalidate();
 drawComparisonClouds();updateFragmentSummary();fitScene();
}
function applyComparisonPosesToWorkshop(){
 const poses=groups.map((group,f)=>{
  const state=models[f]?.state,source=sourceModels[f]?.state;
  if(!state?.leveling||!source||!$('icpPanel').hidden)return {position:group.position.toArray(),rotation:group.rotation.toArray()};
  group.updateMatrix();
  const frame=group.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(...state.center.map(value=>-value)))
   .multiply(new THREE.Matrix4().set(...state.leveling.matrix)).multiply(new THREE.Matrix4().makeTranslation(...source.center));
  const position=new THREE.Vector3(),orientation=new THREE.Quaternion(),scale=new THREE.Vector3();
  frame.decompose(position,orientation,scale);
  return {position:position.toArray(),rotation:new THREE.Euler().setFromQuaternion(orientation,group.rotation.order).toArray()};
 });
 (window.opener??window.parent).applyTabulaFragmentPositions?.(poses);
}
function refresh(level=null){if(busy)return;void releaseNativeDistances();neighborhood?.invalidate();patchReference=null;showAllPositivePatches=false;geometryRevision++;gtGeometry?.clear();featurePacketCache.clear();importedPairLabels=null;activeImportedGT=null;benchmark?.invalidate();regions.clear(false);labelPairs=null;learning.reset();icpLabels=null;learning.counts();featureSpace.setPositives([]);$('icpClassDisplayCount').textContent='';$('icpClassColorControl').hidden=true;ticket++;sourceModels=(window.opener??window.parent).tabulaFragments?.()??[];leveledModels.clear();usesLeveling=level;models=comparisonModels(level);comparisonWorkshop=(window.opener??window.parent).tabulaWorkshopParameters?.()??null;if(importedBank.length)updateBankControls();patchSets=[[],[]];featureSpace.setPositives([]);pairs=[];selected=null;featureTicket++;featureData=null;featureSpace.show(null);$('featureInfo').hidden=true;drawComparisonClouds(true);updateFragmentSummary();document.querySelector('.feature-score-legend').hidden=false;$('fragmentNames').textContent=models.map((m,i)=>`Fragment ${i+1} : ${m.state?.entry.name??'Non chargé'}`).join('\n');$('comparisonStatus').textContent='Sélectionnez les caractéristiques puis calculez les correspondances.';$('matchCSV').disabled=true;$('matchesBody').replaceChildren();$('matchInfo').hidden=true;syncPose();fitScene();}
function syncPose(){}let movingFragment=0;
const ray=new THREE.Raycaster(),plane=new THREE.Plane();let drag=null;renderer.domElement.addEventListener('pointerdown',e=>{if(e.button!==0||e.ctrlKey||e.metaKey)return;const r=renderer.domElement.getBoundingClientRect(),hit=pickFragment(groups,camera,r,e.clientX,e.clientY);if(hit===null&&!e.shiftKey)return;if(hit!==null)movingFragment=hit;const i=movingFragment;ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),camera);plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0,0,1),groups[i].position);const p=ray.ray.intersectPlane(plane,new THREE.Vector3());if(p){drag={i,rotate:e.altKey,clientX:e.clientX,rotationZ:groups[i].rotation.z,start:p,position:groups[i].position.clone()};controls.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);}},{capture:true});renderer.domElement.addEventListener('pointermove',e=>{if(!drag)return;if(drag.rotate){groups[drag.i].rotation.z=drag.rotationZ+(e.clientX-drag.clientX)*.008;syncPose();return;}const r=renderer.domElement.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),camera);const p=ray.ray.intersectPlane(plane,new THREE.Vector3());if(p){groups[drag.i].position.copy(drag.position).add(p.sub(drag.start));groups[drag.i].position.z=drag.position.z;syncPose();}});for(const event of ['pointerup','pointercancel'])renderer.domElement.addEventListener(event,()=>{drag=null;controls.enabled=true;});
const number=v=>v.toLocaleString('fr-FR',{maximumSignificantDigits:6});function patchVertices(f,patch){return patchSceneVertices(models[f].state,patch);}function addPatch(f,patch,score,focus=false,overrideColor=null){const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(patchVertices(f,patch),3));const color=new THREE.Color().setHSL(Math.max(0,Math.min(100,score))/100/3,.9,.5);if($('showFragmentLabels').checked&&learning.ready&&selected){const label=sceneCode(selected);if(label!==null)color.set($('fragmentClassMode').value==='ml'&&label===1?0xb18bff:labelColors[label]);}if(overrideColor!==null)color.set(overrideColor);const points=new THREE.Points(geometry,new THREE.PointsMaterial({color,size:focus?3:4,sizeAttenuation:false,depthTest:false}));points.renderOrder=10;overlays[f].add(points);if(focus){const vertices=patchVertices(f,patch),box=new THREE.Box3();for(let i=0;i<vertices.length;i+=3)box.expandByPoint(new THREE.Vector3(...vertices.slice(i,i+3)));const s=models[f].state,first=patch.pieces[0].layer,last=patch.pieces.at(-1).layer;box.min.z=s.bands.min+first*s.bands.step-s.center[2]+(first-(s.count-1)/2)*s.gap;box.max.z=(last===s.count-1?s.bands.max:s.bands.min+(last+1)*s.bands.step)-s.center[2]+(last-(s.count-1)/2)*s.gap;const helper=new THREE.Box3Helper(box,0xff66dd);helper.material.depthTest=false;helper.renderOrder=11;overlays[f].add(helper);}}
const labelColors={1:0x22c55e,0:0xef6666,'-1':0xffc34d};let fragmentLabelMeshes=[null,null],labelPairs=null,labelRevision=-1,labelMode=null,labelData=null;
function trainingCode(p){if(icpLabels&&correspondenceClass(p.a,p.b,icpLabels))return 1;const label=learning.label(p);return label==='Non étiqueté'?-1:label==='0'||label==='0 confirmé'?0:label==='1'?1:null;}
function sceneCode(p){if($('fragmentClassMode').value==='ml'){const score=learning.score(p);return Number.isFinite(score)?+(score>=Number($('mlThreshold').value)):-1;}return trainingCode(p);}
function drawFragmentLabels(){const prediction=$('fragmentClassMode').value==='ml',ready=prediction?learning.trained:learning.ready,mode=$('fragmentClassMode').value+'|'+$('mlThreshold').value+'|'+JSON.stringify(patchReference)+'|'+showAllPositivePatches+'|'+$('showPositiveCorrespondences').checked+'|'+$('showNegativeCorrespondences').checked;const show=$('showFragmentLabels').checked&&ready&&$('icpPanel').hidden;$('allCorrespondingPatches').textContent=showAllPositivePatches?'Revenir au patch de référence':'Afficher toutes les correspondances';$('allCorrespondingPatches').setAttribute('aria-pressed',String(showAllPositivePatches));$('patchReferenceInfo').textContent=patchReference?`Référence : fragment ${patchReference.fragment+1} · patch ${patchReference.index+1}/${patchSets[patchReference.fragment].length} · ← précédent / → suivant`:'Cliquez sur un patch pour le choisir comme référence ; ← / → pour parcourir les patchs du même fragment.';
$('fragmentClassLegend').textContent=show?(showAllPositivePatches?'Vue globale : violet = correspondances positives, rouge = négatives. Un point appartenant aux deux est bicolore violet/rouge, sans priorité. Les cases filtrent seulement la scène ; toutes les paires sont conservées dans le tableau.':patchReference?'Vue par référence : cyan = référence ; sur l’autre fragment, chaque ancrage est violet (ML 1) / vert (GT 1), rouge (0), jaune (non étiqueté), ou bicolore si des résolutions donnent des classes différentes. Aucun maximum entre plusieurs références.':'Choisissez un patch pour voir ses correspondances, ou affichez tous les patchs correspondants.'):'Activez les couleurs des classes pour afficher les correspondances.';for(const mesh of fragmentLabelMeshes)if(mesh)mesh.visible=show;if(!show)return;if(labelPairs===pairs&&labelRevision===learning.revision&&labelMode===mode&&labelData===(prediction&&learning.global?learning.global:featureData)&&fragmentLabelMeshes.every(Boolean))return;labelPairs=pairs;labelRevision=learning.revision;labelMode=mode;labelData=prediction&&learning.global?learning.global:featureData;const positive=$('showPositiveCorrespondences').checked,negative=$('showNegativeCorrespondences').checked,maps=showAllPositivePatches&&learning.global?allCorrespondenceLabels(patchSets,learning.global,Number($('mlThreshold').value),positive,negative):filterCorrespondenceLabels(referencePointLabels(patchSets,patchReference,p=>referenceLabel(p)),positive,negative);for(let f=0;f<2;f++){const previous=fragmentLabelMeshes[f];if(previous){groups[f].remove(previous);previous.geometry.dispose();previous.material.dispose();}const s=models[f].state,vertices=new Float32Array(maps[f].size*3),colors=new Float32Array(vertices.length),split=new Float32Array(maps[f].size),color=new THREE.Color();let at=0;for(const [i,label]of maps[f]){split[at]=+(label===-2);vertices.set([s.raw[i*3]-s.center[0],s.raw[i*3+1]-s.center[1],s.raw[i*3+2]-s.center[2]+(s.bands.ids[i]-(s.count-1)/2)*s.gap],at*3);color.set(label===2?0x55ddff:label===-2?0x959ca4:prediction&&label===1?0xb18bff:labelColors[label]);colors.set([color.r,color.g,color.b],at*3);at++;}const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(vertices,3));geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));geometry.setAttribute('classSplit',new THREE.BufferAttribute(split,1));const material=new THREE.PointsMaterial({size:5,sizeAttenuation:false,vertexColors:true,depthTest:false});material.onBeforeCompile=shader=>{shader.uniforms.positiveClassColor={value:new THREE.Color(prediction?0xb18bff:0x35df7a)};shader.uniforms.negativeClassColor={value:new THREE.Color(0xed7979)};shader.vertexShader='attribute float classSplit; varying float vClassSplit;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvClassSplit=classSplit;');shader.fragmentShader='varying float vClassSplit; uniform vec3 positiveClassColor; uniform vec3 negativeClassColor;\n'+shader.fragmentShader;shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nif(vClassSplit>0.5)diffuseColor.rgb=gl_PointCoord.x<0.5?positiveClassColor:negativeClassColor;');};material.customProgramCacheKey=()=>'tabula-split-classes-'+prediction;const points=new THREE.Points(geometry,material);points.renderOrder=12;groups[f].add(points);fragmentLabelMeshes[f]=points;}}
$('showAllMLResults').onchange=()=>{matchPage=0;selected=null;renderTable();};
$('fragmentClassMode').onchange=()=>{labelPairs=null;renderPatches();};
$('showFragmentLabels').onchange=()=>{labelPairs=null;renderPatches();};
for(const id of ['showPositiveCorrespondences','showNegativeCorrespondences'])$(id).onchange=()=>{labelPairs=null;renderPatches();};
function referenceLabel(pair){if($('fragmentClassMode').value!=='ml')return trainingCode(pair)??-1;if(!learning.trained)return -1;let scored=pair;if(!learning.global?.scores&&!learning.external&&!pair.groups)scored=featurePairAt(pair.a.id*patchSets[1].length+pair.b.id,0);const score=learning.score(scored);return Number.isFinite(score)?+(score>=Number($('mlThreshold').value)):-1;}
function openPatchReference(reference){const patch=patchSets[reference.fragment]?.[reference.index],others=patchSets[1-reference.fragment];if(!patch||!others.length)return;let best=null,bestScore=-Infinity;for(const other of others){const pair=reference.fragment?{a:other,b:patch}:{a:patch,b:other};let value;if(learning.trained){const scored=learning.global?.scores||learning.external?pair:featurePairAt(pair.a.id*patchSets[1].length+pair.b.id,0);value=learning.score(scored);}else value=trainingCode(pair)??-1;if(Number.isFinite(value)&&value>bestScore){bestScore=value;best=pair;}}best??=reference.fragment?{a:others[0],b:patch}:{a:patch,b:others[0]};const pair=featurePairAt(best.a.id*patchSets[1].length+best.b.id,0);matchPage=learning.global&&$('showAllMLResults').checked?predictionPage(pair):0;activatePair(pair,reference.fragment);$('showFragmentLabels').checked=true;labelPairs=null;renderTable();}
$('allCorrespondingPatches').onclick=()=>{if(!learning.global){$('patchReferenceInfo').textContent='Calculez ou chargez d’abord un apprentissage et ses prédictions globales.';return;}showAllPositivePatches=!showAllPositivePatches;$('showFragmentLabels').checked=true;$('fragmentClassMode').value='ml';labelPairs=null;renderPatches();};
document.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key)||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.target.closest?.('input,textarea,select,[contenteditable="true"]')||!$('icpPanel').hidden||(window.opener??window.parent).document.getElementById('comparisonWindow')?.hidden)return;const next=adjacentReference(patchSets,patchReference,e.key==='ArrowRight'?1:-1);if(!next)return;e.preventDefault();if(next.index!==patchReference.index||showAllPositivePatches)openPatchReference(next);});
function renderPatches(){traversalPreview=[];updateContactAnnotation();if(!$('icpPanel').hidden){overlays.forEach(clear);return;}drawFragmentLabels();for(const group of overlays)clear(group);if(neighborhood?.spatialGroups.length){for(const mesh of fragmentLabelMeshes)if(mesh)mesh.visible=false;const painted=[new Set(),new Set()];for(const block of neighborhood.spatialGroups)for(let f=0;f<2;f++){const state=models[f].state,patchIds=new Set(block.pairs.map(p=>f?p.b:p.a)),ids=new Set();for(const patch of patchSets[f])if(patchIds.has(patch.id))for(const i of patch.indices)ids.add(i);const vertices=[];for(const i of ids){if(painted[f].has(i))continue;painted[f].add(i);vertices.push(state.raw[i*3]-state.center[0],state.raw[i*3+1]-state.center[1],state.raw[i*3+2]-state.center[2]+(state.bands.ids[i]-(state.count-1)/2)*state.gap);}if(!vertices.length)continue;const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));const mesh=new THREE.Points(geometry,new THREE.PointsMaterial({color:block.color,size:5,sizeAttenuation:false,depthTest:false}));mesh.userData.spatialGroupId=block.zoneId;mesh.renderOrder=16;overlays[f].add(mesh);}$('matchInfo').hidden=false;$('matchInfo').textContent=neighborhood.selectionLabel+' · même couleur sur les deux fragments · cliquez sur une grande zone pour ouvrir sa vue séparée.';return;}if(neighborhood?.blocks.length){for(const mesh of fragmentLabelMeshes)if(mesh)mesh.visible=false;const colors=[new Map(),new Map()];for(const block of neighborhood.blocks)for(const row of block.pairs)for(const [f,id]of [[0,row.a],[1,row.b]])for(const point of patchSets[f][id].indices)colors[f].set(point,Math.max(block.score,colors[f].get(point)??0));for(let f=0;f<2;f++){const vertices=[],rgb=[],state=models[f].state,color=new THREE.Color();for(const [i,score]of colors[f]){vertices.push(state.raw[i*3]-state.center[0],state.raw[i*3+1]-state.center[1],state.raw[i*3+2]-state.center[2]+(state.bands.ids[i]-(state.count-1)/2)*state.gap);color.setHSL(score/300,.85,.55);rgb.push(color.r,color.g,color.b);}const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));const mesh=new THREE.Points(geometry,new THREE.PointsMaterial({vertexColors:true,size:4,sizeAttenuation:false,depthTest:false}));mesh.renderOrder=15;overlays[f].add(mesh);}$('matchInfo').hidden=false;$('matchInfo').textContent=`${neighborhood.selectionLabel} · couleurs rouge → vert selon le score`;return;}if(selected&&!showAllPositivePatches){const ref=patchReference?.fragment??0,label=referenceLabel(selected),candidateColor=label===1?($('fragmentClassMode').value==='ml'?0xb18bff:0x35df7a):label===0?0xed7979:0xffd45b;const candidateVisible=label===1?$('showPositiveCorrespondences').checked:label===0?$('showNegativeCorrespondences').checked:$('showPositiveCorrespondences').checked&&$('showNegativeCorrespondences').checked;if(ref===0||candidateVisible)addPatch(0,selected.a,selected.score,true,ref===0?0x55ddff:candidateColor);if(ref===1||candidateVisible)addPatch(1,selected.b,selected.score,true,ref===1?0x55ddff:candidateColor);if(candidateVisible)traversalPreview=patchTraversalLinks(models[0].state,selected.a,models[1].state,selected.b);}else if(!showAllPositivePatches&&!patchReference&&($('showMatchedPatches').checked||$('showConsecutive').checked)){const best=[new Map(),new Map()];for(const p of filteredPairs()){for(const [f,patch]of [[0,p.a],[1,p.b]])if(!best[f].has(patch.id)||best[f].get(patch.id).score<p.score)best[f].set(patch.id,{patch,score:p.score});}for(let f=0;f<2;f++)for(const {patch,score}of best[f].values())addPatch(f,patch,score);}}
for(const id of ['matchOrder','showConsecutive','preferConsecutive'])$(id).onchange=()=>{matchPage=0;selected=null;$('matchInfo').hidden=true;renderTable();};function patchAllowed(p){return passesCurvature(p,Math.max(0,Number($('minimumCurvature').value)||0),Math.max(0,Number($('minimumPatchCurvature').value)||0));}
function featureAllowed(index){const globalIndex=featureStart+index;return patchAllowed(patchSets[0][Math.floor(globalIndex/patchSets[1].length)])&&patchAllowed(patchSets[1][globalIndex%patchSets[1].length]);}
function featureClassify(index){const global=featureStart+index,p={a:patchSets[0][Math.floor(global/patchSets[1].length)],b:patchSets[1][global%patchSets[1].length]},label=truthLabel(p);return label===1?'#35df7a':label===0?'#ed7979':'#ffd45b';}
function repaintFeatures(){featureRevision++;document.querySelector('.feature-score-legend').hidden=Boolean(icpLabels&&$('icpClassColors').checked);if(featureData)featureSpace.show(featureData,Number($('minimumScore').value||0),false,null,featureAllowed,displayClassifier());}
$('icpClassColors').onchange=repaintFeatures;
function syncAllPositiveFeatures(fit=false){const positives=positivePairs();featureSpace.setPositives(positives,fit);$('icpClassDisplayCount').textContent=icpLabels?`${positives.length.toLocaleString('fr-FR')} paires de classe 1 affichées indépendamment des paquets et des filtres`:'';}
function mergeICPClasses(){if(!icpLabels||!patchSets[0].length||!patchSets[1].length)return;const targets=new Map();for(const a of patchSets[0]){const key=patchCentralAnchor(a);if(!targets.has(key))targets.set(key,[]);targets.get(key).push(a);}const existing=new Set(pairs.map(p=>`${p.a.id}|${p.b.id}`));for(const b of patchSets[1]){const match=icpLabels.get(patchCentralAnchor(b));if(!match)continue;for(const a of targets.get(match.target)??[]){const key=`${a.id}|${b.id}`;if(existing.has(key))continue;const result=complementarityError(a,b,lastScales,lastWeights,lastMethod);pairs.push({a,b,rank:'ICP',...result,score:complementarityScore(result.incompatibility)});existing.add(key);}}}
function receiveICPClasses(labels,{imported=null,capture=true}={}){importedPairLabels=imported;if(!imported)activeImportedGT=null;benchmark?.invalidate();learning.reset();icpLabels=labels;$('icpClassColorControl').hidden=false;mergeICPClasses();learning.counts();syncAllPositiveFeatures(true);matchPage=0;selected=null;renderTable();repaintFeatures();drawGroundTruth();$('comparisonStatus').textContent=`${labels.size} paires ICP extraites · classe 1 = indices de points correspondants, classe 0 = les autres paires. ${patchSets[0].length?'':'Calculez les correspondances pour les relier aux patchs.'}`;if(capture){gtCollection?.capture();return gtCollection?.wait().then(()=>gtGeometry?.summary());}}
function correspondencePairs(){
 const view=learning.global;
 const withGeometry=candidates=>markConsecutive(candidates.map(p=>{
  const result=complementarityError(p.a,p.b,lastScales,lastWeights,lastMethod);
  return {...p,...result,score:complementarityScore(result.incompatibility)};
 }),patchSets[0],patchSets[1],models[0].state.raw,models[1].state.raw);
 if(!pairs.length&&view)pairs=withGeometry(storedPredictionCandidates(view,patchSets,Number($('candidateCount').value)));
 return pairs;
}
function filteredPairs(){
 const result=correspondencePairs().filter(p=>p.score>=Number($('minimumScore').value||0)&&(!$('showConsecutive').checked||p.seriesLength>=2)&&patchAllowed(p.a)&&patchAllowed(p.b));
 const ordered=orderCorrespondences(result,$('matchOrder').value,$('preferConsecutive').checked);
 return icpLabels?ordered.sort((a,b)=>correspondenceClass(b.a,b.b,icpLabels)-correspondenceClass(a.a,a.b,icpLabels)):ordered;
}
function predictionPage(pair){
 const index=pair.a.id*patchSets[1].length+pair.b.id;
 const indices=learning.global?.displayIndices;
 return Math.floor(Math.max(0,indices?indices.indexOf(index):index)/100);
}
for(const id of ['minimumCurvature','minimumPatchCurvature'])$(id).oninput=()=>{neighborhood?.invalidate();const value=Number($(id).value);if(!Number.isFinite(value)||value<0){$(id).setCustomValidity('Choisissez une courbure positive ou nulle.');return;}$(id).setCustomValidity('');matchPage=0;selected=null;$('matchInfo').hidden=true;$('featureInfo').hidden=true;if(featureData)featureSpace.show(featureData,Number($('minimumScore').value||0),false,null,featureAllowed,displayClassifier());renderTable();$('comparisonStatus').textContent=`${filteredPairs().length} / ${correspondencePairs().length} correspondances affichées. Les résultats sont conservés : diminuez les seuils pour les retrouver.`;};
function renderTable(){featureRevision++;const allML=Boolean(learning.global&&$('showAllMLResults').checked),displayIndices=learning.global?.displayIndices,displayCount=displayIndices?.length??learning.global?.count??0,filtered=allML?[]:filteredPairs(),sourceIds=[...new Set(filtered.map(p=>p.a.id))],pageCount=allML?Math.max(1,Math.ceil(displayCount/100)):Math.max(1,Math.ceil(((icpLabels||$('matchOrder').value==='score'||$('preferConsecutive').checked)?filtered.length:sourceIds.length)/100));matchPage=Math.min(matchPage,pageCount-1);const pageIds=new Set(sourceIds.slice(matchPage*100,(matchPage+1)*100)),pagePairs=allML?Array.from({length:Math.min(100,displayCount-matchPage*100)},(_,i)=>({...featurePairAt(displayIndices?.[matchPage*100+i]??matchPage*100+i,0),rank:'ML'})).filter(p=>p.score>=Number($('minimumScore').value||0)&&patchAllowed(p.a)&&patchAllowed(p.b)):(icpLabels||$('matchOrder').value==='score'||$('preferConsecutive').checked)?filtered.slice(matchPage*100,(matchPage+1)*100):filtered.filter(p=>pageIds.has(p.a.id));if(selected&&!pagePairs.some(p=>p.a.id===selected.a.id&&p.b.id===selected.b.id))pagePairs.unshift(selected);$('previousMatches').disabled=matchPage===0;$('nextMatches').disabled=matchPage===pageCount-1;$('previousMatches').textContent=allML?'← Paires précédentes':'← Patchs précédents';$('nextMatches').textContent=allML?'Paires suivantes →':'Patchs suivants →';$('matchTableInfo').textContent=`${complementarityMethods[lastMethod].label} · ${filtered.length} / ${pairs.length} correspondances affichées · ${patchSets[0].length} patchs × ${patchSets[1].length} patchs comparés. ${icpLabels?'Paires ICP sélectionnées en tête ; ':''}${$('preferConsecutive').checked?'Suites en priorité ; ':''}${$('matchOrder').value==='score'?'complémentarité décroissante.':'ordre des patchs F1, puis rang.'} Page ${matchPage+1}/${pageCount} · ${sourceIds.length} patchs F1 · ${new Set(filtered.filter(p=>p.rank===1).map(p=>p.b.id)).size} patchs F2 distincts au rang 1.`;$('matchCSV').textContent=allML?'Exporter les meilleurs candidats CSV':'Exporter les correspondances CSV';if(allML&&displayIndices)$('matchTableInfo').textContent=`Résultats affinés · ${displayCount.toLocaleString('fr-FR')} candidats évalués / ${learning.global.count.toLocaleString('fr-FR')} paires · scores affinés décroissants · page ${matchPage+1}/${pageCount}. Les autres paires restent accessibles dans la vue du premier modèle.`;else if(allML)$('matchTableInfo').textContent=`Résultats ML globaux · ${learning.global.count.toLocaleString('fr-FR')} paires analysées · ordre F1 puis F2 · page ${matchPage+1}/${pageCount} · ${pagePairs.length} lignes sur cette page après filtres. Indépendant du paquet du feature space.`;$('matchesBody').replaceChildren(...pagePairs.map(p=>{const tr=document.createElement('tr');tr.tabIndex=0;if(icpLabels&&correspondenceClass(p.a,p.b,icpLabels))tr.classList.add('icp-positive');if(selected&&p.a.id===selected.a.id&&p.b.id===selected.b.id)tr.classList.add('selected');for(const value of [p.a.id+1,p.a.anchor+1,p.a.layer+1,p.b.id+1,p.b.anchor+1,p.b.layer+1,p.rank,icpLabels?correspondenceClass(p.a,p.b,icpLabels):'—',learning.label(p),Number.isFinite(learning.score(p))?number(learning.score(p)):'—',Number.isFinite(learning.score(p))?+(learning.score(p)>=Number($('mlThreshold').value)):'—',icpLabels&&correspondenceClass(p.a,p.b,icpLabels)?number(icpLabels.get(patchCentralAnchor(p.b)).distance):'—',p.series?`${p.series} · ${p.seriesLength} paires`:'—',number(p.incompatibility),number(p.score),...([p.a,p.b].flatMap(p=>{const v=patchCurvatures(p);return [number(v.local),number(v.pratt)];})),...p.groups.map(number),`${p.a.pieces.length} / ${p.b.pieces.length}`,(()=>{const c=pairContact(p,!allML);return c.pending?'Au clic':c.error?'Indéterminé':number(c.score)+' %';})()]){const td=document.createElement('td');td.textContent=value;tr.append(td);}const contact=pairContact(p,!allML);tr.lastElementChild.title=contact.pending?'Sélectionnez cette ligne pour calculer son indice géométrique. Les scores ML sont déjà disponibles.':contactText(contact);const activate=()=>{activatePair(p);const contact=pairContact(p);tr.lastElementChild.textContent=contact.error?'Indéterminé':number(contact.score)+' %';tr.lastElementChild.title=contactText(contact);for(const row of $('matchesBody').children)row.classList.remove('selected');tr.classList.add('selected');};tr.onclick=activate;tr.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate();}};return tr;}));if(!pagePairs.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=$('matchesBody').closest('table').querySelectorAll('th').length;td.textContent=`Aucune correspondance avec ces filtres. ${pairs.length} résultats conservés : diminuez les seuils ou remettez-les à 0.`;tr.append(td);$('matchesBody').append(tr);}renderPatches();}
for(const [id,delta]of [['previousMatches',-1],['nextMatches',1]])$(id).onclick=()=>{matchPage+=delta;selected=null;$('matchInfo').hidden=true;renderTable();};async function calculateMatches({skipTraining=false,preparationProgress=()=>{}}={}){if(busy)return;neighborhood?.invalidate();featurePacketCache.clear();try{const method=$('complementarityMethod').value,k=Number($('candidateCount').value),minPatchBend=Number($('minPatchBend').value);if(!Number.isFinite(minPatchBend)||minPatchBend<0||minPatchBend>100)throw Error('Choisissez un écart transversal minimal entre 0 et 100 %.');if(!Number.isInteger(k)||k<1||k>10)throw Error('Choisissez de 1 à 10 candidats par patch.');const weights=['featureCurvature','featurePatch','featureAngles'].map(id=>$(id).checked?1:0);if(!weights.some(Boolean))throw Error('Choisissez au moins une caractéristique.');useComparisonModels(sourceModels,null);if(models[0]?.width!==models[1]?.width)throw Error('Réglez la même largeur en couches pour les deux fragments dans l’atelier.');learning.reset();busy=true;$('featurePacketSize').disabled=true;const run=++ticket;$('calculateMatches').disabled=true;$('cancelMatches').disabled=false;selected=null;patchReference=null;showAllPositivePatches=false;$('matchInfo').hidden=true;$('featureInfo').hidden=true;featureTicket++;featureSpace.show(null);featureSpace.select(null);featureSpace.setPositives([]);pairs=[];patchSets=[[],[]];featureData=null;$('matchesBody').replaceChildren();$('matchCSV').disabled=true;renderPatches();for(let f=0;f<2;f++){const preparation=`Fragment ${f+1}/2 · préparation des couches`;
matchProgress.update(preparation);
preparationProgress(preparation+'…');patchSets[f]=await comparisonPatches(models[f],(n,info={})=>{const text=info.phase==='assembly'||info.phase==='complete'?`Fragment ${f+1}/2 · assemblage 2D+ · ${info.completed.toLocaleString('fr-FR')} / ${info.total.toLocaleString('fr-FR')} ancrages traités · ${info.patches.toLocaleString('fr-FR')} patchs produits`:`Fragment ${f+1}/2 · couche ${info.layerIndex??'—'} / ${info.layers??'—'} (n° ${info.layer??'—'}) · ${info.phase==='circles'?'ajustement des cercles':'géométrie des patchs'} · ${n.toLocaleString('fr-FR')} calculs locaux effectués`;$('comparisonStatus').textContent=text;
 if(run===ticket){
  if(info.phase==='assembly'||info.phase==='complete')matchProgress.update(`Fragment ${f+1}/2 · assemblage des patchs`,info.completed,info.total);
  else if(info.layers)matchProgress.update(preparation,(info.layerIndex??1)-1,info.layers);
 }
 preparationProgress(text,info.completed??null,info.total??null);},()=>run!==ticket,{minPatchBend});if(!patchSets[f].length)throw Error(patchSets[f].skippedStraight?`Fragment ${f+1} · ${patchSets[f].skippedStraight.toLocaleString('fr-FR')} patchs trop droits écartés. Réduisez l’écart transversal minimal pour relancer le calcul.`:`Fragment ${f+1} · aucun patch valide.`);}matchProgress.update('Préparation des distances');const result=await bestCorrespondences(patchSets[0],patchSets[1],k,weights,(i,n,info={})=>{const text=info.text??`Préparation des correspondances · ${i.toLocaleString('fr-FR')} / ${n.toLocaleString('fr-FR')} patchs sources`;$('comparisonStatus').textContent=text;
 if(run===ticket){
  if(Number.isFinite(info.completed))matchProgress.update('Distances entre patchs',info.completed,info.total);
  else if(!info.text||i>0)matchProgress.update('Distances entre patchs',i,n);
 }
 preparationProgress(text,i,n);},()=>run!==ticket,method,metricIds.map(id=>$(id).value));pairs=markConsecutive(result.pairs,patchSets[0],patchSets[1],models[0].state.raw,models[1].state.raw);lastMethod=method;matchPage=0;lastScales=result.scales;lastWeights=weights;lastMinPatchBend=minPatchBend;lastStraightCorners=minPatchBend>0;mergeICPClasses();learning.counts();syncAllPositiveFeatures();renderTable();preparationProgress('Préparation du premier paquet de caractéristiques…');matchProgress.update('Premier paquet de l’espace 3D');
await loadFeaturePage(0,(done,total,info)=>{
 if(run===ticket&&(!info.text||done>0))matchProgress.update('Premier paquet de l’espace 3D',done,total);
});
if(run!==ticket)return;preparationProgress('Caractéristiques prêtes · ouverture du fichier de prédictions…');if(!skipTraining&&useImportedBank()&&run===ticket){matchProgress.update('Apprentissage sur la base GT');
await learning.train((done,total)=>{
 if(run===ticket)matchProgress.update('Prédictions du modèle GT',done,total);
});$('gtImportStatus').textContent=$('mlStatus').textContent;}if(run!==ticket)return;renderTable();$('comparisonStatus').textContent=`Calcul terminé${result.backend==='cpp'?' · distances et recherche en C++ parallèle':''}${learning.global?' · '+learning.global.count.toLocaleString('fr-FR')+' résultats ML globaux':''} · ${complementarityMethods[lastMethod].label} · ${pairs.length} meilleurs candidats · patchs limités à la bande centrale Largeur Z (${(patchSets[0].skippedIncomplete??0)+(patchSets[1].skippedIncomplete??0)} patchs incomplets écartés)${straightPatchSummary()}. Courbures de signes opposés, normales opposées, dispersion comparable. Même ordre Z pour toutes les couches. Espace 3D : ${patchSets[0].length*patchSets[1].length} paires accessibles par paquets de ${featurePacketSize.toLocaleString('fr-FR')}, en mémoire.`;$('matchCSV').disabled=false;}catch(e){$('comparisonStatus').textContent=e.message;}finally{matchProgress.finish();busy=false;$('featurePacketSize').disabled=false;$('calculateMatches').disabled=false;$('cancelMatches').disabled=true;}}$('calculateMatches').onclick=()=>calculateMatches();for(const id of ['featureCurvature','featurePatch','featureAngles','candidateCount','minPatchBend','complementarityMethod',...metricIds])$(id).onchange=()=>{void releaseNativeDistances();neighborhood?.invalidate();benchmark?.invalidate();learning.reset();featurePacketCache.clear();showMethod();featureTicket++;featureData=null;featureSpace.show(null);$('featureInfo').hidden=true;if(busy){ticket++;}featureSpace.setPositives([]);pairs=[];if(id==='minPatchBend'){patchSets=[[],[]];patchReference=null;showAllPositivePatches=false;}selected=null;$('matchInfo').hidden=true;$('matchCSV').disabled=true;$('matchesBody').replaceChildren();$('comparisonStatus').textContent='Caractéristiques modifiées : relancez le calcul.';renderPatches();};$('cancelMatches').onclick=()=>{ticket++;featureTicket++;learning.cancel();matchProgress.finish();$('comparisonStatus').textContent='Calcul annulé.';};let sceneDown=null;renderer.domElement.addEventListener('pointerdown',e=>sceneDown=[e.clientX,e.clientY]);renderer.domElement.addEventListener('pointerup',e=>{if(e.button!==0||e.ctrlKey||e.metaKey||!$('icpPanel').hidden)return;if(!sceneDown||Math.hypot(e.clientX-sceneDown[0],e.clientY-sceneDown[1])>4)return;const rect=renderer.domElement.getBoundingClientRect(),v=new THREE.Vector3();if(neighborhood?.spatialGroups.length){const ray=new THREE.Raycaster();ray.params.Points.threshold=camera.position.distanceTo(controls.target)*Math.tan(camera.fov*Math.PI/360)*12/Math.max(1,rect.height);ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2),camera);for(const group of groups)group.updateMatrixWorld(true);const hit=ray.intersectObjects(overlays.flatMap(g=>g.children)).find(h=>h.object.userData.spatialGroupId!==undefined);if(hit){neighborhood.openSpatialGroup(hit.object.userData.spatialGroupId);return;}}let candidate=null,best=100;for(let f=0;f<2;f++)for(let index=0;index<patchSets[f].length;index++){const patch=patchSets[f][index];if(!patchAllowed(patch))continue;const state=models[f].state;v.set(state.raw[patch.anchor*3]-state.center[0],state.raw[patch.anchor*3+1]-state.center[1],state.raw[patch.anchor*3+2]-state.center[2]+(state.bands.ids[patch.anchor]-(state.count-1)/2)*state.gap).applyMatrix4(groups[f].matrixWorld).project(camera);const d=((v.x+1)*rect.width/2+rect.left-e.clientX)**2+((1-v.y)*rect.height/2+rect.top-e.clientY)**2;if(v.z>=-1&&v.z<=1&&d<best){best=d;candidate={fragment:f,index};}}if(candidate){renderer.domElement.tabIndex=0;renderer.domElement.focus({preventScroll:true});openPatchReference(candidate);}});$('showMatchedPatches').onchange=renderPatches;$('minimumScore').oninput=()=>{matchPage=0;selected=null;$('matchInfo').hidden=true;$('featureInfo').hidden=true;loadFeaturePage(featurePage).catch(e=>$('featurePageStatus').textContent=e.message);renderTable();};$('clearMatchSelection').onclick=()=>{neighborhood?.clearDisplay();patchReference=null;showAllPositivePatches=false;featureRevision++;selected=null;featureSpace.select(null);$('featureInfo').hidden=true;$('matchInfo').hidden=true;renderPatches();};document.addEventListener('keydown',e=>{if(e.key==='Escape')$('clearMatchSelection').click();});$('matchFrame').onclick=()=>{if($('featureViewport').hidden)fitScene();else featureSpace.frame();};$('matchXY').onclick=()=>{if(!$('featureViewport').hidden){featureSpace.xy();return;}const distance=camera.position.distanceTo(controls.target);camera.position.copy(controls.target).add(new THREE.Vector3(0,0,distance));camera.up.set(0,1,0);controls.update();};$('refreshFragments').onclick=()=>refresh();$('returnWorkshop').onclick=()=>(window.opener??window.parent).closeTabulaComparison();$('applyPositions').onclick=applyComparisonPosesToWorkshop;$('matchCSV').onclick=()=>{const data=filteredPairs(),csv=value=>'"'+String(value).replaceAll('"','""')+'"',lines=['methode,source_1,source_2,point_patch_1,couche_1,resolution_1,point_patch_2,couche_2,resolution_2,rang,classe_icp,etiquette_apprentissage,score_ml,classe_ml,distance_icp,suite,taille_suite,incompatibilite_normalisee,score_complementarite,courbure_locale_min_1,courbure_pratt_min_1,courbure_locale_min_2,courbure_pratt_min_2,distance_courbures,distance_courbures_patchs,distance_normales,indices_patch_1,indices_patch_2,courbures_moy_1,courbures_ecart_type_1,patchs_moy_1,patchs_ecart_type_1,angles_moy_rad_1,angles_ecart_type_rad_1,normale_x_1,normale_y_1,courbures_moy_2,courbures_ecart_type_2,patchs_moy_2,patchs_ecart_type_2,angles_moy_rad_2,angles_ecart_type_rad_2,normale_x_2,normale_y_2,normalisation_1,normalisation_2,normalisation_3,normalisation_4,normalisation_5,normalisation_6,normalisation_7,normalisation_8,profils_couches_1,profils_couches_2,indice_compatibilite_geometrique_pct,penetration_locale_pct,eloignes_pct,tolerance_contact',...data.map(p=>[lastMethod==='mixed'?lastMethod+':'+lastScales.familyMethods.join('/') :lastMethod,models[0].state.entry.name,models[1].state.entry.name,p.a.anchor+1,p.a.layer+1,p.a.step,p.b.anchor+1,p.b.layer+1,p.b.step,p.rank,icpLabels?correspondenceClass(p.a,p.b,icpLabels):'—',learning.label(p),Number.isFinite(learning.score(p))?number(learning.score(p)):'—',Number.isFinite(learning.score(p))?+(learning.score(p)>=Number($('mlThreshold').value)):'—',icpLabels&&correspondenceClass(p.a,p.b,icpLabels)?number(icpLabels.get(patchCentralAnchor(p.b)).distance):'—',p.series??'',p.seriesLength??1,p.incompatibility,p.score,...[p.a,p.b].flatMap(p=>{const v=patchCurvatures(p);return [v.local,v.pratt];}),...p.groups,p.a.indices.map(i=>i+1).join(';'),p.b.indices.map(i=>i+1).join(';'),...p.a.features,...p.b.features,...lastScales,JSON.stringify(p.a.profiles),JSON.stringify(p.b.profiles),...(()=>{const c=pairContact(p);return [c.score??'',c.penetration??'',c.gap??'',c.tolerance??''];})()].map(csv).join(','))],url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv'})),a=document.createElement('a');a.href=url;a.download='correspondances-patchs.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};refresh();

groundTruth=installICP({onInvalidate:()=>{geometryRevision++;gtGeometry?.clear();if(gtGeometry){$('icpTableView').value='pairs';$('icpTableView').dispatchEvent(new Event('change'));}},models:()=>sourceModels,groups,camera,controls,renderer,clearOverlays:()=>{overlays.forEach(clear);for(const mesh of fragmentLabelMeshes)if(mesh)mesh.visible=false;},frame:fitScene,onClasses:receiveICPClasses,onSceneChanged:drawGroundTruth,pairLabel:(source,target)=>truthLabel({a:{anchor:target},b:{anchor:source}}),manualLabel:(source,target)=>regions.label({a:{anchor:target},b:{anchor:source}},null),hasManualLabels:()=>regions.zones.length>0,getManualRegions:()=>regions.zones.map(z=>({fragment:z.fragment+1,label:z.label??-1,indices:[...z.indices].map(i=>i+1)}))});

const gtDescriptorCache=new WeakMap();
function gtDescriptors(model,anchors=[]){const key=anchors.join(',');if(gtDescriptorCache.get(model)?.key!==key){const promise=selectedPatchGeometry(model,anchors,{progress:(n,p)=>gtGeometry.progress?.(n,p)}).then(patches=>compactPatchDescriptors(patches,{detailedAnchors:new Set(anchors)})).catch(error=>{gtDescriptorCache.delete(model);throw error;});gtDescriptorCache.set(model,{key,promise});}return gtDescriptorCache.get(model).promise;}
gtGeometry=installGTGeometryPanel({onSelect:source=>groundTruth.selectSource(source)});
gtCollection=installGTCollection({getSnapshot:()=>{let snapshot=groundTruth.snapshotGT();if(!snapshot&&activeImportedGT){snapshot={...activeImportedGT,rows:activeImportedGT.rows.slice(),manualRegions:regions.zones.map(z=>({fragment:z.fragment+1,label:z.label??-1,indices:[...z.indices].map(i=>i+1)}))};for(let at=0;at<snapshot.rows.length;at+=12)snapshot.rows[at+5]=truthLabel({a:{anchor:snapshot.rows[at+1]-1},b:{anchor:snapshot.rows[at]-1}});}if(!snapshot)return null;snapshot.includeClass0=$('gtSaveClass0').checked;const captured=sourceModels.slice(),anchors=selectedGeometryAnchors(snapshot),revision=++geometryRevision;gtGeometry.loading();snapshot.prepareLearning=async()=>{try{const data=attachLearningExamples(snapshot.rows,await Promise.all(captured.map((model,i)=>gtDescriptors(model,anchors[i]))));delete snapshot.deferredGeometry;data.geometryPreviewOnly=true;data.geometryScope='selected-pairs';if(revision===geometryRevision&&captured.every((m,i)=>m===sourceModels[i]))gtGeometry.set(snapshot,data);return data;}catch(error){if(revision===geometryRevision)gtGeometry.error(error.message);throw error;}};return snapshot;}});
$('closeICP').addEventListener('click',renderPatches);

const gtPositiveMeshes=[null,null];
function drawGroundTruth(){const active=!$('icpPanel').hidden,clouds=groups.map(g=>g.children.find(c=>c.userData.cloud));for(const z of regions.zones)z.mesh.visible=!active;const labels=groundTruthPointLabels(clouds.map(c=>c?.geometry.getAttribute('position').count??0),icpLabels,regions.zones),totals=[0,0,0],color=new THREE.Color();clouds.forEach((cloud,f)=>{if(gtPositiveMeshes[f]){groups[f].remove(gtPositiveMeshes[f]);gtPositiveMeshes[f].geometry.dispose();gtPositiveMeshes[f].material.dispose();gtPositiveMeshes[f]=null;}if(!cloud)return;cloud.material.vertexColors=active;cloud.material.color.set(active?0xffffff:f?0xc7b394:0xa8c3d8);cloud.material.needsUpdate=true;if(!active)return;const colors=new Float32Array(labels[f].length*3);for(let i=0;i<labels[f].length;i++){const label=labels[f][i];totals[label===1?0:label===0?1:2]++;color.set(label===1?0x35df7a:label===0?0xed7979:0xffd45b);colors.set([color.r,color.g,color.b],i*3);}cloud.geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));const positive=[],position=cloud.geometry.getAttribute('position');for(let i=0;i<labels[f].length;i++)if(labels[f][i]===1)positive.push(position.getX(i),position.getY(i),position.getZ(i));const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positive,3));const mesh=new THREE.Points(geometry,new THREE.PointsMaterial({color:0x35df7a,size:5,sizeAttenuation:false,depthTest:false}));mesh.renderOrder=19;groups[f].add(mesh);gtPositiveMeshes[f]=mesh;});groundTruth?.refreshLabels();$('gtLabelCounts').textContent=`Points : ${totals[0]} classe 1 · ${totals[1]} classe 0 · ${totals[2]} non étiquetés`;}
$('icpROISelect').addEventListener('click',()=>regions.stop());$('closeICP').addEventListener('click',()=>{
 regions.stop();
 if(usesLeveling)for(const [f,group] of groups.entries())if(models[f]?.state?.leveling)group.position.z=0;
 syncRegionVertices();drawGroundTruth();fitScene();
});

benchmark=installBenchmark({getDatabase:()=>importedBank,getSets:()=>patchSets,label:truthLabel,getWeights:()=>['featureCurvature','featurePatch','featureAngles'].map(id=>$(id).checked?1:0),apply:best=>{if(best.methods){$('complementarityMethod').value='mixed';metricIds.forEach((id,i)=>$(id).value=best.methods[i]);}else $('complementarityMethod').value=best.method;$('complementarityMethod').onchange();$('calculateMatches').click();}});

const gtNames=installGTNameImport({loadPair:async pair=>{gtCollection.capture();groundTruth.resetForPair();regions.stop();await (window.opener??window.parent).tabulaPrepareGTPair(pair.entries);refresh();$('openICP').click();}});

const gtImporter=installGTImport({onDatabase:(items,reference,restoring)=>{
 bankRevision++;bankModelCache=null;importedBank=items;bankReference=reference;
 if(restoring)return;
 neighborhood?.invalidate();benchmark?.invalidate();$('gtBankControls').hidden=false;$('gtBankUse').checked=true;updateBankControls();learning.reset();repaintFeatures();renderTable();
},addToCollection:items=>gtCollection.add(items,{external:true}),useGT:restoreSavedGT});

for(const id of ['gtBankUse','gtBankExcludeCurrent'])$(id).onchange=()=>{updateBankControls();learning.reset();repaintFeatures();renderTable();};

async function restoreSavedGT(gt,{inGroundTruth=false}={}){
 if(busy)throw Error('Attendez la fin du calcul des correspondances ou annulez-le avant de charger une GT.');
 const response=await fetch('clouds/catalog.json');if(!response.ok)throw Error('Catalogue inaccessible.');const entries=resolveGTFragments(gt,await response.json());
 gtCollection.capture();groundTruth.resetForPair();regions.stop();
 await (window.opener??window.parent).tabulaPrepareGTPair(entries,gt.workshop);refresh();
 const imported=importedGTLabels(gt,models.map(m=>m.state.raw.length/3));
 if(inGroundTruth){$('openICP').click();groundTruth.restoreGT(gt);}regions.load(gt.manualRegions??[]);activeImportedGT=gt;receiveICPClasses(imported.positive,{imported:imported.labels,capture:!inGroundTruth});gtCollection.add([gt]);if(inGroundTruth){if(gt.learning)gtGeometry.set(gt,gt.learning);else gtGeometry.clear();}
 $('comparisonStatus').textContent='GT importée : classes 0, 1 et non étiquetées restaurées. Calculez les correspondances pour les relier aux patchs.';
}
const gtFilePanel=installGroundTruthFile({loadPair:gt=>restoreSavedGT(gt,{inGroundTruth:true}),addToCollection:items=>gtCollection.add(items,{external:true})});

neighborhood=installNeighborhoodPanel({host:$('neighborhoodPanel'),onDisplay:renderPatches,getBank:()=>importedBank,
 focusPatch:(a,b,f)=>activatePair(featurePairAt(a*patchSets[1].length+b,0),f),
 suggestPriorities:(ctx,options)=>prioritiesFromGT(importedBank,ctx.models.map(m=>m.state.entry.name),ctx.metricSettings,options),getContext:()=>{
 const global=learning.baseGlobal,seeds=pairs.map(p=>({a:p.a.id,b:p.b.id}));
 if(selected)seeds.push({a:selected.a.id,b:selected.b.id});
 for(const [f,candidates]of [[0,global?.candidateA],[1,global?.candidateB]])if(candidates)for(let i=0;i<candidates.ids.length;i++){
  const other=candidates.ids[i];if(other<0)continue;
  const own=Math.floor(i/candidates.k);
  seeds.push({a:f?other:own,b:f?own:other,quality:candidates.scores[i]});
 }
 if(!seeds.length&&!global)throw Error('Calculez les correspondances avant de rechercher des blocs.');
 const qualityLabel=learning.trained?(learning.external?'Prédictions du classifieur k-NN de la base GT':'Prédictions du graphe local'):'Complémentarité géométrique courante';
 return {metricSettings:{method:lastMethod,weights:lastWeights.slice(),familyMethods:metricIds.map(id=>$(id).value)},scales:lastScales,minPatchBend:lastMinPatchBend,contactTolerance:Number($('contactTolerance').value),sets:patchSets,models,poses:groups.map(g=>{g.updateMatrixWorld(true);return g.matrixWorld.clone();}),raws:models.map(m=>m.state.raw),seeds,busy,allowed:patchAllowed,qualityLabel,quality:pair=>{
  if(learning.trained){const scored=global?.scores||learning.external?pair:featurePairAt(pair.a.id*patchSets[1].length+pair.b.id,0);return learning.baseScore(scored);}
  return complementarityScore(complementarityError(pair.a,pair.b,lastScales,lastWeights,lastMethod).incompatibility)/100;
 }};
}});

window.tabulaCrossDefaults=()=>{
 const names={method:'complementarityMethod',candidates:'candidateCount',useLocal:'featureCurvature',usePatch:'featurePatch',
  useNormals:'featureAngles',metricLocal:metricIds[0],metricPatch:metricIds[1],metricNormals:metricIds[2],
  minLocal:'minimumCurvature',minPatch:'minimumPatchCurvature',minBend:'minPatchBend',tolerance:'contactTolerance',
  excludeGT:'gtBankExcludeCurrent',neighbors:'mlNeighbors',gpu:'mlGPU'};
 return {...Object.fromEntries(Object.entries(names).map(([name,id])=>[name,$(id).type==='checkbox'?$(id).checked:$(id).value])),
  ...neighborhood.crossDefaults()};
};

for(const id of ['mlTrain','mlLoadGraph','mlLoadPredictions','mlClearLabels'])$(id).addEventListener('click',()=>neighborhood?.invalidate());

function packPair(pair){
 if(!pair)return null;
 const {a,b,...values}=pair;
 return {...values,a:a.id,b:b.id};
}
function unpackPair(pair){
 if(!pair)return null;
 const a=patchSets[0][pair.a],b=patchSets[1][pair.b];
 if(!a||!b)throw Error('Paire incompatible avec les patchs de la session.');
 return {...pair,a,b};
}
function readComparisonFields(){
 return Object.fromEntries(Array.from(document.querySelectorAll('main aside input[id],main aside select[id],#icpTableView'),el=>{
  if(el.type==='file'||el.type==='button')return null;
  return [el.id,el.type==='checkbox'?el.checked:el.value];
 }).filter(Boolean));
}
function restoreComparisonFields(fields){
 for(const [id,value]of Object.entries(fields??{})){
  const el=$(id);if(!el||el.type==='file')continue;
  if(el.type==='checkbox')el.checked=Boolean(value);
  else if(el.tagName!=='SELECT'||[...el.options].some(option=>option.value===String(value)))el.value=String(value);
 }
}
function fragmentPoses(){
 return groups.map(group=>({position:group.position.toArray(),rotation:group.rotation.toArray()}));
}
function applyFragmentPoses(poses=[]){
 poses.forEach((pose,i)=>{
  groups[i].position.fromArray(pose.position);groups[i].rotation.fromArray(pose.rotation);
 });
}
async function restoreBank(reference,progress){
 if(!reference){
  if(importedBank.length||bankReference){gtCollection.clearExternal();gtImporter.clear();importedBank=[];bankReference=null;bankRevision++;bankModelCache=null;}
  return false;
 }
 if(importedBank.length&&bankReference?.name===reference.name&&bankReference?.size===reference.size&&bankReference?.modified===reference.modified)return true;
 gtCollection.clearExternal();gtImporter.clear();importedBank=[];bankReference=reference;bankRevision++;bankModelCache=null;
 if(!reference.bookmark)return false;
 try{
  const file=await chooseNativeGTFile(undefined,reference);
  if(file?.cancelled||!file)return false;
  progress('Rattachement de la base Ground Truth…');
  try{await gtImporter.loadBank(file,{restoring:true});}catch(error){await file.close?.().catch(()=>{});throw error;}
  return true;
 }catch(error){$('gtImportStatus').textContent=error.message;return false;}
}
window.tabulaComparisonSession={
 snapshot(){
  if(busy)throw Error('Attendez la fin du calcul des correspondances.');
  const inICP=!$('icpPanel').hidden;
  return {
   fields:readComparisonFields(),coordinateFrame:usesLeveling,workshopFragments:comparisonWorkshop,bank:bankReference,gtSource:gtFilePanel.reference,gtQueue:gtNames.sessionSnapshot(),poses:fragmentPoses(),camera:cameraState(camera,controls),
   patches:patchSets,pairs:pairs.map(packPair),selected:packPair(selected),
   metric:{values:Array.from(lastScales),methods:lastScales.familyMethods,covariances:lastScales.inverseCovariances,method:lastMethod,weights:lastWeights,minPatchBend:lastMinPatchBend,straightCorners:lastStraightCorners,skippedStraight:patchSets.map(list=>list.skippedStraight??0)},
   feature:{data:featureData,page:featurePage,start:featureStart,size:featurePacketSize,
    status:$('featurePageStatus').textContent,view:featureSpace.viewState(),visible:!$('featureViewport').hidden},
   matchPage,patchReference,showAllPositivePatches,movingFragment,learning:learning.sessionSnapshot(),
   status:$('comparisonStatus').textContent,pairInfo:$('matchInfo').hidden?null:$('matchInfo').textContent,
   featureInfo:$('featureInfo').hidden?null:$('featureInfo').textContent,
   contacts:[...contactCache].flatMap(([key,entry])=>entry.result?.pending?[]:[{key,a:entry.a.id,b:entry.b.id,result:entry.result}]),
   zones:neighborhood.sessionSnapshot(),collection:gtCollection.sessionSnapshot(),
   icp:inICP?groundTruth.sessionSnapshot():null,inICP,
   labels:icpLabels?[...icpLabels]:null,importedLabels:importedPairLabels?[...importedPairLabels]:null,
   regions:regions.zones.map(z=>({fragment:z.fragment+1,label:z.label??-1,indices:[...z.indices].map(i=>i+1)})),
   gtGeometry:gtGeometry.sessionSnapshot()
  };
 },
 async restore(saved,progress=()=>{}){
  if(busy)throw Error('Attendez la fin du calcul des correspondances.');
  if(!$('icpPanel').hidden)$('closeICP').click();
  groundTruth.resetForPair();
  const hasBank=await restoreBank(saved?.bank,progress);
  let hasGTSource=false;
  try{hasGTSource=await gtFilePanel.restoreReference(saved?.gtSource);}
  catch(error){$('gtLoadStatus').textContent=error.message;}
  refresh(comparisonFrameFromSave(saved?.coordinateFrame));
  contactCache.clear();
  gtCollection.restoreSession(saved?.collection);
  if(!saved){$('gtBankControls').hidden=true;return {missingGT:false};}
  restoreComparisonFields(saved.fields);
  $('minPatchBend').value=String(saved.fields?.minPatchBend??saved.metric?.minPatchBend??0);
  showMethod();await gtNames.restoreSession(saved.gtQueue);
  $('gtBankControls').hidden=!hasBank;
  updateBankControls();
  applyFragmentPoses(saved.poses);
  if(saved.inICP){$('openICP').click();applyFragmentPoses(saved.poses);}
  regions.load(saved.regions??[]);
  if(saved.inICP)groundTruth.restoreSession(saved.icp);
  icpLabels=saved.labels?new Map(saved.labels):null;
  importedPairLabels=saved.importedLabels?new Map(saved.importedLabels):null;
  $('icpClassColorControl').hidden=!icpLabels;
  if(!Array.isArray(saved.patches)||saved.patches.length!==2||saved.patches.some((list,f)=>!Array.isArray(list)||list.some((p,i)=>p.id!==i||!Number.isInteger(p.anchor)||p.anchor<0||p.anchor*3+2>=models[f]?.state?.raw.length)))
   throw Error('Patchs incompatibles avec les nuages de la session.');
  patchSets=saved.patches;
  lastScales=Object.assign(saved.metric.values,{familyMethods:saved.metric.methods,inverseCovariances:saved.metric.covariances});
  lastWeights=saved.metric.weights;lastMethod=saved.metric.method;lastMinPatchBend=saved.metric.minPatchBend??0;lastStraightCorners=lastMinPatchBend>0&&saved.metric.straightCorners===true;
  patchSets.forEach((list,f)=>{list.skippedStraight=saved.metric.skippedStraight?.[f]??0;});
  pairs=(saved.pairs??[]).map(unpackPair);selected=unpackPair(saved.selected);
  for(const entry of saved.contacts??[])if(patchSets[0][entry.a]&&patchSets[1][entry.b])
   contactCache.set(entry.key,{a:patchSets[0][entry.a],b:patchSets[1][entry.b],result:entry.result});
  featureData=saved.feature.data;featurePage=saved.feature.page;featureStart=saved.feature.start;featurePacketSize=saved.feature.size;
  $('featurePacketSize').value=String(featurePacketSize);
  $('featurePageStatus').textContent=saved.feature.status??'';
  $('previousFeaturePage').disabled=featurePage===0;
  $('nextFeaturePage').disabled=(featurePage+1)*featurePacketSize>=patchSets[0].length*patchSets[1].length;
  if(Object.prototype.toString.call(featureData)==='[object Float32Array]')featurePacketCache.set(`${featurePage}|${featurePacketSize}`,featureData);
  patchReference=saved.patchReference;showAllPositivePatches=Boolean(saved.showAllPositivePatches);
  matchPage=saved.matchPage??0;movingFragment=saved.movingFragment??0;
  await learning.restoreSession(saved.learning,progress);
  syncAllPositiveFeatures();
  let geometry=saved.gtGeometry;
  if(geometry?.pair){
   const entry=gtFilePanel.find(geometry.pair)??importedBank.find(gt=>gt.fragments.every((f,i)=>f.name===geometry.pair[i]));
   if(entry)try{
    const detail=await loadGTDetails(entry);
    activeImportedGT=detail;geometry={snapshot:detail,learning:detail.learning,page:geometry.page};
   }catch(error){$('gtImportStatus').textContent=error.message;}
  }
  gtGeometry.restoreSession(geometry);
  if(saved.inICP){$('icpTableView').dispatchEvent(new Event('change'));groundTruth.refreshLabels();}
  drawGroundTruth();
  restoreCamera(saved.camera,camera,controls);
  repaintFeatures();featureSpace.select(selected?.groups??null);featureSpace.restoreView(saved.feature.view);
  if(!saved.inICP&&Boolean(saved.feature.visible)===$('featureViewport').hidden)$('toggleFeatureSpace').click();
  $('matchCSV').disabled=!pairs.length;
  for(const [id,value] of [['matchInfo',saved.pairInfo],['featureInfo',saved.featureInfo]]){
   $(id).hidden=value==null;$(id).textContent=value??'';
  }
  $('comparisonStatus').textContent=saved.status??'Comparaison restaurée.';
  renderTable();
  neighborhood.restoreSession(saved.zones);
  renderPatches();
  if(saved.bank&&!hasBank)$('gtImportStatus').textContent=`Source GT introuvable ou modifiée : ${saved.bank.name}. Rechargez-la si vous souhaitez l’utiliser pour de nouveaux calculs.`;
  if(saved.gtSource&&!hasGTSource)$('gtLoadStatus').textContent=`Source GT introuvable ou modifiée : ${saved.gtSource.name}.`;
  return {missingGT:Boolean(saved.bank&&!hasBank||saved.gtSource&&!hasGTSource)};
 }
};
const owner=window.opener??window.parent;
$('saveComparisonSession').onclick=()=>owner.tabulaSaveSession?.();
$('loadComparisonSession').onclick=()=>owner.tabulaLoadSession?.();

enhanceInterface('comparison');
