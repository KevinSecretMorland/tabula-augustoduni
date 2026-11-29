export function predictionSettingsChange(saved,current,methods,metrics){
 if(!saved)return false;
 if(JSON.stringify(saved.fragments)!==JSON.stringify(current.fragments))throw Error('Les fragments ou paramètres de l’atelier diffèrent du fichier : reprenez les mêmes fragments, points par cercle, largeur Z, résolutions et nombre de coupes.');
 if(!methods.includes(saved.method)||!Array.isArray(saved.metrics)||saved.metrics.length!==3||saved.metrics.some(m=>!metrics.includes(m))||!Array.isArray(saved.weights)||saved.weights.length!==3||saved.weights.some(w=>w!==0&&w!==1)||!saved.weights.some(Boolean))throw Error('Paramètres de distances du fichier de prédictions invalides.');
 const minPatchBend=saved.minPatchBend??0;
 if(!Number.isFinite(minPatchBend)||minPatchBend<0||minPatchBend>100)throw Error('Seuil de rectitude du fichier de prédictions invalide.');
 if(saved.straightCorners!==undefined&&(saved.straightCorners!==true||!(minPatchBend>0)))throw Error('Mode de rectitude du fichier de prédictions invalide.');
 return minPatchBend!==(current.minPatchBend??0)||['method','metrics','weights'].some(k=>JSON.stringify(saved[k])!==JSON.stringify(current[k]));
}
