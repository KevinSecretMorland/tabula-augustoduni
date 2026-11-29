import {metricNames} from './mixed-distances.js';
const explanations={
 rms:'Racine de la moyenne des écarts normalisés au carré. Les grands écarts ont davantage de poids.',
 absolute:'Moyenne des écarts absolus normalisés. Moins sensible aux grands écarts que la RMS.',
 robust:'Huber : pénalité quadratique jusqu’à un écart normalisé de 1, puis linéaire. Réduit l’influence des valeurs aberrantes.',
 mahalanobis:'Tient compte de la dispersion et des corrélations des caractéristiques grâce à une covariance régularisée estimée sur les données.',
 euclidean:'Norme L2 des écarts normalisés dans chaque couche. Contrairement à la RMS, elle n’est pas divisée par le nombre de composantes.',
 chebyshev:'Retient le plus grand écart absolu normalisé entre composantes dans chaque couche.',
 minkowski3:'Moyenne des puissances cubiques des écarts absolus, puis racine cubique. Intermédiaire entre RMS et maximum.',
 minkowski4:'Moyenne des puissances quatrièmes des écarts absolus, puis racine quatrième. Accentue fortement les grands écarts.',
 pseudoHuber:'Version lisse de Huber, avec transition progressive entre pénalités quadratique et linéaire. Échelle fixée à 1 après normalisation.',
 cauchy:'Pénalité logarithmique log(1 + écart²). Les écarts extrêmes ont une influence réduite. Échelle normalisée : 1.',
 logcosh:'Pénalité lisse 2 log(cosh(écart)), quadratique près de zéro et presque linéaire pour les grands écarts normalisés.',
 welsch:'Pénalité 1 − exp(−écart²), bornée. Les écarts extrêmes contribuent de moins en moins à distinguer les patchs. Échelle normalisée : 1.',
 geman:'Pénalité écart² / (1 + écart²), bornée. Atténue fortement les valeurs aberrantes. Échelle normalisée : 1.',
 angular:'Angle en radians après orientation du second fragment pour la complémentarité. Zéro signifie orientations complémentaires. Pour les normales, utilise les vecteurs XY de référence ; les statistiques d’angles internes ne sont pas incluses.',
 dtw:'Dynamic Time Warping : cherche un chemin monotone de coût quadratique minimal entre les profils ordonnés en Z. Peut répéter des couches pour compenser un décalage. Score RMS le long du chemin ; l’ancrage reste comparé séparément.'
};
export function metricHelp(method,family){
 let warning='';
 if(method==='angular')warning=family===2?'Seule l’orientation des normales XY de référence est comparée, pas les écarts angulaires internes. Un vecteur nul ne définit pas d’orientation.':family===1?'Peu adaptée à une courbure scalaire : elle distingue surtout le signe et ignore l’amplitude. Deux courbures de même orientation peuvent avoir un écart angulaire nul.':'Ignore l’amplitude globale du vecteur moyenne / dispersion. Deux profils proportionnels peuvent sembler identiques.';
 if(method==='dtw')warning='Autorise des associations entre couches différentes. Peut masquer un défaut de complémentarité si les fragments doivent correspondre strictement au même Z. Coût de calcul quadratique en nombre de couches.';
 if(method==='welsch'||method==='geman')warning='La pénalité sature : des écarts géométriques très différents peuvent recevoir des scores proches. À vérifier avant de rejeter des incompatibilités fortes.';
 if(method==='mahalanobis'&&family===1)warning='Une seule composante par couche : pas de corrélation multidimensionnelle à exploiter, seulement une correction de dispersion.';
 if(method==='euclidean')warning='La valeur augmente avec le nombre de composantes : les trois familles n’ont pas la même dimension. Leurs poids relatifs peuvent changer.';
 return {description:explanations[method]??'',warning};
}
export function installMetricMenus(selects){
 const menu=document.createElement('div'),tip=document.createElement('div');
 menu.className='metric-options';menu.id='metric-options';menu.hidden=true;menu.setAttribute('role','listbox');
 tip.className='metric-tooltip';tip.id='metric-tooltip';tip.hidden=true;tip.setAttribute('role','tooltip');
 document.body.append(menu,tip);
 let active=null,focused=0;
 const buttons=selects.map((select,family)=>{
  select.hidden=true;
  const button=document.createElement('button');button.type='button';button.className='metric-trigger';button.setAttribute('role','combobox');button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-controls',menu.id);button.setAttribute('aria-expanded','false');
  button.setAttribute('aria-label',['Distance · courbures locales','Distance · courbures des patchs','Distance · normales'][family]);
  select.after(button);
  const update=()=>{button.textContent=(metricNames[select.value]??select.value)+' ▾';const help=metricHelp(select.value,family);button.title=help.description+(help.warning?' Attention : '+help.warning:'');};
  select.addEventListener('change',update);update();
  button.addEventListener('click',()=>active?.button===button?close():open({select,family,button}));
  button.addEventListener('keydown',event=>{if(['ArrowDown','ArrowUp','Enter',' '].includes(event.key)){event.preventDefault();open({select,family,button});}});
  return {button,update};
 });
 function close(restore=false){if(active){active.button.setAttribute('aria-expanded','false');if(restore)active.button.focus({preventScroll:true});}menu.hidden=true;tip.hidden=true;active=null;}
 function position(){if(!active)return;const r=active.button.getBoundingClientRect(),width=Math.min(310,innerWidth-16);menu.style.width=width+'px';menu.style.left=Math.max(8,Math.min(r.left,innerWidth-width-8))+'px';const height=Math.min(360,innerHeight-32);menu.style.maxHeight=height+'px';menu.style.top=Math.max(8,Math.min(r.bottom+4,innerHeight-height-8))+'px';}
 function help(method,item){const info=metricHelp(method,active.family);tip.replaceChildren();const title=document.createElement('strong'),description=document.createElement('p');title.textContent=metricNames[method];description.textContent=info.description;tip.append(title,description);if(info.warning){const warning=document.createElement('p');warning.className='metric-warning';warning.textContent='Attention : '+info.warning;tip.append(warning);}tip.hidden=false;const r=menu.getBoundingClientRect(),row=item.getBoundingClientRect(),width=Math.min(370,innerWidth-16);tip.style.width=width+'px';tip.style.left=(r.right+width+16<=innerWidth?r.right+8:Math.max(8,r.left-width-8))+'px';tip.style.top='8px';tip.style.top=Math.max(8,Math.min(row.top,innerHeight-tip.offsetHeight-8))+'px';}
 function focus(index){const items=[...menu.children];focused=(index+items.length)%items.length;items[focused].focus({preventScroll:true});items[focused].scrollIntoView({block:'nearest'});}
 function open(owner){close();active=owner;owner.button.setAttribute('aria-expanded','true');menu.setAttribute('aria-label',owner.button.getAttribute('aria-label'));menu.replaceChildren();for(const [method,label]of Object.entries(metricNames)){const item=document.createElement('button');item.type='button';item.className='metric-option';item.id='metric-option-'+method;item.setAttribute('role','option');item.setAttribute('aria-selected',String(owner.select.value===method));item.setAttribute('aria-describedby',tip.id);item.textContent=label;item.addEventListener('pointerenter',()=>help(method,item));item.addEventListener('focus',()=>{focused=[...menu.children].indexOf(item);help(method,item);});item.addEventListener('click',()=>{owner.select.value=method;owner.select.dispatchEvent(new Event('change',{bubbles:true}));close();owner.button.focus({preventScroll:true});});menu.append(item);}menu.hidden=false;position();focus(Object.keys(metricNames).indexOf(owner.select.value));}
 menu.addEventListener('keydown',event=>{if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();focus(focused+(event.key==='ArrowDown'?1:-1));}else if(event.key==='Home'||event.key==='End'){event.preventDefault();focus(event.key==='Home'?0:menu.children.length-1);}else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);}else if(event.key==='Tab'){close(true);}});
 document.addEventListener('pointerdown',event=>{if(active&&!menu.contains(event.target)&&!active.button.contains(event.target))close();});
 document.addEventListener('scroll',event=>{if(active&&!menu.contains(event.target))close();},true);
 window.addEventListener('resize',()=>close());
 return {sync(){close();buttons.forEach(({update})=>update());}};
}
