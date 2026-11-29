const fields={name:'fragment',width:'largeur Z',neighborhood:'points par cercle',stride:'pas des groupes',resolutions:'résolutions',sliceCount:'nombre de coupes',autoCircle:'adaptation automatique',autoCircleLength:'étendue automatique'};
export function assertGraphFragments(saved,current){
 if(!saved||!Array.isArray(saved.fragments)||saved.fragments.length!==2||!Array.isArray(current?.fragments)||current.fragments.length!==2)throw Error('Paramètres des fragments absents du graphe sauvegardé.');
 const differences=[];
 for(let f=0;f<2;f++)for(const [key,label]of Object.entries(fields)){
  const defaults={autoCircle:false,autoCircleLength:null},a=saved.fragments[f]?.[key]??defaults[key],b=current.fragments[f]?.[key]??defaults[key];
  if(JSON.stringify(a)!==JSON.stringify(b))differences.push(`F${f+1} · ${label} : enregistré ${JSON.stringify(a)??'absent'}, actuel ${JSON.stringify(b)??'absent'}`);
 }
 if(differences.length)throw Error('Le graphe nécessite les mêmes fragments et paramètres de l’atelier. '+differences.join(' ; ')+'.');
}
