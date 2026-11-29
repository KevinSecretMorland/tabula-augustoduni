import {copyGTDeferred,loadGTDetails} from './gt-stream-json.js';
import {chooseNativeGTFile,readGTJSON} from './gt-file-read.js';
import {learningSplits,fragmentIdentity} from './gt-learning-data.js';
import {validGTMatrix} from './gt-transforms.js';
import {GT_COLUMNS} from './gt-collection.js?v=gtglobal1';
export function parseGTCollection(data){
 if(data?.format!=='tabula-ground-truth-collection'||![1,2].includes(data.version)||data.indexBase!==1||!Array.isArray(data.groundTruths)||!data.groundTruths.length)throw Error('Fichier de collection GT incompatible (versions 1 et 2 acceptées).');
 if(!Array.isArray(data.columns)||GT_COLUMNS.some(k=>!data.columns.includes(k))||new Set(data.columns).size!==data.columns.length)throw Error('Colonnes GT manquantes ou ambiguës.');
 const positions=GT_COLUMNS.map(k=>data.columns.indexOf(k));
 const parsed=data.groundTruths.map((gt,index)=>{if(!Array.isArray(gt.fragments)||gt.fragments.length!==2||gt.fragments.some(f=>typeof f.name!=='string'||!f.name)||!Array.isArray(gt.pairs))throw Error(`GT ${index+1} : fragments ou paires invalides.`);const rows=new Float64Array(gt.pairs.length*12),sources=new Set();gt.pairs.forEach((row,i)=>{if(!Array.isArray(row)||row.length!==data.columns.length)throw Error(`GT ${index+1}, ligne ${i+1} : colonnes invalides.`);const values=positions.map(p=>row[p]);if(values.some(v=>typeof v!=='number'||!Number.isFinite(v))||values.slice(0,4).some(v=>!Number.isInteger(v)||v<1)||values[4]<0||![-1,0,1].includes(values[5])||sources.has(values[0]))throw Error(`GT ${index+1}, ligne ${i+1} : indices, distance ou classe invalides.`);sources.add(values[0]);rows.set(values,i*12);});
 if(gt.manualRegions!==undefined&&(!Array.isArray(gt.manualRegions)||gt.manualRegions.some(z=>![1,2].includes(z.fragment)||![-1,0,1].includes(z.label)||!Array.isArray(z.indices)||z.indices.some(i=>!Number.isInteger(i)||i<1))))throw Error(`GT ${index+1} : ROI invalides.`);
 for(const fragment of gt.fragments)if(fragment.transformation!==undefined){const t=fragment.transformation;if(t.matrixOrder!=='row-major'||!['rawToSceneBeforeICP','icpIncrement','rawToSceneAfterICP'].every(k=>validGTMatrix(t[k])))throw Error(`GT ${index+1} : transformation de fragment invalide.`);}
 const {pairs,...metadata}=gt;return copyGTDeferred(gt,{...metadata,rows});});
 if(data.revisionPolicy==='last-record-per-pair'){const latest=new Map();for(const gt of parsed)latest.set(JSON.stringify(gt.fragments.map(f=>f.name)),gt);const items=[...latest.values()],splits=learningSplits(items);for(const gt of items)Object.assign(gt,splits.assignment.get(fragmentIdentity(gt.fragments[0].name)));return items;}return parsed;
}
export function importedGTLabels(gt,counts){const positive=new Map(),labels=new Map();for(let at=0;at<gt.rows.length;at+=12){const source=gt.rows[at]-1,target=gt.rows[at+1]-1,label=gt.rows[at+5],distance=gt.rows[at+4];if(source>=counts[1]||target>=counts[0])throw Error('Indices GT incompatibles avec les nuages chargés.');labels.set(`${target}|${source}`,label);if(label===1)positive.set(source,{target,distance});}return {positive,labels};}
export function resolveGTFragments(gt,catalog){return gt.fragments.map(f=>{const matches=catalog.filter(e=>e.name===f.name);if(matches.length!==1)throw Error(`Fragment ${f.name} : ${matches.length?'nom ambigu':'absent du catalogue'}. Importez son dossier dans l’atelier.`);return matches[0];});}
export function installGTImport({useGT,addToCollection,onDatabase=()=>{}}){const $=id=>document.getElementById(id);let imported=[],loading=false;const status=$('gtImportStatus');
 $('gtImport').onclick=async()=>{try{if(!window.webkit?.messageHandlers?.gtFileStream){$('gtImportFile').click();return;}const file=await chooseNativeGTFile();if(file&&!file.cancelled)await $('gtImportFile').onchange({target:{files:[file],value:''}});}catch(error){$('gtImportStatus').textContent=error.message;}};
 async function loadBank(file,{restoring=false}={}){
  const parsed=parseGTCollection(await readGTJSON(file,(bytes,total,info={})=>status.textContent=`Chargement de la GT${info.backend==='cpp'?' · lecteur C++':''} · ${total?(100*bytes/total).toFixed(1):0} %`,'bank'));
  imported=parsed;
  addToCollection(parsed);
  const reference=file.reference??{name:file.name,size:file.size};
  onDatabase(parsed,reference,restoring);
  $('gtImportPair').replaceChildren(...parsed.map((gt,i)=>{const option=document.createElement('option');option.value=String(i);option.textContent=gt.fragments.map(f=>f.name).join(' ↔ ');return option;}));
  $('gtImportChoice').hidden=false;
  status.textContent=`${parsed.length} GT chargée(s) comme base d’apprentissage.`;
 }
 $('gtImportFile').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  $('gtImport').disabled=true;status.textContent='Chargement de la GT en cours, veuillez patienter…';
  try{await new Promise(r=>setTimeout(r,0));await loadBank(file);}
  catch(error){await file.close?.().catch(()=>{});status.textContent=error.message;}
  finally{e.target.value='';$('gtImport').disabled=false;}
 };
 $('gtImportUse').onclick=async()=>{if(loading)return;loading=true;$('gtImportUse').disabled=true;try{const gt=imported[Number($('gtImportPair').value)];if(!gt)throw Error('Sélectionnez une paire GT.');status.textContent='Chargement des fragments et application des étiquettes…';await useGT(await loadGTDetails(gt,(bytes,total)=>status.textContent='Chargement des détails GT, veuillez patienter… '+(bytes/1048576).toFixed(0)+' Mo lus'));status.textContent=`GT appliquée : ${gt.fragments.map(f=>f.name).join(' ↔ ')}. Calculez les correspondances pour utiliser les classes dans le tableau, l’espace 3D et l’apprentissage.`;}catch(e){status.textContent=e.message;}finally{loading=false;$('gtImportUse').disabled=false;}};
 return {loadBank,clear(){imported=[];$('gtImportChoice').hidden=true;status.textContent='';}};

}
