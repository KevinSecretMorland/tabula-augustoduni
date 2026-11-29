// Les réglages de l’atelier servent de modèle ; seul le voisinage peut varier par pièce.
export function parametersForGTPair(template,entries,neighborhoodOverrides){
 return entries.map(source=>{
  const saved=structuredClone(template);
  saved.source=source;
  if(neighborhoodOverrides.has(source.file))saved.fields.fitNeighborhood=neighborhoodOverrides.get(source.file);
  return saved;
 });
}

// One source Z origin for both fragments, despite independent display centering.
export function alignGTPairZ(models,groups){
 if(models.length!==2||models.some(m=>!Number.isFinite(m?.state?.center?.[2])))return;
 const origin=(models[0].state.center[2]+models[1].state.center[2])/2;
 groups.forEach((group,i)=>{group.position.z=models[i].state.center[2]-origin;group.rotation.x=0;group.rotation.y=0;group.updateMatrixWorld(true);});
 return origin;
}
