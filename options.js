import {defaultPrefs,defaultLayout,readSetting,validLayout} from './display-settings.js';
const $=id=>document.getElementById(id);
let prefs=readSetting('tabula-display',defaultPrefs),layout=readSetting('tabula-layout',defaultLayout);
if(!validLayout(layout))layout=structuredClone(defaultLayout);
const names={parametersPanel:'Paramètres',scenePanel:'Vue 3D et outils'};
function savePrefs(){localStorage.setItem('tabula-display',JSON.stringify(prefs));}
function fillPrefs(){document.querySelectorAll('[data-option]').forEach(el=>{if(el.type==='checkbox')el.checked=prefs[el.dataset.option];else el.value=prefs[el.dataset.option];});}
for(const el of document.querySelectorAll('[data-option]'))el.oninput=()=>{const value=el.type==='checkbox'?el.checked:el.type==='color'?el.value:Number(el.value);if(typeof value==='number'&&(!el.value||!Number.isFinite(value)||value<Number(el.min)||value>Number(el.max)))return;prefs[el.dataset.option]=value;savePrefs();};
$('resetOptions').onclick=()=>{prefs={...defaultPrefs};fillPrefs();savePrefs();};
$('closeWindow').onclick=()=>{if(window.parent!==window)window.parent.postMessage('tabula-close-options',location.origin);else if(window.opener)window.close();else location.href='./';};
function fillLayout(){const b=layout[$('layoutPanel').value];for(const k of ['x','y','w','h'])$('layout'+k).value=b[k]+(['x','y'].includes(k)?1:0);}
function draw(){for(const [id,b]of Object.entries(layout)){const el=document.querySelector(`[data-panel="${id}"]`);el.style.left=b.x/12*100+'%';el.style.top=b.y/24*100+'%';el.style.width=b.w/12*100+'%';el.style.height=b.h/24*100+'%';el.classList.toggle('active',$('layoutPanel').value===id);}fillLayout();}
function commit(candidate){if(!validLayout(candidate)){$('layoutStatus').textContent='Position indisponible : évitez les chevauchements et les bords de la grille.';return false;}layout=candidate;localStorage.setItem('tabula-layout',JSON.stringify(layout));$('layoutStatus').textContent='Disposition enregistrée et appliquée.';draw();return true;}
for(const [id,name]of Object.entries(names)){const box=document.createElement('div');box.className='layout-box';box.dataset.panel=id;box.innerHTML=`<strong>${name}</strong><span>Déplacer</span><button class="layout-resize" aria-label="Redimensionner ${name}">↘</button>`;$('layoutEditor').appendChild(box);
box.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();$('layoutPanel').value=id;draw();const resize=!!e.target.closest('button'),start={...layout[id]},rect=$('layoutEditor').getBoundingClientRect(),x=e.clientX,y=e.clientY;box.setPointerCapture(e.pointerId);box.onpointermove=ev=>{const dx=Math.round((ev.clientX-x)/rect.width*12),dy=Math.round((ev.clientY-y)/rect.height*24),b={...start};if(resize){b.w=Math.max(3,Math.min(12-b.x,start.w+dx));b.h=Math.max(4,Math.min(24-b.y,start.h+dy));}else {b.x=Math.max(0,Math.min(12-b.w,start.x+dx));b.y=Math.max(0,Math.min(24-b.h,start.y+dy));}commit({...layout,[id]:b});};box.onpointerup=box.onpointercancel=()=>{box.onpointermove=null;};};}
$('layoutPanel').onchange=draw;
for(const k of ['x','y','w','h'])$('layout'+k).onchange=()=>{const id=$('layoutPanel').value,b={...layout[id],[k]:Number($('layout'+k).value)-(['x','y'].includes(k)?1:0)};commit({...layout,[id]:b});fillLayout();};
$('resetLayout').onclick=()=>commit(structuredClone(defaultLayout));
window.addEventListener('storage',e=>{if(e.key==='tabula-display'){prefs=readSetting(e.key,defaultPrefs);fillPrefs();}if(e.key==='tabula-layout'){const candidate=readSetting(e.key,defaultLayout);if(validLayout(candidate)){layout=candidate;draw();}}});
fillPrefs();draw();
