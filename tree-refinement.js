import {TREE_FEATURES,TREE_FAMILIES,treeVector,linkPairs,coherenceScore,pairGeometry} from './tree-features.js';
import {sampleTreeGT,prepareTreeGeometry,trainRefinement} from './tree-training.js';
import {maxTreeDepth,restoreForest} from './tree-forest.js';
import {refinementCandidates,sparsePredictionView} from './tree-predictions.js';
import {contourLinks} from './neighborhood-blocks.js';
import {preparedContourLinks} from './contour-link-cache.js';
import {complementarityMethods} from './correspondence-analysis.js';
import {metricNames,familyDimensions} from './mixed-distances.js';
import {saveGraphLearning} from './graph-model-file.js';
import {chooseNativeGTFile} from './gt-file-read.js';
const pause=()=>new Promise(r=>setTimeout(r,0));
export function installTreeRefinement({host,learning,getContext,changed,modelChanged=()=>{}}){
 host.insertAdjacentHTML('beforeend',`<p class="note">Le premier modèle propose les candidats ; une forêt d’arbres apprend les interactions entre leurs caractéristiques. Échantillonnage par classe et groupe de fragments. Validation sur des fragments GT indépendants. Aucun réentraînement du modèle courant.</p><div id="treeFamilies">${Object.entries({graph:'Score du premier modèle',local:'Courbures locales',patch:'Courbures des patchs',normals:'Normales',neighbors:'Cohérence du voisinage',geometry:'Compatibilité géométrique'}).map(([id,label])=>`<label><input type="checkbox" id="treeFamily-${id}" checked> ${label}</label>`).join('')}</div><label>Exemples GT maximum<input id="treeExamples" type="number" value="1000" min="100" max="10000" step="100"></label><label>Nombre d’arbres<input id="treeCount" type="number" value="32" min="1" max="64"></label><label>Profondeur maximale<input id="treeDepth" type="number" value="6" min="1" max="${maxTreeDepth}" title="De 1 à ${maxTreeDepth}"></label><button id="treeTrain">Entraîner l’affinement sur la base GT</button><label>Candidats par patch · deux fragments<input id="treeCandidates" type="number" value="3" min="1" max="10"></label><label>Score minimal du premier modèle<input id="treeFloor" type="number" value="0.15" min="0" max="1" step="0.01"></label><label>Maximum de paires à affiner<input id="treeCap" type="number" value="2000" min="1" max="20000"></label><button id="treeApply">Appliquer aux candidats</button><button id="treeCancel">Annuler l’affinement</button><label>Résultats affichés<select id="treeView"><option value="base">Premier modèle · graphe / GT</option><option value="tree">Résultats affinés par arbres</option></select></label><p class="note">Seuls les candidats évalués reçoivent un score affiné ; le reste est « non évalué », jamais classé négatif par défaut. Les paquets de l’espace 3D ne relancent aucun apprentissage. Les scores restent exploratoires, non calibrés.</p><button id="treeSave">Sauvegarder le modèle d’affinement</button><button id="treeLoad">Charger un modèle d’affinement</button><input id="treeFile" type="file" accept=".json,application/json" hidden><button id="treeReport">Règles, importance et validation</button><details><summary>Caractéristiques de la paire sélectionnée</summary><pre id="treePair" style="white-space:pre-wrap">Sélectionnez une paire dans le tableau ou la scène.</pre></details><p id="treeStatus" class="note" role="status">Chargez une base GT avec au moins 3 groupes de fragments indépendants contenant les classes 0 et 1, puis calculez ou chargez les prédictions du premier modèle.</p>`);
 const experimentalContactMessage='Ce modèle a été entraîné avec l’indice de contact expérimental. Chargez une forêt de la version précédente ou réentraînez l’affinement sur la GT.';
 const usesExperimentalContact=data=>data.features.includes(10)&&data.geometryMethod==='clockwise-counterclockwise-v1';
 const controls=new Map(),$=id=>{if(!controls.has(id))controls.set(id,host.querySelector('#'+id));return controls.get(id);};let model=null,forest=null,output=null,serial=0,revision=0,running=false,sourceRevision=null,sourceGlobal=null,reportWindow=null;
 const exports=[['mlSavePredictions','Sauvegarder les prédictions d’origine'],['mlSaveGraph','Sauvegarder le modèle d’origine']].map(([id,label])=>({element:document.getElementById(id),label,original:document.getElementById(id)?.textContent}));function exportLabels(active){for(const b of exports)if(b.element)b.element.textContent=active?b.label:b.original;}let displayed='base';function notify(){const active=$('treeView').value==='tree'&&output,view=active?'tree-'+revision:'base';exportLabels(active);if(view!==displayed){displayed=view;changed();}}
 $('treeFamily-geometry').title='Nécessite les points détaillés des patchs GT et les nuages source accessibles.';$('treeFamily-neighbors').title='Nécessite les supports voisins des patchs GT ; aucune étiquette voisine n’est utilisée comme caractéristique.';
 const selectedFeatures=()=>Object.entries(TREE_FAMILIES).flatMap(([family,ids])=>$('treeFamily-'+family).checked?ids:[]),normalKind=k=>k==='all-gt-knn'?k:'graph',settingsMatch=(a,b)=>a.method===b.method&&JSON.stringify(a.familyMethods)===JSON.stringify(b.familyMethods)&&JSON.stringify(a.weights)===JSON.stringify(b.weights)&&a.tolerance===b.tolerance&&a.neighbors===b.neighbors&&normalKind(a.sourceKind)===normalKind(b.sourceKind);
 function invalidate(text='Réglages modifiés : entraînez ou chargez le modèle d’affinement.'){serial++;revision++;model=null;forest=null;output=null;$('treeView').value='base';$('treeStatus').textContent=text;notify();modelChanged();}
 for(const id of ['treeExamples','treeCount','treeDepth',...Object.keys(TREE_FAMILIES).map(k=>'treeFamily-'+k)])$(id).onchange=()=>invalidate();
 const busy=value=>{running=value;for(const id of ['treeTrain','treeApply','treeLoad','treeSave'])$(id).disabled=value;};
 const cancelled=token=>token!==serial;
 function modelContext(){const context=getContext();return {...context,settings:{...context.settings,sourceKind:normalKind(context.settings.sourceKind)}};}
 $('treeCancel').onclick=()=>{serial++;$('treeStatus').textContent='Annulation demandée · résultats précédents conservés.';};
 $('treeTrain').onclick=async()=>{
  if(running)return;
  const token=++serial,baseRevision=learning.sourceRevision;
  busy(true);
  try{
   const ctx=modelContext();
   if(!learning.trained)throw Error('Calculez ou chargez les prédictions du premier modèle.');
   const limit=Number($('treeExamples').value),trees=Number($('treeCount').value),depth=Number($('treeDepth').value),features=selectedFeatures();
   if(!Number.isInteger(limit)||limit<100||limit>10000)throw Error('Saisissez un entier entre 100 et 10 000 dans « Exemples GT maximum ».');
   if(!Number.isInteger(trees)||trees<1||trees>64)throw Error('Saisissez un entier entre 1 et 64 dans « Nombre d’arbres ».');
   if(!Number.isInteger(depth)||depth<1||depth>maxTreeDepth)throw Error(`Saisissez un entier entre 1 et ${maxTreeDepth} dans « Profondeur maximale ».`);
   if(!features.length)throw Error('Cochez au moins une caractéristique pour entraîner l’affinement.');
   if(!ctx.bank.length)throw Error('Chargez une base GT contenant les classes 0 et 1.');
   const options={limit,features,trees,depth,cancelled:()=>cancelled(token)||learning.sourceRevision!==baseRevision,progress:text=>$('treeStatus').textContent=text},sample=await sampleTreeGT(ctx.bank,ctx.models.map(m=>m.state.entry.name),options);await prepareTreeGeometry(sample.rows,ctx.settings,options);const fitted=await trainRefinement(sample,ctx.settings,options);if(cancelled(token))return;forest=fitted.forest;model={format:'tabula-tree-refinement',version:1,createdAt:new Date().toISOString(),features,settings:fitted.settings,scales:{values:Array.from(fitted.scales),familyMethods:fitted.scales.familyMethods??null,inverseCovariances:fitted.scales.inverseCovariances??null},model:forest.serialize(),validation:fitted.validation,training:fitted.training,importance:fitted.importance};output=null;revision++;$('treeView').value='base';const g=fitted.validation.graph.curve,t=fitted.validation.tree.curve;$('treeStatus').textContent=`Forêt prête · ${fitted.training.examples} exemples complets (${fitted.training.skippedIncomplete} exclus) · ${fitted.training.groups} groupes indépendants · AP hors groupe : premier modèle ${g?.ap.toFixed(3)??'—'} / arbres ${t?.ap.toFixed(3)??'—'}. Aucun gain garanti. Cliquez sur Appliquer aux candidats.`;notify();modelChanged();
  }catch(error){if(!cancelled(token))$('treeStatus').textContent=error.message;}finally{busy(false);}
 };
 function compatibleContext(){
  if(!model||!forest)throw Error('Entraînez ou chargez d’abord le modèle d’affinement.');
  if(usesExperimentalContact(model))throw Error(experimentalContactMessage);
  const ctx=modelContext();
  if(!settingsMatch(model.settings,ctx.settings))throw Error('Reprenez les mêmes distances, familles, tolérance, voisins et type de premier modèle que dans le modèle d’affinement.');
  return ctx;
 }
 async function evaluateIndices(ids,ctx,bCount,{scoreAt,stop,progress,keepVectors=false,reuse=null}){
  const {settings,features}=model,fitted=forest,raws=ctx.models.map(m=>m.state.raw),centers=ctx.models.map(m=>m.state.center);
  const links=features.includes(9)?await preparedContourLinks(ctx.sets,raws,contourLinks,{cancelled:stop}):null;
  const scales=Object.assign(model.scales.values.slice(),{familyMethods:model.scales.familyMethods,inverseCovariances:model.scales.inverseCovariances});
  const values=new Map(),vectors=new Map(),surfaces=[new Map(),new Map()],baseScores=new Map();
  function first(index){
   const retained=scoreAt(index);
   if(Number.isFinite(retained)||learning.baseGlobal?.scores)return retained;
   if(!baseScores.has(index))baseScores.set(index,learning.baseScoreAt(index));
   return baseScores.get(index);
  }
  for(let n=0;n<ids.length;n++){
   if(stop())throw Error('Affinement annulé ou premier modèle modifié.');
   const index=ids[n];
   if(reuse?.has(index))values.set(index,reuse.get(index));
   else{
    const a=ctx.sets[0][Math.floor(index/bCount)],b=ctx.sets[1][index%bCount];
    const coherence=links?coherenceScore(linkPairs(a,b,links,ctx.sets),(a,b)=>first(a.id*bCount+b.id)):NaN;
    const geometry=features.includes(10)?await pairGeometry({...a,rotation:ctx.models[0].rotationZ??0},{...b,rotation:ctx.models[1].rotationZ??0},raws,centers,settings.tolerance,stop,surfaces):NaN;
    const x=treeVector(a,b,scales,settings,first(index),coherence,geometry);
    if(keepVectors)vectors.set(index,x);
    if(features.every(i=>Number.isFinite(x[i])))values.set(index,Math.fround(fitted.score(x)));
   }
   if(n%8===0){progress(n+1,ids.length);await pause();}
  }
  if(stop())throw Error('Affinement annulé ou premier modèle modifié.');
  progress(ids.length,ids.length);
  return {values,vectors};
 }
 $('treeApply').onclick=async()=>{
  if(running)return;
  const token=++serial,baseRevision=learning.sourceRevision,baseGlobal=learning.baseGlobal;
  busy(true);
  try{
   const ctx=compatibleContext();
   const k=Number($('treeCandidates').value),cap=Number($('treeCap').value),floor=Number($('treeFloor').value);
   if(!Number.isInteger(k)||k<1||k>10||!Number.isInteger(cap)||cap<1||cap>20000||!Number.isFinite(floor)||floor<0||floor>1)throw Error('Candidats : 1–10 par patch, plafond 1–20 000, score minimum entre 0 et 1.');
   const stop=()=>cancelled(token)||learning.sourceRevision!==baseRevision||learning.baseGlobal!==baseGlobal;
   const selection=await refinementCandidates(baseGlobal,{k,cap,floor,threshold:ctx.threshold,cancelled:stop,progress:(n,t)=>$('treeStatus').textContent=`Sélection des candidats ${Math.round(n/t*100)} %`});
   const {values,vectors}=await evaluateIndices(selection.indices,ctx,baseGlobal.bCount,{scoreAt:selection.scoreAt,stop,keepVectors:true,progress:(n,t)=>$('treeStatus').textContent=`Affinement ${n}/${t} candidats`});
   sourceRevision=baseRevision;sourceGlobal=baseGlobal;
   output={values,vectors,global:sparsePredictionView(ctx.sets[0].length,ctx.sets[1].length,values,ctx.threshold),settings:ctx.settings};
   revision++;$('treeView').value='tree';document.getElementById('mlShow').checked=true;
   $('treeStatus').textContent=`${values.size.toLocaleString('fr-FR')} paires affinées / ${baseGlobal.count.toLocaleString('fr-FR')} · ${selection.indices.length-values.size} candidats incomplets non évalués · autres paires non évaluées. Les résultats d’origine sont conservés. Seuil de première sélection ${floor} ; plafond ${cap}.`+(selection.summaryLimit?` Grands résultats : jusqu’à ${selection.summaryLimit} scores conservés par patch et par fragment. Les candidats proches du seuil sont choisis dans ces scores.`:'');
   notify();
  }catch(error){if(!cancelled(token))$('treeStatus').textContent=error.message;}finally{busy(false);}
 };
 async function refineZonePairs(pairs,{cancelled:stopped=()=>false,progress=()=>{}}={}){
  if(running)throw Error('Attendez la fin de l’affinement en cours.');
  const ctx=compatibleContext(),baseGlobal=learning.baseGlobal,baseRevision=learning.sourceRevision,bCount=ctx.sets[1].length;
  if(!baseGlobal||!bCount)throw Error('Calculez ou chargez les prédictions du premier modèle.');
  const originalScores=new Map(pairs.map(({a,b,quality})=>[a*bCount+b,quality]));
  const ids=[...originalScores.keys()],token=++serial;
  const stop=()=>stopped()||cancelled(token)||learning.sourceRevision!==baseRevision||learning.baseGlobal!==baseGlobal;
  const reuse=sourceRevision===baseRevision&&sourceGlobal===baseGlobal?output?.values:null;
  busy(true);
  try{
   const {values}=await evaluateIndices(ids,ctx,bCount,{scoreAt:i=>baseGlobal.scores?.[i]??originalScores.get(i),stop,progress,reuse});
   return {values,bCount,attempted:ids.length};
  }finally{busy(false);}
 }
 $('treeView').onchange=()=>{if($('treeView').value==='tree'&&!output){$('treeView').value='base';$('treeStatus').textContent='Appliquez le modèle aux candidats avant d’afficher les scores affinés.';}revision++;notify();};
 $('treeSave').onclick=async()=>{try{if(!model)throw Error('Aucun modèle d’affinement à sauvegarder.');await saveGraphLearning(model);$('treeStatus').textContent='Modèle d’affinement enregistré · les prédictions d’origine restent sauvegardées avec leurs outils habituels.';}catch(error){$('treeStatus').textContent=error.message;}};
 async function load(file){try{if(file.size>8*1048576)throw Error('Fichier de modèle trop volumineux (8 Mio maximum).');const data=JSON.parse(await file.text());if(data.format!=='tabula-tree-refinement'||data.version!==1||!Array.isArray(data.scales?.values)||data.scales.values.length!==8||data.scales.values.some(v=>!Number.isFinite(v)||v<=0)||!complementarityMethods[data.settings?.method]||!Array.isArray(data.settings?.familyMethods)||data.settings.familyMethods.length!==3||data.settings.familyMethods.some(m=>!metricNames[m])||!Array.isArray(data.settings.weights)||data.settings.weights.length!==3||data.settings.weights.some(v=>!Number.isFinite(v)||v<0)||!data.settings.weights.some(v=>v>0)||!Number.isFinite(data.settings.tolerance)||data.settings.tolerance<=0||!Number.isInteger(data.settings.neighbors)||data.settings.neighbors<1||data.settings.neighbors>50)throw Error('Métadonnées du modèle d’affinement invalides.');if(data.settings.method==='mixed'){if(JSON.stringify(data.scales.familyMethods)!==JSON.stringify(data.settings.familyMethods)||!Array.isArray(data.scales.inverseCovariances)||data.scales.inverseCovariances.length!==3)throw Error('Normalisation des distances du modèle invalide.');for(let g=0;g<3;g++)if(data.settings.familyMethods[g]==='mahalanobis'){const n=familyDimensions[g].length,m=data.scales.inverseCovariances[g];if(!Array.isArray(m)||m.length!==n||m.some(row=>!Array.isArray(row)||row.length!==n||row.some(v=>!Number.isFinite(v))))throw Error('Covariance du modèle invalide.');}}const restored=restoreForest(data.model);model={...data,features:data.model.features.slice(),importance:restored.importance};forest=restored;if(Number.isInteger(data.model.settings?.trees))$('treeCount').value=data.model.settings.trees;if(Number.isInteger(data.model.settings?.depth))$('treeDepth').value=data.model.settings.depth;output=null;revision++;$('treeView').value='base';for(const [f,ids]of Object.entries(TREE_FAMILIES))$('treeFamily-'+f).checked=ids.some(i=>data.model.features.includes(i));$('treeStatus').textContent=usesExperimentalContact(model)?experimentalContactMessage:'Modèle d’affinement chargé, sans apprentissage. Appliquez-le aux candidats des fragments courants.';notify();modelChanged();}catch(error){$('treeStatus').textContent=error.message;}finally{await file.close?.();}}
 $('treeLoad').onclick=async()=>{try{if(running)return;const file=await chooseNativeGTFile();if(file?.cancelled)return;if(file)await load(file);else $('treeFile').click();}catch(error){$('treeStatus').textContent=error.message;}};$('treeFile').onchange=async e=>{const f=e.target.files?.[0];if(f)await load(f);e.target.value='';};
 window.tabulaTreeReport=()=>model;$('treeReport').onclick=()=>{if(!model){$('treeStatus').textContent='Entraînez ou chargez un modèle pour consulter ses règles.';return;}if(reportWindow&&!reportWindow.closed){reportWindow.location.reload();reportWindow.focus();reportWindow.webkit?.messageHandlers?.windowControl?.postMessage({op:'show'});}else reportWindow=window.open('tree-report.html','_blank','width=1200,height=900');};
 return {refineZonePairs,inspectPair(p){const index=p.a.id*(learning.baseGlobal?.bCount??0)+p.b.id,x=output?.vectors.get(index);$('treePair').textContent=x?TREE_FEATURES.map((name,i)=>name+' : '+(Number.isFinite(x[i])?x[i].toPrecision(5):'indisponible')).join('\n')+'\nScore affiné : '+(Number.isFinite(output.values.get(index))?output.values.get(index).toFixed(4):'non évalué'):'Cette paire n’a pas de score affiné dans le résultat courant.';},snapshot(){if($('treeView').value!=='tree'||!output||sourceRevision!==learning.sourceRevision||sourceGlobal!==learning.baseGlobal){if($('treeView').value==='tree'&&output){output=null;$('treeView').value='base';exportLabels(false);$('treeStatus').textContent='Premier modèle modifié : les résultats d’origine sont affichés. Réappliquez l’affinement.';}return null;}const ctx=modelContext();if(!settingsMatch(output.settings,ctx.settings)){output=null;$('treeView').value='base';exportLabels(false);$('treeStatus').textContent='Paramètres modifiés : réappliquez un modèle d’affinement compatible.';return null;}if(output.global.threshold!==ctx.threshold){output.global=sparsePredictionView(ctx.sets[0].length,ctx.sets[1].length,output.values,ctx.threshold);revision++;}if(!output.cached||output.cached.revision!==revision||output.cached.global!==output.global){const values=output.values,bCount=output.global.bCount;output.cached={global:output.global,revision,scoreIndex:i=>values.get(i)??NaN,score:p=>values.get(p.a.id*bCount+p.b.id)??NaN};}return output.cached;}};
}
