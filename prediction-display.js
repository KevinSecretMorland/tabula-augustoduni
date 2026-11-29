// Restored scores are a complete result set. Old geometric-candidate filters
// must not leave the UI displaying a different subset after a successful load.
export function restorePredictionDisplay(element,view=null){
 for(const id of ['mlShow','showFragmentLabels','showAllMLResults'])element(id).checked=true;
 element('fragmentClassMode').value='ml';
 for(const id of ['minimumScore','minimumCurvature','minimumPatchCurvature'])element(id).value='0';
 for(const id of ['showConsecutive','preferConsecutive'])element(id).checked=false;
 let positive=typeof view?.positive==='boolean'?view.positive:true,negative=typeof view?.negative==='boolean'?view.negative:true;
 if(!positive&&!negative)positive=negative=true;
 element('showPositiveCorrespondences').checked=positive;element('showNegativeCorrespondences').checked=negative;
}
