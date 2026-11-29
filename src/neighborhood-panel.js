import {installConfidencePanel} from './confidence-panel.js';
import {externalizeDialog} from './detached-dialog.js';
import {installNeighborhoodTableResize} from './neighborhood-table-resize.js';
import {groupNearbyZones} from './spatial-zone-groups.js';
import {estimateAutomaticOverlap} from './automatic-overlap.js';
import {completeBlockContacts} from './block-contact-queue.js';
import {positionContactLabel} from './contact-label.js?v=drag-20261114';
import {contactText} from './mechanical-contact.js?v=native-suite-20261116';
import {groupSimilarZones} from './neighborhood-groups.js';
import {createZoneStraightnessFilter,filterStraightZones} from './zone-straight-filter.js?v=dominant-run';
import {orderZones,zoneOrderNames} from './neighborhood-order.js';
import {defaultZonePriorities,zoneCriteria,zoneDistances,zoneContact,orderZonePriorities,defaultZoneWeights,minimumSuggestedZoneWeight,normalizeZoneWeights,orderZoneWeights} from './zone-priorities.js';
import * as THREE from 'three';
import {OrbitControls} from './free-camera-controls.js?v=filters1';
import {installSceneGuides} from './scene-guides.js';
import {neighborhoodBlocks,blockPointIndices} from './neighborhood-blocks.js';
import {cameraState,restoreCamera} from './session-file.js';
import {chooseNativeGTFile} from './gt-file-read.js';
import {createZoneWeightPreset,readZoneWeightPreset,loadZoneWeightPreset,saveZoneWeightPreset} from './zone-weight-preset.js';
export function installNeighborhoodPanel({host,getContext,onDisplay,suggestPriorities,getBank=()=>[],focusPatch=()=>{}}){
 host.innerHTML=`<h2>Zones de correspondances cohérentes</h2><label>Qualité minimale d’une paire · %<input id="neighborQuality" type="number" min="0" max="100" value="70" step="1"></label><label>Paires consécutives minimum<input id="neighborMinSize" type="number" min="3" value="5" step="1"></label><button id="neighborRun">Rechercher les zones cohérentes</button><button id="neighborCancel" disabled>Annuler la recherche</button><button id="neighborOpen" disabled>Voir les zones séparément</button><label><input id="neighborShowSelection" type="checkbox"> Afficher la sélection sur les fragments</label><p class="note">Suites de correspondances entre voisins du contour, dans les deux sens. Un même patch ne peut pas servir de correspondant à toute une suite. Voisins estimés par couche et résolution, avec partage de points source. Chaque zone conserve toute sa largeur 2D+ sur Z.</p><label>Nombre de premiers résultats à regrouper<input id="neighborAggregateCount" type="number" min="1" step="1" value="50" title="Appuyez sur Entrée ou quittez le champ pour appliquer."></label><label><input id="neighborAggregateShow" type="checkbox"> <span id="neighborAggregateLabel">Afficher les grandes zones des 50 premiers résultats</span></label><p id="neighborAggregateStatus" class="note" role="status"></p><p id="neighborStatus" class="note" role="status">Lancez la recherche après le calcul des correspondances, avec ou sans apprentissage.</p>`;
 const dialog=document.createElement('dialog');
 const $=id=>dialog.ownerDocument?.getElementById(id)??document.getElementById(id);
 dialog.className='neighborhood-window';
 dialog.setAttribute('aria-labelledby','neighborTitle');
 dialog.innerHTML=`
  <header class="neighborhood-heading">
   <h2 id="neighborTitle">Zones de correspondances cohérentes</h2>
   <button id="neighborClose" type="button">Retour aux fragments</button>
  </header>
  <div class="neighborhood-toolbar" role="group" aria-label="Navigation et affichage">
   <div class="neighborhood-navigation">
    <button id="neighborPrevious" type="button" aria-label="Zone précédente" title="Zone précédente · ←">←</button>
    <span id="neighborCount" aria-live="polite"></span>
    <button id="neighborNext" type="button" aria-label="Zone suivante" title="Zone suivante · →">→</button>
   </div>
   <label class="neighbor-order-label"><span id="neighborOrderLabel">Ordre des zones</span><select id="neighborOrder"></select></label>
   <div class="neighbor-toolbar-actions">
    <button id="neighborFrame" type="button" title="Centrer les zones dans la scène">Cadrer</button>
    <button id="neighborSettingsToggle" type="button" aria-expanded="false" aria-controls="neighborSettings">Réglages</button>
   </div>
  </div>
  <div class="neighbor-content">
   <section class="neighbor-workspace" aria-label="Scène et résultats">
    <div class="neighbor-overview">
     <p id="neighborSelectionSummary"></p>
     <p id="neighborContactProgress" role="status"></p>
    </div>
    <div id="neighborViewport" tabindex="0" aria-label="Scène 3D des deux zones isolées">
     <div id="neighborLegend" class="neighbor-legend" hidden><span>Fragment 1</span><span>Fragment 2</span></div>
    </div>
    <div id="neighborTableResize" class="neighbor-table-resize" tabindex="0" role="separator" aria-orientation="horizontal" aria-label="Redimensionner la hauteur du tableau des zones" aria-controls="neighborTable" title="Glissez vers le haut pour agrandir le tableau · flèches ↑/↓ au clavier"></div><div id="neighborTable" class="neighborhood-table comparison-table" tabindex="0" aria-label="Tableau des zones de correspondances"><table><thead><tr><th>Zone / groupe</th><th title="Cohérence du voisinage">Cohérence</th><th title="Indice de compatibilité géométrique">Compatibilité géom.</th><th>Zones</th><th>Continuité</th><th title="Moyenne des scores du premier modèle. Les distances des courbures et des normales sont détaillées dans le classement pondéré.">Qualité des paires</th><th id="neighborRankingHeader" title="Critère de départage avec la ligne suivante">Départage</th><th>Paires</th><th title="Couches d’ancrage des deux fragments">Couches F1 / F2</th><th>Sens</th></tr></thead><tbody id="neighborRows"></tbody></table></div>
   </section>
   <aside id="neighborSettings" class="neighbor-settings" aria-label="Réglages des zones" hidden>
    <details id="neighborConfidence"></details>
    <details id="neighborSelectedSettings">
     <summary>Zone sélectionnée</summary>
     <p id="neighborSelectionEmpty" class="note" hidden>Aucune zone à afficher.</p>
     <div id="neighborZoneDetails">
      <button id="neighborExport" type="button">Exporter la zone JSON</button>
      <details id="neighborMembers" hidden><summary>Zones membres</summary><p id="neighborMembersText"></p></details><p id="neighborSource" class="note"></p><p id="neighborDescription" class="note" role="status"></p><label class="contact-label-toggle"><input id="neighborContactLabels" type="checkbox"> Afficher l’indice de compatibilité géométrique (%) à côté du bloc source</label><details class="neighborhood-method"><summary>Calcul du score et méthode</summary><p class="note neighborhood-score-note">Cohérence du voisinage = 100 × fraction des liens voisins cohérents × qualité moyenne des paires. Les extrémités ouvertes pénalisent les suites courtes. C’est un indice exploratoire, pas une probabilité d’emboîtement. Recherche sur les meilleurs candidats calculés et une extension locale d’un pas ; indépendante du paquet affiché. Les zones de couches voisines peuvent se recouvrir. Le tri par position suit un ordre angulaire estimé autour du centre du fragment.</p></details>
     </div>
    </details>
    <details id="neighborGroupingSettings">
     <summary>Regroupement</summary>
     <div class="row neighborhood-group-controls"><label><input id="neighborGroupSimilar" type="checkbox"> Regrouper les zones semblables</label><label>Recouvrement minimal · %<input id="neighborGroupThreshold" type="number" min="1" max="100" step="1" value="70" disabled title="Points communs divisés par l’union des points (Jaccard), sur chacun des deux fragments. Chaque membre est comparé à une même zone de référence."></label><button id="neighborAutoThreshold" type="button" disabled>Estimer automatiquement</button><button id="neighborAutoCancel" type="button" hidden>Annuler l’estimation</button></div>
     <p id="neighborAutoStatus" class="note" role="status"></p><details class="neighborhood-method"><summary>Comment le seuil automatique est estimé</summary><p class="note">Analyse des seuils de 1 à 100 % avec les zones de cette paire. La proposition favorise une plage de regroupements stables et une couverture spatiale majoritaire sur les deux fragments. La taille des cellules 3D est déduite de l’espacement local des points. Les groupes tous isolés et les fusions globales peu cohérentes sont écartés. Ce seuil est une estimation exploratoire, pas une garantie d’emboîtement ; il reste modifiable manuellement. Aucun maillage ni nombre de polygones n’est inventé.</p></details><p class="note">Le nombre de résultats est réglable dans le panneau Correspondances. Selon l’ordre du tableau, puis fusion par proximité sur les deux fragments et même sens du contour. Cliquez sur une grande zone dans la scène des fragments pour l’isoler ici.</p><p id="neighborGroupingInfo" class="note" role="status"></p>
    </details>
    <details id="neighborRankingSettings">
     <summary>Classement avancé</summary>
     <details id="neighborPriorities"><summary>Priorités du classement</summary><div id="neighborPriorityFields"></div><button id="neighborApplyPriorities">Appliquer l’ordre manuel</button><button id="neighborSuggestPriorities">Suggérer l’ordre avec la GT</button><p id="neighborPriorityStatus" class="note" role="status"></p><p class="note">La compatibilité géométrique est comparée à sa valeur exacte. Les autres critères utilisent des tranches de 5 points sur 100. Le critère suivant départage les ex æquo. Pour les distances moyennes, la note est 100 ÷ (1 + distance).</p></details>
     <details id="neighborWeights"><summary>Classement pondéré</summary><div id="neighborWeightFields"></div><button id="neighborApplyWeights">Appliquer les poids</button><button id="neighborSuggestWeights">Suggérer les poids avec la GT</button><button id="neighborSaveWeightPreset" disabled>Sauvegarder la suggestion GT</button><button id="neighborLoadWeightPreset">Charger une suggestion GT</button><input type="file" id="neighborWeightPresetFile" accept=".json,application/json" hidden><p id="neighborWeightStatus" class="note" role="status"></p><details id="neighborWeightDetails" hidden><summary>Détail de la note pondérée</summary><p id="neighborWeightDetailLabel" class="note"></p><div class="neighborhood-table comparison-table"><table><thead><tr><th>Critère</th><th>Groupe sélectionné</th><th>Premier du tableau</th></tr></thead><tbody id="neighborWeightDetailRows"></tbody></table></div></details><p class="note">La suggestion GT réserve au moins ${minimumSuggestedZoneWeight} % à chaque critère. En réglage manuel, un poids de 0 désactive le critère. Les poids sont ramenés à un total de 100 %. Chaque critère est converti en percentile parmi les zones ou groupes classés. Un critère manquant apporte 0 à la note. Le classement est actualisé quand les indices géométriques sont prêts.</p></details>
    </details>
   </aside>
  </div>`;
 document.body.append(dialog);
 const tableResize=installNeighborhoodTableResize(dialog,$('neighborTable'),$('neighborTableResize'));
 function setSettingsOpen(open){
  $('neighborSettings').hidden=!open;
  dialog.classList.toggle('settings-open',open);
  $('neighborSettingsToggle').setAttribute('aria-expanded',String(open));
 }
 $('neighborSettingsToggle').onclick=()=>setSettingsOpen($('neighborSettings').hidden);
 externalizeDialog(dialog,{title:'TABULA AUGUSTODUNI — Zones de correspondances cohérentes',opened:()=>{animationOwner.cancelAnimationFrame?.(animationId);animating=false;const pose=view?cameraState(view.camera,view.controls):null;draw(false);if(view)restoreCamera(pose,view.camera,view.controls);animate();}});
 let largeGroups=[],isolatedGroup=null,aggregateCount=50,animationOwner=window,animationId=0;
 let serial=0,result=null,context=null,index=0,display=false,view=null,animating=false,groupingSerial=0,appliedGroupThreshold=70,contactRun=0,sortRun=0,contactTask=null,estimationSerial=0,appliedEstimate=null;
 for(const [value,label]of Object.entries({...zoneOrderNames,priority:'Hiérarchie des priorités',weighted:'Note pondérée décroissante'})){const option=document.createElement('option');option.value=value;option.textContent=label;$('neighborOrder').append(option);}
 let manualPriorities=defaultZonePriorities.slice(),priorities=manualPriorities.slice();
 let suggestionRun=0,suggesting=null,prioritySource='manual';
 let appliedWeights=defaultZoneWeights.slice(),weightSource='manual',gtWeightReport='';
 let gtWeightPreset=null,weightPresetBusy=false;
 const fields=$('neighborPriorityFields'),priorityStatus=$('neighborPriorityStatus');
 const prioritySelects=defaultZonePriorities.map((_,i)=>{
  const label=document.createElement('label'),select=document.createElement('select');
  label.textContent=`Priorité ${i+1}`;
  for(const [value,name] of Object.entries(zoneCriteria)){
   const option=document.createElement('option');option.value=value;option.textContent=name;select.append(option);
  }
  select.value=manualPriorities[i];
  select.onchange=()=>{
   const other=manualPriorities.indexOf(select.value);
   if(other<0)return;
   [manualPriorities[i],manualPriorities[other]]=[manualPriorities[other],manualPriorities[i]];
   syncPriorityFields();
   priorityStatus.textContent='Ordre manuel modifié. Appliquez-le pour reclasser les zones.';
  };
  label.append(select);fields.append(label);return select;
 });
 function syncPriorityFields(){prioritySelects.forEach((select,i)=>select.value=manualPriorities[i]);}
 const weightStatus=$('neighborWeightStatus'),weightFields=$('neighborWeightFields');
 const weightInputs=defaultZonePriorities.map((criterion,i)=>{
  const label=document.createElement('label'),input=document.createElement('input');
  label.textContent=zoneCriteria[criterion];input.type='number';input.min='0';input.max='100';input.step='any';input.required=true;
  input.value=String(defaultZoneWeights[i]);
  input.oninput=()=>{weightInputs[0].setCustomValidity('');weightStatus.textContent='Poids modifiés. Appliquez-les pour reclasser les zones.';};
  input.onkeydown=event=>{if(event.key==='Enter'&&!event.repeat&&!event.isComposing){event.preventDefault();event.stopPropagation();void $('neighborApplyWeights').onclick();}};
  label.append(input);weightFields.append(label);return input;
 });
 function stopSuggestion(){
  suggestionRun++;suggesting=null;
  $('neighborSuggestPriorities').textContent='Suggérer l’ordre avec la GT';
  $('neighborSuggestWeights').textContent='Suggérer les poids avec la GT';
 }
 function resetSuggestion(){
  stopSuggestion();
  if(prioritySource==='gt'){
   priorities=manualPriorities.slice();prioritySource='manual';
  }
  priorityStatus.textContent='';weightStatus.textContent=weightSource==='gt'?gtWeightReport:'';
 }
 async function applyPriorities(order,source){
  priorities=order.slice();prioritySource=source;
  $('neighborOrder').value='priority';
  await $('neighborOrder').onchange();
 }
 async function applyWeights(weights,source){
  appliedWeights=weights.slice();weightSource=source;
  $('neighborOrder').value='weighted';
  await $('neighborOrder').onchange();
 }
 function setWeightPreset(preset){
  gtWeightPreset=preset;
  $('neighborSaveWeightPreset').disabled=weightPresetBusy||!preset;
 }
 function presetReport(preset,title){
  if(!preset.validation)return preset.legacyReport?`${title} Rapport d’origine · ${preset.legacyReport}`:title;
  const {hits,folds,total,top,tested,coverage}=preset.validation;
  return `${title} Validation sur la GT d’origine, sans fragments communs. Une bonne zone dans les ${top} premières pour ${hits} / ${folds} paires évaluées parmi ${total}. ${tested.toLocaleString('fr-FR')} jeux de poids testés.${coverage?' '+coverage+'.':''}`;
 }
 async function useWeightPreset(preset,title){
  setWeightPreset(preset);
  const weights=defaultZonePriorities.map(key=>preset.weights[key]);
  weightInputs[0].setCustomValidity('');
  weightInputs.forEach((input,i)=>input.value=String(weights[i]));
  await applyWeights(weights,'gt');
  gtWeightReport=presetReport(preset,title);weightStatus.textContent=gtWeightReport;
 }
 function setWeightPresetBusy(busy){
  weightPresetBusy=busy;
  $('neighborSaveWeightPreset').disabled=busy||!gtWeightPreset;
  $('neighborLoadWeightPreset').disabled=busy;
 }
 $('neighborSaveWeightPreset').onclick=async()=>{
  if(weightPresetBusy||!gtWeightPreset)return;
  setWeightPresetBusy(true);
  try{
   const saved=await saveZoneWeightPreset(gtWeightPreset);
   weightStatus.textContent=`${saved?'Suggestion GT sauvegardée.':'Téléchargement de la suggestion GT lancé.'} ${weightSource==='gt'?gtWeightReport:''}`.trim();
  }catch(error){if(error.name!=='AbortError')weightStatus.textContent=error.message;}
  finally{setWeightPresetBusy(false);}
 };
 async function importWeightPreset(file){
  const preset=await loadZoneWeightPreset(file);
  stopSuggestion();
  await useWeightPreset(preset,`Suggestion GT chargée · ${file.name??'poids des zones'}.`);
 }
 $('neighborLoadWeightPreset').onclick=async()=>{
  if(weightPresetBusy)return;
  setWeightPresetBusy(true);
  try{
   const file=await chooseNativeGTFile();
   if(file?.cancelled)return;
   if(file)await importWeightPreset(file);else $('neighborWeightPresetFile').click();
  }catch(error){weightStatus.textContent=error.message;}
  finally{setWeightPresetBusy(false);}
 };
 $('neighborWeightPresetFile').onchange=async event=>{
  const file=event.target.files?.[0];
  if(!file||weightPresetBusy)return;
  setWeightPresetBusy(true);
  try{await importWeightPreset(file);}
  catch(error){weightStatus.textContent=error.message;}
  finally{event.target.value='';setWeightPresetBusy(false);}
 };
 $('neighborApplyPriorities').onclick=async()=>{
  stopSuggestion();
  priorityStatus.textContent='Ordre manuel appliqué.';
  await applyPriorities(manualPriorities,'manual');
 };
 $('neighborApplyWeights').onclick=async()=>{
  weightInputs[0].setCustomValidity('');
  const invalid=weightInputs.find(input=>!input.checkValidity());
  if(invalid){invalid.reportValidity();return;}
  const weights=weightInputs.map(input=>input.value===''?NaN:Number(input.value));
  try{
   const effective=normalizeZoneWeights(weights);
   stopSuggestion();
   if(weightSource==='gt'&&weights.every((value,i)=>value===appliedWeights[i])){
    await applyWeights(weights,'gt');
    weightStatus.textContent=gtWeightReport||'Poids GT appliqués.';
    return;
   }
   await applyWeights(weights,'manual');
   weightStatus.textContent='Poids appliqués · '+effective.map((v,i)=>`${zoneCriteria[defaultZonePriorities[i]]} ${(100*v).toLocaleString('fr-FR',{maximumFractionDigits:1})} %`).join(' · ');
  }catch(error){weightInputs[0].setCustomValidity(error.message);weightInputs[0].reportValidity();weightStatus.textContent=error.message;}
 };
 async function suggestRanking(mode){
  const weighted=mode==='weighted',status=weighted?weightStatus:priorityStatus,button=$(weighted?'neighborSuggestWeights':'neighborSuggestPriorities');
  if(suggesting){
   const previous=suggesting;
   (previous==='weighted'?weightStatus:priorityStatus).textContent='Recherche annulée.';
   stopSuggestion();
   if(previous===mode)return;
  }
  if(!result?.sourceBlocks.length)return;
  const data=result,own=++suggestionRun,stop=()=>own!==suggestionRun||data!==result;
  suggesting=mode;button.textContent='Annuler la recherche';
  status.textContent='Lecture des zones annotées de la GT…';
  try{
   const suggestion=await suggestPriorities(context,{mode,minSize:data.minSize,tolerance:context.contactTolerance,cancelled:stop,
    progress:value=>{if(!stop())status.textContent=value;}});
   if(stop())return;
   if(weighted){
    const settings={...context.metricSettings,minSize:data.minSize,tolerance:context.contactTolerance,
     excludedFragments:context.models.map(m=>m.state.entry.name),trainingFragments:suggestion.trainingFragments};
    const preset=createZoneWeightPreset(suggestion.weights,{validation:suggestion,settings});
    await useWeightPreset(preset,'Poids GT appliqués.');
   }else{
    await applyPriorities(suggestion.order,'gt');
    if(stop())return;
    status.textContent=`Ordre GT appliqué · ${suggestion.order.map(key=>zoneCriteria[key]).join(' → ')}. Validation sans fragments communs. Une bonne zone dans les 5 premières pour ${suggestion.hits} / ${suggestion.folds} paires évaluées parmi ${suggestion.total}. ${suggestion.tested.toLocaleString('fr-FR')} ordres testés. ${suggestion.coverage}.`;
   }
  }catch(error){if(!stop())status.textContent=error.message;}
  finally{if(!stop())stopSuggestion();}
 }
 $('neighborSuggestPriorities').onclick=()=>suggestRanking('priority');
 $('neighborSuggestWeights').onclick=()=>suggestRanking('weighted');

 function prioritySort(blocks,ctx){return orderZonePriorities(blocks,priorities,ctx.priorityDistances);}
 function weightedSort(blocks,ctx){return orderZoneWeights(blocks,appliedWeights,ctx.priorityDistances);}

 async function sortedBlocks(blocks,ctx,cancelled){if(cancelled())throw Error('Tri annulé.');const order=$('neighborOrder').value;if(order==='priority')return prioritySort(blocks,ctx);if(order==='weighted')return weightedSort(blocks,ctx);if(order.startsWith('geometry')){const known=blocks.filter(b=>Number.isFinite(b.mechanicalContact?.score)).length;$('neighborGroupingInfo').textContent=`Tri des indices disponibles · ${known} / ${blocks.length} calculés · aucun nouveau calcul · indices non calculés ou indéterminés en fin de liste.`;}return orderZones(blocks,ctx.sets,ctx.raws,order);}

 const countInput=$('neighborAggregateCount');if(!countInput.value)countInput.value='50';
 function updateAggregateLabel(){const n=Number(countInput.value);if(!Number.isSafeInteger(n)||n<1)return false;countInput.setCustomValidity('');$('neighborAggregateLabel').textContent=`Afficher les grandes zones des ${n} premiers résultats`;return true;}
 function applyAggregateCount(rebuild=true){if(!updateAggregateLabel()){countInput.setCustomValidity('Choisissez un nombre entier de résultats, au moins 1.');countInput.reportValidity();return false;}const n=Number(countInput.value);if(n!==aggregateCount){aggregateCount=n;if(rebuild&&$('neighborAggregateShow').checked)aggregate();}return true;}
 countInput.oninput=()=>{countInput.setCustomValidity('');if(updateAggregateLabel()&&Number(countInput.value)!==aggregateCount)$('neighborAggregateStatus').textContent='Nombre modifié · appuyez sur Entrée ou quittez le champ pour appliquer.';};
 countInput.onchange=applyAggregateCount;countInput.onkeydown=e=>{if(e.key!=='Enter')return;e.preventDefault();e.stopPropagation();if(!e.repeat&&!e.isComposing)applyAggregateCount();};updateAggregateLabel();
 function aggregate(){
  const previous=isolatedGroup;isolatedGroup=null;
  const count=Math.min(aggregateCount,result?.blocks.length??0);
  const groups=count?groupNearbyZones(result.blocks,context.sets,context.raws,count):[];
  largeGroups=context?.keepZone?groups.filter(context.keepZone):groups;
  const removed=groups.length-largeGroups.length;
  const status=largeGroups.length?`${count} premiers résultats · ${largeGroups.length} grandes zones · proximité F1/F2 ${largeGroups[0].tolerances.map(v=>v.toLocaleString('fr-FR',{maximumSignificantDigits:3})).join(' / ')} unités source. Cliquez sur une couleur pour isoler la zone.`:count?'Aucune grande zone retenue.':'Recherchez d’abord des zones.';
  $('neighborAggregateStatus').textContent=status+(removed?` ${removed} grandes zones trop droites écartées.`:'');
  if(previous){isolatedGroup=largeGroups.find(g=>g.memberZoneIds.includes(previous.memberZoneIds[0]))??null;if(dialog.open)draw(false);}
  onDisplay();
 }
 $('neighborAggregateShow').onchange=()=>{if($('neighborAggregateShow').checked){if(!applyAggregateCount(false)){$('neighborAggregateShow').checked=false;return;}aggregate();}else{largeGroups=[];isolatedGroup=null;onDisplay();}};
 function resetAggregate(){largeGroups=[];isolatedGroup=null;$('neighborAggregateShow').checked=false;$('neighborAggregateStatus').textContent='';}
 $('neighborOrder').onchange=async()=>{if(!result)return;confidence.invalidate();const own=++sortRun,data=result,ctx=context;try{const sorted=await sortedBlocks(data.blocks,ctx,()=>own!==sortRun||result!==data);if(own!==sortRun||result!==data)return;data.blocks=sorted;if($('neighborAggregateShow').checked)aggregate();index=0;display=true;$('neighborShowSelection').checked=true;draw(false);onDisplay();}catch(error){if(error.message!=='Tri annulé.')$('neighborGroupingInfo').textContent=error.message;}};

 async function rebuildGrouping(keepSelection=true){
  if(!result||!context)return;$('neighborAutoThreshold').disabled=result.sourceBlocks.length<2;const data=result,ctx=context,ticket=++groupingSerial,threshold=appliedGroupThreshold/100;
  if($('neighborGroupSimilar').checked&&(!Number.isFinite(threshold)||threshold<=0||threshold>1)){$('neighborGroupThreshold').setCustomValidity('Choisissez un pourcentage de 1 à 100.');$('neighborGroupThreshold').reportValidity();return;}
  $('neighborGroupThreshold').setCustomValidity('');$('neighborGroupThreshold').disabled=!$('neighborGroupSimilar').checked;
  const cancelled=()=>ticket!==groupingSerial||result!==data;
  const progress=text=>{if(!cancelled())$('neighborGroupingInfo').textContent=text;};
  const grouped=$('neighborGroupSimilar').checked;
  const blocks=grouped?await groupSimilarZones(data.sourceBlocks,ctx.sets,ctx.raws,{threshold,priority:100,cancelled,progress}):data.sourceBlocks;
  if(cancelled())return;
  const eligible=await filterStraightZones(blocks,ctx.keepZone,{cancelled,progress:text=>{
   progress(text);
   if(!cancelled()&&$('neighborRun').disabled)$('neighborStatus').textContent=text;
  }});
  if(cancelled())return;
  confidence.invalidate();
  const current=data.blocks[index],selectedReference=keepSelection?(current?.isGroup?current.referenceZoneId:current?.zoneId):null;
  const ranked=await sortedBlocks(eligible,ctx,cancelled);
  if(cancelled())return;
  data.skippedStraightZones=blocks.length-eligible.length;
  data.blocks=ranked;
  const found=selectedReference==null?-1:ranked.findIndex(b=>b.isGroup?b.memberZoneIds.includes(selectedReference):b.zoneId===selectedReference);
  index=found<0?0:found;
  display=(keepSelection?display:true)&&Boolean(ranked.length);$('neighborShowSelection').checked=display;
  const summary=grouped?`${ranked.length} groupes issus de ${data.sourceBlocks.length} zones · recouvrement ≥ ${(threshold*100).toFixed(0)} % sur chaque fragment.`:`${ranked.length} zones retenues.`;
  $('neighborGroupingInfo').textContent=summary+(data.skippedStraightZones?` ${data.skippedStraightZones} zones trop droites écartées.`:'');
  if($('neighborAggregateShow').checked)aggregate();
  if(dialog.open){
   if(ranked.length)draw(!$('neighborOrder').value.startsWith('geometry'));
   else open();
  }
  onDisplay();prepareAllContacts();
 }
 async function updateGrouping(){try{await rebuildGrouping();}catch(error){if(!['Regroupement annulé.','Filtrage des zones annulé.','Tri annulé.'].includes(error.message))$('neighborGroupingInfo').textContent=error.message;}}
 $('neighborGroupSimilar').onchange=()=>{appliedEstimate=null;estimationSerial++;$('neighborAutoCancel').hidden=true;$('neighborAutoThreshold').disabled=!result||result.sourceBlocks.length<2;$('neighborGroupThreshold').disabled=!$('neighborGroupSimilar').checked;updateGrouping();};
 $('neighborGroupThreshold').title+=' Appuyez sur Entrée pour appliquer une nouvelle valeur.';
 $('neighborGroupThreshold').oninput=()=>{if(!$('neighborAutoCancel').hidden){estimationSerial++;$('neighborAutoCancel').hidden=true;$('neighborAutoThreshold').disabled=!result||result.sourceBlocks.length<2;$('neighborAutoStatus').textContent='Estimation interrompue · valeur manuelle non appliquée.';prepareAllContacts();}$('neighborGroupThreshold').setCustomValidity('');$('neighborGroupingInfo').textContent=`Nouvelle valeur non appliquée · appuyez sur Entrée pour recalculer les groupes. Seuil appliqué : ${appliedGroupThreshold} %.`;};
 $('neighborGroupThreshold').onkeydown=e=>{if(e.key!=='Enter')return;e.preventDefault();e.stopPropagation();if(e.repeat||e.isComposing)return;const input=$('neighborGroupThreshold'),value=Number(input.value);if(!Number.isFinite(value)||value<1||value>100){input.setCustomValidity('Choisissez un pourcentage de 1 à 100.');input.reportValidity();return;}input.setCustomValidity('');appliedEstimate=null;estimationSerial++;$('neighborAutoCancel').hidden=true;$('neighborAutoThreshold').disabled=!result||result.sourceBlocks.length<2;$('neighborAutoStatus').textContent='Seuil manuel · '+value+' %.';appliedGroupThreshold=value;updateGrouping();};

 $('neighborAutoThreshold').onclick=async()=>{
  if(!result?.sourceBlocks?.length||!context)return;const data=result,ctx=context,own=++estimationSerial;contactRun++;contactTask=null;$('neighborAutoThreshold').disabled=true;$('neighborAutoCancel').hidden=false;$('neighborAutoCancel').disabled=false;$('neighborAutoStatus').textContent='Analyse géométrique du recouvrement…';
  try{const estimate=await estimateAutomaticOverlap(data.sourceBlocks,ctx.sets,ctx.raws,{cancelled:()=>own!==estimationSerial||result!==data||context!==ctx,progress:(n,total,text)=>{if(own===estimationSerial)$('neighborAutoStatus').textContent=`${text} · ${(100*n/Math.max(1,total)).toFixed(0)} %`;}});if(own!==estimationSerial||result!==data)return;
   if(!estimate.found){$('neighborAutoStatus').textContent=estimate.reason;return;}
   $('neighborAutoCancel').hidden=true;$('neighborAutoCancel').disabled=true;appliedEstimate=estimate;appliedGroupThreshold=estimate.threshold;$('neighborGroupThreshold').value=String(estimate.threshold);$('neighborGroupSimilar').checked=true;await rebuildGrouping();if(own!==estimationSerial||result!==data)return;
   const steps=estimate.geometry.map(g=>g.step.toLocaleString('fr-FR',{maximumSignificantDigits:4})).join(' / '),stability=estimate.exact?`groupes identiques de ${estimate.low} à ${estimate.high} %`:`accord ajusté ≥ ${estimate.stability.toFixed(3)} entre ${estimate.low} et ${estimate.high} %`;
   $('neighborAutoStatus').textContent=`Seuil estimé : ${estimate.threshold} % · ${estimate.backend==='cpp'?'C++':'mode compatible'} · ${estimate.evaluation?.groupingPasses??100} regroupements calculés pour 100 seuils · ${stability} · ${estimate.groups} groupes · ${estimate.covered}/${estimate.count} zones regroupées · recouvrement spatial moyen ${(100*estimate.spatialMean).toFixed(1)} % · cellules F1/F2 ${steps} unités source. Estimation, sans garantie de correspondance.`;
  }catch(error){if(own===estimationSerial&&result===data)$('neighborAutoStatus').textContent=error.message;}
  finally{if(result===data&&own===estimationSerial){$('neighborAutoThreshold').disabled=data.sourceBlocks.length<2;$('neighborAutoCancel').hidden=true;prepareAllContacts();}}
 };
 $('neighborAutoCancel').onclick=()=>{estimationSerial++;$('neighborAutoStatus').textContent='Estimation annulée · seuil précédent conservé.';$('neighborAutoCancel').hidden=true;$('neighborAutoThreshold').disabled=!result||result.sourceBlocks.length<2;prepareAllContacts();};
 const heading=dialog.querySelector('.neighborhood-heading');heading.tabIndex=0;heading.title='Glissez cette barre pour déplacer la fenêtre';let windowDrag=null;
 function place(left,top){const r=dialog.getBoundingClientRect();dialog.style.margin='0';dialog.style.right='auto';dialog.style.bottom='auto';dialog.style.left=Math.max(0,Math.min(innerWidth-r.width,left))+'px';dialog.style.top=Math.max(0,Math.min(innerHeight-r.height,top))+'px';}
 heading.addEventListener('pointerdown',e=>{if(dialog.classList.contains('detached-panel')||e.button!==0||e.target.closest('button,input,select,a'))return;const r=dialog.getBoundingClientRect();windowDrag={x:e.clientX,y:e.clientY,left:r.left,top:r.top};heading.setPointerCapture(e.pointerId);e.preventDefault();});
 heading.addEventListener('pointermove',e=>{if(windowDrag)place(windowDrag.left+e.clientX-windowDrag.x,windowDrag.top+e.clientY-windowDrag.y);});
 for(const event of ['pointerup','pointercancel'])heading.addEventListener(event,()=>windowDrag=null);
 heading.addEventListener('keydown',e=>{if(!e.altKey||!e.key.startsWith('Arrow'))return;e.preventDefault();e.stopPropagation();const r=dialog.getBoundingClientRect();place(r.left+(e.key==='ArrowLeft'?-10:e.key==='ArrowRight'?10:0),r.top+(e.key==='ArrowUp'?-10:e.key==='ArrowDown'?10:0));});
 window.addEventListener('resize',()=>{if(dialog.open&&dialog.style.left){const r=dialog.getBoundingClientRect();place(r.left,r.top);}});

 function dispose(root){for(const child of [...root.children]){child.geometry?.dispose();child.material?.dispose();root.remove(child);}}
 function initView(){if(view)return;const scene=new THREE.Scene();scene.background=new THREE.Color('#141d20');const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));$('neighborViewport').append(renderer.domElement);const label=document.createElement('span');label.id='neighborContactLabel';label.className='contact-scene-label';label.hidden=true;$('neighborViewport').append(label);const camera=new THREE.PerspectiveCamera(36,1,.001,100000);camera.up.set(0,0,1);const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;const root=new THREE.Group();scene.add(root);const guides=installSceneGuides(scene);guides.setPreferences({showGrid:true,showAxes:true,showBase:false});view={scene,renderer,camera,controls,root,guides,bounds:new THREE.Box3()};new ResizeObserver(()=>{const el=$('neighborViewport');if(!el.clientWidth||!el.clientHeight)return;renderer.setSize(el.clientWidth,el.clientHeight);camera.aspect=el.clientWidth/el.clientHeight;camera.updateProjectionMatrix();}).observe($('neighborViewport'));}
 function animate(){if(!dialog.open){animating=false;return;}animating=true;view.controls.update();view.renderer.render(view.scene,view.camera);positionContactLabel($('neighborContactLabel'),view.contactAnchor,view.root,view.camera,$('neighborViewport'),$('neighborContactLabels').checked);animationOwner=dialog.ownerDocument?.defaultView??window;animationId=(animationOwner.requestAnimationFrame??requestAnimationFrame).call(animationOwner,animate);}
 function frame(){if(!view||view.bounds.isEmpty())return;const viewport=$('neighborViewport'),span=view.bounds.getSize(new THREE.Vector3()),center=view.bounds.getCenter(new THREE.Vector3());view.camera.aspect=Math.max(1,viewport.clientWidth)/Math.max(1,viewport.clientHeight);const vertical=span.y*2/Math.sqrt(5)+span.z/Math.sqrt(5),depth=(span.y/Math.sqrt(5)+span.z*2/Math.sqrt(5))/2,distance=Math.max(vertical,span.x/view.camera.aspect,1)/(2*Math.tan(THREE.MathUtils.degToRad(36)/2))*1.25+depth;view.controls.target.copy(center);view.camera.position.copy(center).addScaledVector(new THREE.Vector3(0,-1,2).normalize(),distance);view.camera.near=Math.max(span.length()/10000,1e-5);view.camera.far=Math.max(distance*30,100);view.camera.updateProjectionMatrix();view.controls.update();}

 function worldPoint(f,id){const state=context.models[f].state;return new THREE.Vector3(state.raw[id*3]-state.center[0],state.raw[id*3+1]-state.center[1],state.raw[id*3+2]-state.center[2]+(state.bands.ids[id]-(state.count-1)/2)*state.gap).applyMatrix4(context.poses[f]);}
 async function calculateContact(block,ctx=context){if(block.mechanicalContact)return;if(block.contactPromise)return block.contactPromise;block.contactPromise=(async()=>{try{block.mechanicalContact=await zoneContact(block,ctx.patchMaps,ctx.raws,ctx.models.map(m=>m.state.center),ctx.models.map(m=>m.rotationZ??0),ctx.contactTolerance??.1);}catch(error){block.mechanicalContact={error:error.message};}finally{delete block.contactPromise;}if(result?.blocks[index]===block&&dialog.open){draw(false);onDisplay();}})();return block.contactPromise;}

 function prepareAllContacts(){if(!result?.blocks.length)return;const data=result,ctx=context,generation=groupingSerial;if(contactTask?.data===data&&contactTask?.generation===generation)return;const own=++contactRun,selected=data.blocks[index],blocks=[selected,...data.blocks.filter(b=>b!==selected)],task={data,generation};contactTask=task;let painted=0;
 task.promise=completeBlockContacts(blocks,{calculate:block=>calculateContact(block,ctx),cancelled:()=>own!==contactRun||result!==data||groupingSerial!==generation,progress:(done,total,block)=>{if(own!==contactRun||result!==data)return;$('neighborContactProgress').textContent=`Compatibilité géométrique · ${done.toLocaleString('fr-FR')} / ${total.toLocaleString('fr-FR')} · ${(100*done/total).toFixed(0)} %${done===total?' · terminé':''}`;if(dialog.open&&(Date.now()-painted>80||done===total)){renderRows();painted=Date.now();}if(dialog.open&&block===data.blocks[index]){draw(false);onDisplay();}}}).then(finished=>{if(!finished||own!==contactRun||result!==data)return;const order=$('neighborOrder').value;if(order.startsWith('geometry')||order==='priority'||order==='weighted'){const selected=data.blocks[index];data.blocks=order==='priority'?prioritySort(data.blocks,ctx):order==='weighted'?weightedSort(data.blocks,ctx):orderZones(data.blocks,ctx.sets,ctx.raws,order);index=Math.max(0,data.blocks.indexOf(selected));if($('neighborAggregateShow').checked)aggregate();if(dialog.open){renderRows();$('neighborCount').textContent=`${selected.isGroup?'Groupe G':'Zone '}${selected.zoneId} · ${index+1} / ${data.blocks.length}`;$('neighborPrevious').disabled=index===0;$('neighborNext').disabled=index===data.blocks.length-1;}}}).catch(error=>{if(own===contactRun)$('neighborContactProgress').textContent=error.message;}).finally(()=>{if(contactTask===task)contactTask=null;});
 }

 function draw(computeContact=true){if(!result?.blocks.length)return;initView();dispose(view.root);const block=isolatedGroup??result.blocks[index];
  $('neighborSelectionEmpty').hidden=true;
  $('neighborZoneDetails').hidden=false;
  $('neighborLegend').hidden=Boolean(block.isSpatialGroup);
  $('neighborFrame').disabled=false;
  $('neighborOrder').disabled=false;
  $('neighborSelectionSummary').textContent=`${block.pairs.length.toLocaleString('fr-FR')} paires · cohérence ${formatRank(block.score)} % · ${context.models[0].width} / ${context.models[1].width} couches Z`;
if(block.isSpatialGroup){const scores=block.members.map(b=>b.mechanicalContact?.score).filter(Number.isFinite);block.contactRange=scores.length?[Math.min(...scores),Math.max(...scores)]:null;}if(computeContact&&!block.isSpatialGroup)calculateContact(block);const ids=blockPointIndices(block,context.sets),bounds=ids.map((points,f)=>new THREE.Box3().setFromPoints(points.map(i=>worldPoint(f,i)))),centers=bounds.map(b=>b.getCenter(new THREE.Vector3())),widths=bounds.map(b=>b.getSize(new THREE.Vector3()).x),gap=Math.max(...widths,1)*.25;view.contactAnchor=null;view.bounds.makeEmpty();for(let f=0;f<2;f++){const x=f===0?-(widths[0]+gap)/2:(widths[1]+gap)/2,positions=[];for(const i of ids[f]){const v=worldPoint(f,i);v.x+=x-centers[f].x;v.y-=centers[f].y;positions.push(v.x,v.y,v.z);view.bounds.expandByPoint(v);}if(f===0&&positions.length){view.contactAnchor=[0,0,0];for(let i=0;i<positions.length;i++)view.contactAnchor[i%3]+=positions[i]/(positions.length/3);}const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));view.root.add(new THREE.Points(geometry,new THREE.PointsMaterial({color:block.isSpatialGroup?block.color:f?0xe9b866:0x55ddff,size:3,sizeAttenuation:false})));}$('neighborContactLabel').textContent=Number.isFinite(block.mechanicalContact?.score)?`Indice de compatibilité géométrique : ${block.mechanicalContact.score.toFixed(1)} %`:'';if(!Number.isFinite(block.mechanicalContact?.score))view.contactAnchor=null;view.guides.update([view.bounds.min.toArray(),view.bounds.max.toArray()],[0,0,0]);$('neighborSource').textContent='Provenance : '+context.qualityLabel+' · seuil de paire '+(result.minQuality*100).toFixed(1)+' %.';$('neighborCount').textContent=`${block.isSpatialGroup?'Grande zone ':block.isGroup?'Groupe G':'Zone '}${block.zoneId} · ${block.isSpatialGroup?largeGroups.indexOf(block)+1:index+1} / ${block.isSpatialGroup?largeGroups.length:result.blocks.length}`;$('neighborMembers').hidden=!block.isGroup;$('neighborMembersText').textContent=block.isSpatialGroup?'Zones '+block.memberZoneIds.join(', ')+'. Rangs sélectionnés : '+block.sourceRanks.join(', ')+'. Fusion par proximité sur les deux fragments.':block.isGroup?'Zones '+block.memberZoneIds.join(', ')+'. Recouvrement minimal avec la référence : '+(block.minSimilarity*100).toFixed(1)+' %. Décochez le regroupement pour consulter les zones d’origine.':'';$('neighborDescription').textContent=`${block.isGroup?block.memberZoneIds.length+' zones regroupées · ':''}Cohérence ${block.score.toFixed(1)} % · ${block.pairs.length} paires · liens cohérents ${block.supported}/${block.possible} · largeur Z ${context.models[0].width} / ${context.models[1].width} couches. F1 cyan à gauche (${ids[0].length} points) · F2 ocre à droite (${ids[1].length} points). Zones séparées visuellement en XY ; orientations et Z conservés. ${block.isSpatialGroup?'Indices géométriques des membres : '+(block.contactRange?block.contactRange.map(v=>v.toFixed(1)+' %').join(' à '):'non disponibles')+' ; aucun score fusionné inventé.':block.mechanicalContact?contactText(block.mechanicalContact):''}`;const previous=block.isSpatialGroup?'Grande zone précédente':block.isGroup?'Groupe précédent':'Zone précédente';
  const next=block.isSpatialGroup?'Grande zone suivante':block.isGroup?'Groupe suivant':'Zone suivante';
  for(const [id,label,key] of [['neighborPrevious',previous,'←'],['neighborNext',next,'→']]){
   $(id).setAttribute('aria-label',label);$(id).title=label+' · '+key;
  }
  $('neighborExport').textContent=block.isGroup?'Exporter ce groupe JSON':'Exporter cette zone JSON';$('neighborOrderLabel').textContent=block.isGroup?'Ordre des groupes':'Ordre des zones';$('neighborPrevious').disabled=block.isSpatialGroup?largeGroups.indexOf(block)===0:index===0;$('neighborNext').disabled=block.isSpatialGroup?largeGroups.indexOf(block)===largeGroups.length-1:index===result.blocks.length-1;renderRows();frame();}
 function renderWeightedDetails(order){
  const current=isolatedGroup??result.blocks[index],first=result.blocks[0],detail=$('neighborWeightDetails');
  detail.hidden=order!=='weighted'||!current?.weightedDetail||!first?.weightedDetail;
  if(detail.hidden)return;
  const label=block=>`${block.isGroup?'Groupe G':'Zone '}${block.zoneId} · ${formatRank(block.weightedScore)} / 100`;
  $('neighborWeightDetailLabel').textContent=`${label(current)} ↔ ${label(first)}. Pour chaque critère, la cellule indique la mesure, le percentile et les points ajoutés à la note. Une distance plus faible est meilleure.`;
  $('neighborWeightDetailRows').replaceChildren(...defaultZonePriorities.map((key,i)=>{
   const tr=document.createElement('tr'),title=document.createElement('th');title.scope='row';
   title.textContent=`${zoneCriteria[key]} · ${formatRank(100*current.weightedDetail.weights[i])} %`;tr.append(title);
   for(const block of [current,first]){
    const {measured,percentiles,weights}=block.weightedDetail,c=document.createElement('td'),value=measured[i],rank=percentiles[i];
    c.textContent=`${value===null?'Indéterminé':i<2?formatRank(value,2)+' %':value.toLocaleString('fr-FR',{maximumSignificantDigits:7})} · ${formatRank(rank)} / 100 · ${formatRank(rank*weights[i],4)} pts`;
    tr.append(c);
   }
   return tr;
  }));
 }
 function formatRank(value,digits=1){
  return value.toLocaleString('fr-FR',{minimumFractionDigits:digits,maximumFractionDigits:digits});
 }
 function rankingCell(block,order){
 if(order==='weighted')return Number.isFinite(block.weightedScore)?formatRank(block.weightedScore):'—';
 if(order!=='priority'||isolatedGroup||!block.priorityDecision)return '—';
 return zoneCriteria[block.priorityDecision]??(block.priorityDecision==='id'?'Identifiant de zone':'Cohérence initiale');
 }
 function renderRows(){const order=$('neighborOrder').value;
 renderWeightedDetails(order);
 const ranking=$('neighborRankingHeader');
 ranking.hidden=order!=='priority'&&order!=='weighted';
 ranking.textContent=order==='weighted'?'Note pondérée / 100':'Départage';
 ranking.title=order==='weighted'?'Note calculée selon les poids appliqués':'Critère de départage avec la ligne suivante';
 const rows=isolatedGroup?.members??result.blocks,page=isolatedGroup?0:Math.floor(index/50),start=page*50,table=$('neighborTable');
 const scrollTop=table.scrollTop;
 $('neighborRows').replaceChildren(...rows.slice(start,isolatedGroup?rows.length:start+50).map((b,n)=>{const tr=document.createElement('tr');tr.tabIndex=0;const selected=!isolatedGroup&&start+n===index;tr.classList.toggle('selected',selected);if(selected)tr.setAttribute('aria-selected','true');for(const text of [(b.isGroup?'G':'')+b.zoneId,b.score.toFixed(1)+' %',!b.mechanicalContact?'Non calculé':b.mechanicalContact.error?'Indéterminé':b.mechanicalContact.matchedLayers===0?'Hors Z':b.mechanicalContact.score.toFixed(2)+' %',b.memberZoneIds?.length??1,(100*b.continuity).toFixed(1)+' %',(100*b.meanQuality).toFixed(1)+' %',rankingCell(b,order),b.pairs.length,b.layerRanges?b.layerRanges.map(r=>r[0]===r[1]?String(r[0]+1):`${r[0]+1}–${r[1]+1}`).join(' / '):`${b.layers[0]+1} / ${b.layers[1]+1}`,b.direction===1?'Même ordre':'Ordre inversé']){const td=document.createElement('td');td.textContent=text;tr.append(td);}tr.children[1].style.color=`hsl(${b.score*1.2} 75% 65%)`;tr.children[6].hidden=ranking.hidden;const choose=()=>{isolatedGroup=null;index=result.blocks.indexOf(b);display=true;$('neighborShowSelection').checked=true;draw();onDisplay();$('neighborViewport').focus({preventScroll:true});};tr.onclick=choose;tr.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose();}};return tr;}));
 table.scrollTop=scrollTop;
 }

 $('neighborContactLabels').onchange=()=>{if($('showContactPercent'))$('showContactPercent').checked=$('neighborContactLabels').checked;onDisplay();};
 function open(){if(!result)return;isolatedGroup=null;$('neighborContactLabels').checked=$('showContactPercent')?.checked??false;initView();if(!dialog.open)dialog.showModal();if(result.blocks.length)draw(!$('neighborOrder').value.startsWith('geometry'));else{
 dispose(view.root);view.bounds.makeEmpty();view.contactAnchor=null;$('neighborMembers').hidden=true;$('neighborContactProgress').textContent='';
 $('neighborRows').replaceChildren();$('neighborCount').textContent='Aucune zone';
 $('neighborSelectionSummary').textContent='Ajustez les seuils dans Correspondances pour relancer la recherche.';
 $('neighborZoneDetails').hidden=true;$('neighborSelectionEmpty').hidden=false;$('neighborLegend').hidden=true;
 $('neighborFrame').disabled=true;$('neighborOrder').disabled=true;

 $('neighborPrevious').disabled=true;$('neighborNext').disabled=true;
 $('neighborDescription').textContent='La recherche est terminée. Calculez l’indice d’assemblage dans Confiance des patchs et de l’assemblage.';
 setSettingsOpen(true);$('neighborConfidence').open=true;
 }onDisplay();prepareAllContacts();if(!animating)animate();$('neighborViewport').focus({preventScroll:true});}
 $('neighborRun').onclick=async()=>{confidence.invalidate();resetSuggestion();resetAggregate();appliedEstimate=null;estimationSerial++;$('neighborAutoCancel').hidden=true;$('neighborAutoThreshold').disabled=true;$('neighborAutoStatus').textContent='';const own=++serial;try{context=getContext();context.patchMaps=context.sets.map(set=>new Map(set.map(p=>[p.id,p])));context.keepZone=createZoneStraightnessFilter(context.models,context.patchMaps,context.minPatchBend);context.priorityDistances=zoneDistances(context.sets,context.scales,context.metricSettings);if(context.busy)throw Error('Attendez la fin des calculs en cours.');const minQuality=Number($('neighborQuality').value)/100,minSize=Number($('neighborMinSize').value);$('neighborRun').disabled=true;$('neighborCancel').disabled=false;result=null;display=false;$('neighborOpen').disabled=true;onDisplay();const data=await neighborhoodBlocks({...context,minQuality,minSize,cancelled:()=>own!==serial,progress:t=>$('neighborStatus').textContent=t});if(own!==serial)return;for(const [i,block]of data.blocks.entries())block.zoneId=i+1;data.sourceBlocks=data.blocks;result=data;index=0;await rebuildGrouping(false);if(own!==serial)return;display=Boolean(result.blocks.length);$('neighborShowSelection').checked=display;$('neighborOpen').disabled=false;$('neighborOpen').textContent=data.blocks.length?'Voir les zones séparément':'Voir l’indice d’assemblage';const qualified=data.qualified.toLocaleString('fr-FR'),missing=(data.evaluated-data.scored).toLocaleString('fr-FR');
 const threshold=(100*minQuality).toLocaleString('fr-FR',{maximumFractionDigits:2});
 const summary=`${data.blocks.length} zones · ${qualified} paires au seuil de ${threshold} % · ${missing} paires sans score · ${context.qualityLabel}.`;
 const removed=data.skippedStraightZones?` ${data.skippedStraightZones} zones trop droites écartées.`:'';
 const suffix=data.blocks.length?'Meilleure cohérence : '+data.blocks.reduce((best,b)=>Math.max(best,b.score),0).toFixed(1)+' %.':removed?'':data.qualified?`Aucune suite de ${minSize} paires consécutives.`:'Aucune paire ne franchit le seuil.';
 $('neighborStatus').textContent=[summary,removed.trim(),suffix].filter(Boolean).join(' ');onDisplay();if(data.blocks.length)open();}catch(error){if(own===serial)$('neighborStatus').textContent=error.message;}finally{if(own===serial){$('neighborRun').disabled=false;$('neighborCancel').disabled=true;}}};
 $('neighborCancel').onclick=()=>{serial++;groupingSerial++;$('neighborRun').disabled=false;$('neighborCancel').disabled=true;$('neighborStatus').textContent='Recherche annulée.';};$('neighborOpen').onclick=open;$('neighborClose').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{estimationSerial++;$('neighborAutoCancel').hidden=true;$('neighborAutoThreshold').disabled=!result||result.sourceBlocks.length<2;contactRun++;contactTask=null;});$('neighborFrame').onclick=frame;
 function navigate(delta){if(!result?.blocks.length)return;if(isolatedGroup){const i=largeGroups.indexOf(isolatedGroup);isolatedGroup=largeGroups[Math.max(0,Math.min(largeGroups.length-1,i+delta))];draw(false);return;}isolatedGroup=null;index=Math.max(0,Math.min(result.blocks.length-1,index+delta));display=true;$('neighborShowSelection').checked=true;draw();$('neighborRows').querySelector('.selected')?.scrollIntoView({block:'nearest',inline:'nearest'});onDisplay();$('neighborViewport').focus({preventScroll:true});}
 $('neighborPrevious').onclick=()=>navigate(-1);$('neighborNext').onclick=()=>navigate(1);dialog.addEventListener('keydown',e=>{e.stopPropagation();if(!e.target.closest?.('input,select,textarea,[contenteditable="true"]')&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();navigate(e.key==='ArrowLeft'?-1:1);}});dialog.addEventListener('cancel',e=>{
  e.stopPropagation();
  if($('neighborSettings').hidden)return;
  e.preventDefault();setSettingsOpen(false);$('neighborSettingsToggle').focus({preventScroll:true});
 });
 $('neighborShowSelection').onchange=()=>{display=$('neighborShowSelection').checked;if(!result?.blocks.length){$('neighborShowSelection').checked=false;$('neighborStatus').textContent='Recherchez d’abord des zones.';}onDisplay();};
 function exportedWeights(block){
  const effective=normalizeZoneWeights(appliedWeights);
  return {weights:Object.fromEntries(defaultZonePriorities.map((key,i)=>[key,100*effective[i]])),
   score:block.weightedScore,criteria:block.weightedDetail,source:weightSource,calibration:'percentile-midrank'};
 }
 $('neighborExport').onclick=()=>{if(!result?.blocks.length)return;const block=isolatedGroup??result.blocks[index],ids=blockPointIndices(block,context.sets),data={format:'tabula-neighborhood-block',version:1,title:block.isGroup?'Groupe de zones de correspondances cohérentes':'Zone de correspondances cohérentes',zoneId:block.zoneId,order:$('neighborOrder').value,isGroup:Boolean(block.isGroup),memberZoneIds:block.memberZoneIds??[block.zoneId],grouping:block.isSpatialGroup?{metric:'proximity-on-both-fragments',tolerances:block.tolerances,sourceRanks:block.sourceRanks}:block.isGroup?{metric:'point-jaccard-on-both-fragments',threshold:block.groupThreshold,referenceZoneId:block.referenceZoneId,similarities:block.similarities,automatic:appliedEstimate?{method:appliedEstimate.method,threshold:appliedEstimate.threshold,range:[appliedEstimate.low,appliedEstimate.high],exact:appliedEstimate.exact,stability:appliedEstimate.stability,spatialMean:appliedEstimate.spatialMean,geometry:appliedEstimate.geometry,geometricDiagnostics:appliedEstimate.geometricDiagnostics,evaluation:appliedEstimate.evaluation}:null}:null,mechanicalContact:block.mechanicalContact,score:block.score,continuity:block.continuity,meanPairQuality:block.meanQuality,formula:result.formula,scope:result.scope,minQuality:result.minQuality,minSize:result.minSize,direction:block.direction,qualitySource:context.qualityLabel,priorityOrder:$('neighborOrder').value==='priority'?{criteria:priorities,source:prioritySource}:undefined,weightedRanking:$('neighborOrder').value==='weighted'?exportedWeights(block):undefined,pairs:block.pairs.map(p=>({patchF1:p.a+1,patchF2:p.b+1,quality:p.quality})),fragments:ids.map((points,f)=>({name:context.models[f].state.entry.name,widthInLayers:context.models[f].width,layer:block.layers[f]+1,anchorLayers:block.anchorLayers?.[f].map(l=>l+1)??[block.layers[f]+1],pointIndices:points.map(i=>i+1),xyzSource:points.map(i=>Array.from(context.models[f].state.raw.subarray(i*3,i*3+3))),sceneTransformColumnMajor:context.poses[f].toArray()}))},url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`tabula-${block.isGroup?'groupe':'zone'}-correspondances-${block.zoneId}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 function invalidate(){confidence.invalidate();resetSuggestion();resetAggregate();appliedEstimate=null;estimationSerial++;$('neighborAutoThreshold').disabled=true;$('neighborAutoCancel').hidden=true;$('neighborAutoStatus').textContent='';sortRun++;contactRun++;serial++;groupingSerial++;result=null;context=null;display=false;$('neighborShowSelection').checked=false;$('neighborOpen').disabled=true;$('neighborRun').disabled=false;$('neighborCancel').disabled=true;$('neighborGroupingInfo').textContent='';$('neighborContactProgress').textContent='';$('neighborStatus').textContent='Correspondances ou paramètres modifiés : relancez la recherche de zones.';if(dialog.open)dialog.close();if(view)dispose(view.root);}
 for(const id of ['neighborQuality','neighborMinSize']){const input=$(id);input.title='Appuyez sur Entrée pour lancer la recherche avec les nouvelles valeurs.';input.oninput=()=>{$('neighborStatus').textContent='Paramètres modifiés, résultats précédents conservés · appuyez sur Entrée ou sur Rechercher pour appliquer.';};input.onkeydown=e=>{if(e.key!=='Enter')return;e.preventDefault();e.stopPropagation();if(e.repeat||e.isComposing)return;for(const name of ['neighborQuality','neighborMinSize'])if(!$(name).checkValidity()){$(name).reportValidity();return;}$('neighborRun').click();};}
 const confidence=installConfidencePanel({host:$('neighborConfidence'),getBank,focusPatch,
  getInput:()=>{
   if(!context||!result)return null;
   const order=$('neighborOrder').value;
   const loadedWeights=gtWeightPreset&&defaultZonePriorities.map(key=>gtWeightPreset.weights[key]);
   const provenance=loadedWeights&&loadedWeights.every((weight,i)=>weight===appliedWeights[i]);
   return {context,blocks:result.blocks,minSize:result.minSize,minQuality:result.minQuality,order,
    orderParameters:order==='priority'?priorities.slice():null,groupThreshold:$('neighborGroupSimilar').checked?appliedGroupThreshold:null,
    weights:appliedWeights.slice(),weightSource:provenance?'gt':weightSource,
    trainingFragments:provenance?gtWeightPreset.settings.trainingFragments:[],
    pendingContacts:order==='weighted'||order==='priority'||order.startsWith('geometry')?contactTask?.promise:null,
    calculateContact:block=>calculateContact(block,context)};
  },
  focusZone(id){
   const found=result?.blocks.findIndex(block=>block.zoneId===id)??-1;
   if(found<0)return;
   resetAggregate();index=found;display=true;$('neighborShowSelection').checked=true;
   draw(false);onDisplay();
  }
 });
 function sessionSnapshot(){
  const controls=['neighborQuality','neighborMinSize','neighborOrder','neighborGroupSimilar','neighborGroupThreshold','neighborAggregateShow','neighborAggregateCount','neighborShowSelection','neighborContactLabels'];
  const fields=Object.fromEntries(controls.map(id=>[id,$(id).type==='checkbox'?$(id).checked:$(id).value]));
  const pack=({contactPromise,members,...block})=>members?{...block,sessionMembers:members.map(b=>b.zoneId)}:block;
  const data=result?{...result,sourceBlocks:result.sourceBlocks.map(pack),blocks:result.blocks.map(pack)}:null;
  return {fields,data,index,display,open:dialog.open,settingsOpen:!$('neighborSettings').hidden,confidence:confidence.snapshot(),largeGroups:largeGroups.map(pack),isolated:isolatedGroup?.zoneId??null,
   manualPriorities:manualPriorities.slice(),priorities:priorities.slice(),prioritySource,appliedWeights:appliedWeights.slice(),weightSource,weightInputs:weightInputs.map(input=>input.value),weightStatus:weightStatus.textContent,gtWeightReport,gtWeightPreset,appliedGroupThreshold,appliedEstimate,aggregateCount,
   priorityStatus:priorityStatus.textContent,searchStatus:$('neighborStatus').textContent,groupStatus:$('neighborGroupingInfo').textContent,
   aggregateStatus:$('neighborAggregateStatus').textContent,contactStatus:$('neighborContactProgress').textContent,
   camera:view?cameraState(view.camera,view.controls):null,tableHeight:tableResize.getHeight()};
 }
 function restoreSession(saved){
  if(!saved)return;
  setSettingsOpen(Boolean(saved.settingsOpen));
  for(const [id,value]of Object.entries(saved.fields??{})){
   const el=$(id);if(!el)continue;if(el.type==='checkbox')el.checked=Boolean(value);else el.value=String(value);
  }
  manualPriorities=saved.manualPriorities??manualPriorities;
  priorities=saved.priorities??manualPriorities.slice();prioritySource=saved.prioritySource??'manual';syncPriorityFields();
  appliedGroupThreshold=saved.appliedGroupThreshold??70;appliedEstimate=saved.appliedEstimate??null;aggregateCount=saved.aggregateCount??50;
  updateAggregateLabel();
  priorityStatus.textContent=saved.priorityStatus??'';
  appliedWeights=saved.appliedWeights??defaultZoneWeights.slice();weightSource=saved.weightSource??'manual';
  weightInputs[0].setCustomValidity('');
  weightInputs.forEach((input,i)=>input.value=String(saved.weightInputs?.[i]??appliedWeights[i]));
  weightStatus.textContent=saved.weightStatus??'';gtWeightReport=saved.gtWeightReport??'';
  let preset=null;
  try{
   if(saved.gtWeightPreset)preset=readZoneWeightPreset(saved.gtWeightPreset);
   else if(weightSource==='gt'&&gtWeightReport)preset=createZoneWeightPreset(appliedWeights,{legacyReport:gtWeightReport});
  }catch{preset=null;}
  setWeightPreset(preset);
  $('neighborStatus').textContent=saved.searchStatus??'';
  $('neighborGroupingInfo').textContent=saved.groupStatus??'';
  $('neighborAggregateStatus').textContent=saved.aggregateStatus??'';
  $('neighborContactProgress').textContent=saved.contactStatus??'';
  $('neighborGroupThreshold').disabled=!$('neighborGroupSimilar').checked;
  if(!saved.data){confidence.restore(saved.confidence);return;}
  context=getContext();context.patchMaps=context.sets.map(set=>new Map(set.map(p=>[p.id,p])));context.keepZone=createZoneStraightnessFilter(context.models,context.patchMaps,context.minPatchBend);
  context.priorityDistances=zoneDistances(context.sets,context.scales,context.metricSettings);
  result=saved.data;
  const sources=new Map(result.sourceBlocks.map(b=>[b.zoneId,b]));
  const revive=({sessionMembers,...block})=>sessionMembers?{...block,members:sessionMembers.map(id=>sources.get(id)).filter(Boolean)}:sources.get(block.zoneId)??block;
  result.blocks=result.blocks.map(revive);
  const selectedBlock=result.blocks[saved.index??0];
  if($('neighborOrder').value==='weighted')result.blocks=weightedSort(result.blocks,context);
  const groups=new Map(result.blocks.map(b=>[b.zoneId,b]));
  largeGroups=(saved.largeGroups??[]).map(({sessionMembers,...group})=>({...group,members:(sessionMembers??[]).map(id=>groups.get(id)??sources.get(id)).filter(Boolean)}));
  isolatedGroup=largeGroups.find(b=>b.zoneId===saved.isolated)??null;
  index=Math.max(0,result.blocks.indexOf(selectedBlock));display=Boolean(saved.display);
  $('neighborOpen').disabled=false;$('neighborAutoThreshold').disabled=result.sourceBlocks.length<2;
  if(saved.tableHeight&&Number.isFinite(Number(saved.tableHeight)))tableResize.setHeight(Number(saved.tableHeight));
  if(saved.open){
   if(!result.blocks.length)open();
   else{initView();dialog.showModal();draw(false);}
   restoreCamera(saved.camera,view.camera,view.controls);
   if(!animating)animate();
  }
  confidence.restore(saved.confidence);onDisplay();
 }
 function crossDefaults(){
  const names={minQuality:'neighborQuality',minSize:'neighborMinSize',order:'neighborOrder',
   zones:'confidenceZoneLimit',patchPairs:'confidencePairLimit'};
  const values=Object.fromEntries(Object.entries(names).map(([key,id])=>[key,$(id).type==='checkbox'?$(id).checked:$(id).value]));
  defaultZonePriorities.forEach((key,i)=>{values['weight-'+key]=appliedWeights[i];values['priority-'+i]=priorities[i];});
  return values;
 }
 return {sessionSnapshot,restoreSession,crossDefaults,invalidate,openSpatialGroup(id){const block=largeGroups.find(b=>b.zoneId===id);if(!block)return false;isolatedGroup=block;initView();if(!dialog.open)dialog.showModal();draw(false);if(!animating)animate();return true;},get spatialGroups(){return largeGroups;},get blocks(){if(largeGroups.length)return largeGroups;return display&&result?.blocks.length?[result.blocks[index]]:[];},get selectionLabel(){if(largeGroups.length)return largeGroups.length+' grandes zones issues des '+Math.min(aggregateCount,result.blocks.length)+' premiers résultats';const block=result?.blocks[index];return block?`${block.isGroup?'Groupe G':'Zone '}${block.zoneId} · ${block.memberZoneIds?.length??1} zone(s) · cohérence ${block.score.toFixed(1)} %`:'';},clearDisplay(){resetAggregate();display=false;$('neighborShowSelection').checked=false;}};
}
