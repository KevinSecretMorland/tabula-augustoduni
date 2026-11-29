import {chooseNativeGTFile} from './gt-file-read.js';
import {fragmentIdentity} from './gt-learning-data.js';
import {analyzeAssemblies,assemblyScoreMethod,analyzePatchCandidates,confidenceWeights,predictedProbability} from './confidence-analysis.js';
import {calibrationReport,confidenceCalibrationLimits,patchCalibrationFromGT} from './confidence-gt.js';
import {loadReferenceCollection,mergeReferences,saveReferenceCollection} from './confidence-reference.js';

const fmt=value=>Number.isFinite(value)?value.toLocaleString('fr-FR',{minimumFractionDigits:1,maximumFractionDigits:1}):'—';
const percentage=value=>value===null?'—':fmt(100*value)+' %';
const profileOf=(input,options)=>JSON.stringify({
 version:2,assemblyMethod:assemblyScoreMethod,weights:options.weights,zoneLimit:options.zoneLimit,pairLimit:options.pairLimit,tolerance:options.tolerance,
 minSize:input.minSize,minQuality:input.minQuality,order:input.order,groupThreshold:input.groupThreshold,
 metrics:input.context.metricSettings,qualitySource:input.context.qualityLabel,
 orderParameters:input.orderParameters
});

export function installConfidencePanel({host,getInput,getBank,focusPatch,focusZone}){
 host.innerHTML=`<summary>Confiance des patchs et de l’assemblage</summary>
 <label>Premières zones ou groupes à comparer<input id="confidenceZoneLimit" type="number" min="1" max="100" step="1" value="30"></label>
 <label>Paires de patchs à évaluer au maximum<input id="confidencePairLimit" type="number" min="1" max="10000" step="1" value="1200"></label>
 <button id="confidenceRun">Calculer les indices de confiance</button><button id="confidenceCalibrate" disabled>Calibrer les patchs avec la GT</button>
 <p id="confidenceStatus" class="note" role="status"></p><p id="confidencePatchCalibration" class="note"></p>
 <details id="confidenceResults" hidden><summary>Confiance et candidats</summary>
 <p id="confidenceAssembly" class="note"></p><p id="confidenceAssemblyCalibration" class="note"></p>
 <button id="confidenceFocusAssembly" disabled>Voir la zone principale</button>
 <label>Patchs de référence<select id="confidenceFragment"><option value="0">Fragment 1</option><option value="1">Fragment 2</option></select></label>
 <div class="row"><button id="confidencePrev">←</button><span id="confidencePage"></span><button id="confidenceNext">→</button></div>
 <div class="neighborhood-table comparison-table" style="max-height:20rem"><table><thead><tr><th>Patch</th><th>Meilleur candidat</th><th>Indice / 100</th><th>Confiance GT</th><th>Meilleur candidat ailleurs · note / 100</th><th>Écart</th><th>Voisins équivalents</th></tr></thead><tbody id="confidenceRows"></tbody></table></div>
 </details>
 <details><summary>Références d’assemblage</summary>
 <label>Vérité terrain de cette paire<select id="confidenceLabel"><option value="">Non renseignée</option><option value="1">Assemblage confirmé</option><option value="0">Fragments incompatibles</option></select></label>
 <button id="confidenceRecord" disabled>Ajouter ou actualiser la référence</button>
 <button id="confidenceLoad">Charger des références</button><button id="confidenceSave" disabled>Sauvegarder les références</button>
 <input type="file" id="confidenceFile" accept=".json,application/json" hidden>
 <p id="confidenceReferenceStatus" class="note" role="status"></p>
 </details>
 <details><summary>Méthode de calcul</summary>
 <p class="note">Les candidats d’un même patch sont réunis s’ils ont au moins 50 % de recouvrement Jaccard sur la cible et un placement similaire. Deux placements sont similaires si leur rotation diffère d’au plus 3° et s’ils déplacent le centre de F2 de moins de deux tolérances de contact.</p>
 <p class="note">L’indice d’assemblage mesure la proximité réciproque des profils de contact sous un placement XY commun, avec Z verrouillé. La pénétration locale réduit la note. La longueur du contact guide le choix du placement. Les points communs sont comptés une fois.</p>
 <p class="note">La confiance GT des meilleurs candidats est estimée sur des contacts annotés, issus de paires indépendantes. Pour l’assemblage, les classes concernent les fragments entiers. Les classes 0 de patchs concernent le contact local.</p>
 </details>`;
 const $=id=>host.ownerDocument?.getElementById(id)??document.getElementById(id);
 let result=null,patchCalibration=null,references=[],page=0,run=0,busy=null,fileBusy=false,assemblyCalibration=null;
 const currentAssembly=()=>result?.assembly.method===assemblyScoreMethod;
 const status=$('confidenceStatus');
 function numberField(id,min,max){
  const input=$(id),value=Number(input.value);
  if(!Number.isInteger(value)||value<min||value>max)throw Error(`Choisissez un nombre entier entre ${min} et ${max}.`);
  return value;
 }
 function setBusy(kind){
  busy=kind;
  $('confidenceRun').disabled=kind==='patch-calibration';
  $('confidenceRun').textContent=kind==='analysis'?'Annuler le calcul':'Calculer les indices de confiance';
  $('confidenceCalibrate').disabled=kind==='analysis'||!result?.patches.some(rows=>rows.length);
  $('confidenceCalibrate').textContent=kind==='patch-calibration'?'Annuler la calibration':'Calibrer les patchs avec la GT';
  $('confidenceRecord').disabled=Boolean(kind)||!currentAssembly()||!Number.isFinite(result?.assembly.score);
 }
 function invalidate(){
  run++;result=null;patchCalibration=null;assemblyCalibration=null;page=0;setBusy(null);
  $('confidenceResults').hidden=true;$('confidencePatchCalibration').textContent='';status.textContent='';
 }
 function cancel(){run++;setBusy(null);status.textContent='Calcul annulé.';}
 function excludedFragments(){
  return result?[...result.fragments,...result.trainingFragments]:[];
 }
 function calibrationText(report,kind){
  if(!report)return '';
  const coverage=`${report.pairs} paires de fragments exploitables · ${report.positive} exemples positifs / ${report.negative} négatifs`;
  if(!report.curve.length)return `${coverage}. Effectif ou validation insuffisants pour convertir l’indice ${kind==='assembly'?'d’assemblage':'des patchs'} en probabilité.`;
  return `${coverage} · ${report.validatedPairs} paires en validation sans fragments communs · erreur de Brier ${report.brier.toFixed(3)}.`;
 }
 function render(){
  $('confidenceSave').disabled=fileBusy||!references.length;
  $('confidenceReferenceStatus').textContent=`${references.length} références · ${references.filter(r=>r.label===1).length} confirmées · ${references.filter(r=>r.label===0).length} incompatibles.`;
  if(!result)return;
  const input=getInput(),knownWeights=result.source!=='gt'||result.trainingFragments.length>0;
  if(knownWeights&&(assemblyCalibration?.result!==result||assemblyCalibration.references!==references)){
   assemblyCalibration={result,references,report:calibrationReport(references.filter(row=>row.profile===result.profile),{excluded:excludedFragments()})};
  }
  const current=currentAssembly(),globalCalibration=current&&knownWeights?assemblyCalibration.report:null;
  const best=current?result.assembly.hypotheses[0]:null,p=predictedProbability(globalCalibration?.curve,result.assembly.score);
  $('confidenceResults').hidden=false;
  $('confidenceFocusAssembly').disabled=!best;
  $('confidenceAssembly').textContent=!current?'Relancez le calcul pour obtenir le nouvel indice d’assemblage.':
   best?`Indice d’assemblage ${fmt(result.assembly.score)} / 100${p===null?'':` · confiance GT ${percentage(p)}`}.`:
   Number.isFinite(result.assembly.score)?
   'Indice d’assemblage 0 / 100 · aucune zone cohérente au seuil choisi.':
   'Aucun placement XY commun mesurable pour les zones retenues.';
  $('confidenceAssemblyCalibration').textContent=!current?'':knownWeights?calibrationText(globalCalibration,'assembly'):
   'Provenance des poids GT inconnue. Recalculez une suggestion pour pouvoir vérifier l’indépendance de la calibration.';
  $('confidencePatchCalibration').textContent=calibrationText(patchCalibration,'patches');
  const f=Number($('confidenceFragment').value)||0,rows=result.patches[f]??[],pageSize=25,total=Math.max(1,Math.ceil(rows.length/pageSize));
  page=Math.min(page,total-1);
  $('confidencePage').textContent=`${page+1} / ${total} · ${rows.length} patchs évalués`;
  $('confidencePrev').disabled=page===0;$('confidenceNext').disabled=page+1>=total;
  $('confidenceRows').replaceChildren(...rows.slice(page*pageSize,(page+1)*pageSize).map(row=>{
   const tr=document.createElement('tr');tr.tabIndex=0;
   const probability=predictedProbability(patchCalibration?.curve,row.score);
   const alternative=f?row.alternativeA:row.alternativeB;
   for(const value of [row.patch+1,(f?row.a:row.b)+1,fmt(row.score),percentage(probability),alternative==null?'—':`${alternative+1} · ${fmt(row.alternative)}`,fmt(row.margin),row.equivalents]){
    const td=document.createElement('td');td.textContent=value;tr.append(td);
   }
   const select=()=>focusPatch(row.a,row.b,f);
   tr.onclick=select;tr.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();select();}};return tr;
  }));
  const ids=result.fragments.map(fragmentIdentity).sort().join('|');
  const recorded=references.find(row=>row.profile===result.profile&&row.fragments.map(fragmentIdentity).sort().join('|')===ids);
  $('confidenceLabel').value=recorded?String(recorded.label):'';
  if(!input)$('confidenceFocusAssembly').disabled=true;
 }
 $('confidenceFragment').onchange=()=>{page=0;render();};
 $('confidencePrev').onclick=()=>{page--;render();};
 $('confidenceNext').onclick=()=>{page++;render();};
 $('confidenceFocusAssembly').onclick=()=>{const best=currentAssembly()?result.assembly.hypotheses[0]:null;if(best)focusZone(best.reference);};
 for(const id of ['confidenceZoneLimit','confidencePairLimit'])$(id).onchange=invalidate;
 $('confidenceRun').onclick=async()=>{
  if(busy==='analysis'){cancel();return;}
  if(busy)return;
  let input=getInput();
  if(!input){status.textContent='Lancez d’abord la recherche des zones cohérentes.';return;}
  const own=++run,cancelled=()=>own!==run;
  try{
   const zoneLimit=numberField('confidenceZoneLimit',1,100),pairLimit=numberField('confidencePairLimit',1,10000);
   const weights=confidenceWeights(input.weights),tolerance=input.context.contactTolerance;
   if(!Number.isFinite(tolerance)||tolerance<=0)throw Error('Réglez une tolérance de contact strictement positive.');
   result=null;patchCalibration=null;page=0;$('confidenceResults').hidden=true;
   const options={weights,tolerance,zoneLimit,pairLimit,cancelled};
   setBusy('analysis');
   if(input.pendingContacts){
    status.textContent='Attente du calcul des indices géométriques…';
    await input.pendingContacts;
    if(cancelled())return;
    input=getInput();
    if(!input)return;
   }
   const blocks=input.blocks.slice(0,zoneLimit);
   status.textContent='Préparation des candidats…';
   const patches=await analyzePatchCandidates(blocks,input.context,{...options,limit:pairLimit,progress:(n,t)=>{
    if(!cancelled())status.textContent=`Caractéristiques des paires de patchs · ${n} / ${t}`;
   }});
   const assembly=await analyzeAssemblies(blocks,input.context,{tolerance,cancelled,calculateContact:input.calculateContact,progress:(n,t,phase)=>{
    if(!cancelled())status.textContent=`${phase==='placements'?'Vérification des placements XY':'Compatibilité des zones'} · ${n} / ${t}`;
   }});
   if(cancelled())return;
   result={patches:patches.patches,assembly,options:{weights,tolerance,zoneLimit,pairLimit},profile:profileOf(input,options),
    fragments:input.context.models.map(m=>m.state.entry.name),source:input.weightSource,trainingFragments:input.trainingFragments,
    attempted:patches.attempted,missing:patches.missing};
   status.textContent=`${patches.attempted-patches.missing} / ${patches.attempted} paires de patchs avec les cinq caractéristiques · ${assembly.usable} / ${assembly.candidates} zones avec placement · poids ${weights.join(' / ')}.`;
   $('confidenceResults').open=true;render();
  }catch(error){if(!cancelled())status.textContent=error.message;}
  finally{if(!cancelled())setBusy(null);}
 };
 $('confidenceCalibrate').onclick=async()=>{
  if(busy==='patch-calibration'){cancel();return;}
  if(busy||!result)return;
  const input=getInput(),bank=getBank();
  if(!input||!bank.length){status.textContent='Chargez une base GT dans Correspondances.';return;}
  if(result.source==='gt'&&!result.trainingFragments.length){
   status.textContent='La provenance des poids GT doit être connue. Recalculez et appliquez une suggestion de poids.';
   return;
  }
  const data=result,excluded=excludedFragments(),blocked=new Set(excluded.map(fragmentIdentity));
  const eligible=bank.filter(gt=>gt.fragments.every(f=>!blocked.has(fragmentIdentity(f.name))));
  const keys=new Set(eligible.map(gt=>gt.fragments.map(f=>fragmentIdentity(f.name)).sort().join('|')));
  if(keys.size<confidenceCalibrationLimits.pairs){
   status.textContent=`${keys.size} paires GT hors fragments utilisés. Il en faut au moins ${confidenceCalibrationLimits.pairs} pour la calibration.`;return;
  }
  const own=++run,cancelled=()=>own!==run||result!==data;
  try{
   setBusy('patch-calibration');status.textContent='Préparation de la calibration indépendante…';
   const report=await patchCalibrationFromGT(eligible,input.context.metricSettings,{...data.options,minSize:input.minSize,excluded,cancelled,
    progress:value=>{if(!cancelled())status.textContent=value;}});
   if(cancelled())return;
   patchCalibration=report;
   status.textContent=patchCalibration.curve.length?'Calibration des patchs prête.':'Les données GT indépendantes ne suffisent pas pour une probabilité par patch.';
   render();
  }catch(error){if(!cancelled())status.textContent=error.message;}
  finally{if(!cancelled())setBusy(null);}
 };
 $('confidenceRecord').onclick=()=>{
  if(!currentAssembly()||!Number.isFinite(result.assembly.score))return;
  const label=$('confidenceLabel').value;
  if(label!=='0'&&label!=='1'){status.textContent='Indiquez si cette paire est confirmée ou incompatible.';return;}
  references=mergeReferences(references,[{fragments:result.fragments,profile:result.profile,label:Number(label),score:result.assembly.score}]);
  render();status.textContent='Référence d’assemblage enregistrée pour cette paire.';
 };
 async function importReferences(file){
  references=mergeReferences(references,await loadReferenceCollection(file));
  render();
 }
 function setFileBusy(value){fileBusy=value;$('confidenceLoad').disabled=value;$('confidenceSave').disabled=value||!references.length;}
 $('confidenceLoad').onclick=async()=>{
  if(fileBusy)return;
  setFileBusy(true);
  try{
   const file=await chooseNativeGTFile();
   if(file?.cancelled)return;
   if(file)await importReferences(file);else $('confidenceFile').click();
  }catch(error){$('confidenceReferenceStatus').textContent=error.message;}
  finally{setFileBusy(false);}
 };
 $('confidenceFile').onchange=async event=>{
  const file=event.target.files?.[0];if(!file||fileBusy)return;
  setFileBusy(true);
  try{await importReferences(file);}
  catch(error){$('confidenceReferenceStatus').textContent=error.message;}
  finally{event.target.value='';setFileBusy(false);}
 };
 $('confidenceSave').onclick=async()=>{
  if(fileBusy||!references.length)return;
  setFileBusy(true);
  try{
   const saved=await saveReferenceCollection(references);
   $('confidenceReferenceStatus').textContent=saved?'Références sauvegardées.':'Téléchargement des références lancé.';
  }catch(error){if(error.name!=='AbortError')$('confidenceReferenceStatus').textContent=error.message;}
  finally{setFileBusy(false);}
 };
 return {invalidate,snapshot:()=>({result,patchCalibration,references,page,fragment:$('confidenceFragment').value,
  zones:$('confidenceZoneLimit').value,pairs:$('confidencePairLimit').value,open:host.open,expanded:$('confidenceResults').open,status:status.textContent}),
 restore(saved){
  invalidate();
  references=saved?.references??[];
  if(saved){
   result=saved.result;patchCalibration=saved.patchCalibration;page=saved.page??0;
   $('confidenceFragment').value=saved.fragment??'0';
   $('confidenceZoneLimit').value=saved.zones??'30';$('confidencePairLimit').value=saved.pairs??'1200';
   host.open=Boolean(saved.open);$('confidenceResults').open=Boolean(saved.expanded);status.textContent=saved.status??'';
  }
  setBusy(null);render();
 }};
}
