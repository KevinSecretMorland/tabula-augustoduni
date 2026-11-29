// Labels are estimates from ICP, attached to exact original point IDs.
export function extractICPClasses(result,sourceCandidates,{threshold=Infinity,count=Infinity}={}){const sorted=Array.from(sourceCandidates).filter(i=>Number.isFinite(result.distances[i])&&result.distances[i]<=threshold).sort((a,b)=>result.distances[a]-result.distances[b]||a-b).slice(0,count);return new Map(sorted.map(i=>[i,{target:result.targetIndices[i],distance:result.distances[i]}]));}
export function patchCentralAnchor(patch){return patch.anchor;}
export function correspondenceClass(a,b,labels){const match=labels?.get(patchCentralAnchor(b));return match&&match.target===patchCentralAnchor(a)?1:0;}
export function comparisonBand(model,anchorLayer){
 const state=model.state,count=Math.min(state.count,Math.max(1,Math.round(model.width)));
 const referenceZ=state.leveling?.referenceZ,step=state.bands?.step;
 if(anchorLayer===undefined&&Number.isFinite(referenceZ)&&step>0){
  // Minimize the offset of the whole band from the common physical plane,
  // including for an even width. The source grid can differ by fragment.
  const offset=(referenceZ-state.bands.min)/step;
  const middle=Math.max(0,Math.min(state.count-1,Math.floor(offset)));
  const first=Math.max(0,Math.min(state.count-count,Math.round(offset-count/2)));
  return {middle,count,first,last:first+count-1};
 }
 const middle=anchorLayer??Math.floor((state.count-1)/2);
 const first=Math.max(0,Math.min(state.count-count,middle-Math.floor((count-1)/2)));
 return {middle,count,first,last:first+count-1};
}

export function icpClassReason({inBand,inROI,extracted,threshold,distance,manualLabel=null,stale=false}){
 const eligibility=!inBand?'Hors bande Z':!inROI?'Hors ROI F2':'Admissible';
 let reason=manualLabel!==null?`ROI manuelle · ${manualLabel===-1?'non étiquetée':'classe '+manualLabel}`:!extracted?'Extraction non effectuée':!inBand?'Exclue : hors bande Z':!inROI?'Exclue : hors ROI F2':distance<=threshold?'Distance ≤ seuil extrait':'Distance > seuil extrait';
 if(stale)reason+=' · seuil modifié, réextraire';
 return {eligibility,reason};
}

// All layers carry patch anchors; width controls each local patch, not global eligibility.
export function comparisonCoverage(model){return {first:0,last:model.state.count-1,count:model.state.count};}
export function icpCandidates(model,roi=null){const band=comparisonCoverage(model),selection=roi?new Set(roi):null,ids=[];for(let i=0;i<model.state.bands.ids.length;i++)if(!selection||selection.has(i))ids.push(i);return {...band,ids};}

export function extractionCandidates(models,result,roi=null){const bands=models.map(m=>comparisonBand(m)),selection=roi?new Set(roi):null,ids=[];for(let i=0;i<result.targetIndices.length;i++){const j=result.targetIndices[i],source=models[1].state.bands.ids[i],target=models[0].state.bands.ids[j];if(source>=bands[1].first&&source<=bands[1].last&&target>=bands[0].first&&target<=bands[0].last&&(!selection||selection.has(i)))ids.push(i);}return ids;}
