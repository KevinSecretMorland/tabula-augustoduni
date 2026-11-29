import {nativeOrFallback} from './native-compute.js';
import {profileCompatibility} from './profile-contact.js';
// Local surface compatibility, not a solid-volume collision test.
// One rigid XY placement for the entire patch/block; no per-layer fitting.
export function contactSurface(patches,raw,rotation=0,zOffset=0,contourCenter=null,{requireMeanNormal=true}={}){
 const unique=new Map(),c=Math.cos(rotation),s=Math.sin(rotation);
 for(const patch of patches)for(const piece of patch.pieces??[patch]){
  const normal=piece.normal??[0,0],fallback=[c*normal[0]+s*normal[1],-s*normal[0]+c*normal[1]];
  for(const id of piece.indices){if(unique.has(id))continue;const x=raw[id*3],y=raw[id*3+1],z=raw[id*3+2]-zOffset;let nx=fallback[0],ny=fallback[1];
   if(piece.fit&&Number.isFinite(piece.fit.x)&&Number.isFinite(piece.fit.y)){const sign=piece.fit.convexity??(Math.sign(piece.fit.curvature)||1);nx=(x-piece.fit.x)*sign;ny=(y-piece.fit.y)*sign;}
   const length=Math.hypot(nx,ny);if(length>1e-12&&[x,y,z].every(Number.isFinite))unique.set(id,[x,y,z,nx/length,ny/length,piece.layer??z]);
  }
 }
 const points=[...unique.values()];if(!points.length)throw Error('Points ou normales insuffisants pour le contact.');
 const center=[0,0,0],normal=[0,0];for(const p of points){for(let d=0;d<3;d++)center[d]+=p[d]/points.length;normal[0]+=p[3];normal[1]+=p[4];}
 const length=Math.hypot(...normal),hasMeanNormal=length>=1e-8*points.length;
 if(requireMeanNormal&&!hasMeanNormal)throw Error('Normale moyenne indéterminée : zone trop fermée pour une mise en contact unique.');
 return {points,center,contourCenter,normal:hasMeanNormal?normal.map(v=>v/length):points[0].slice(3,5)};
}
export function mechanicalContact(a,b,tolerance=.1){
 if(!(tolerance>0&&Number.isFinite(tolerance)))throw Error('La tolérance de contact doit être strictement positive.');
 return contactResult(a,b,tolerance,profileCompatibility(a,b,tolerance));}
function contactResult(a,b,tolerance,best){const initial={score:best.initialScore};
 // Map the fitted canonical XY frame back into source coordinates.
 const angleA=Math.atan2(a.normal[1],a.normal[0]),angleB=Math.atan2(b.normal[1],b.normal[0]),angle=angleA+Math.PI-angleB+best.pose.angle,c=Math.cos(angle),s=Math.sin(angle),[nx,ny]=a.normal;
 return {score:best.score,contact:best.contact,penetration:best.penetration,gap:best.gap,initialScore:initial.score,gain:best.score-initial.score,tolerance,points:[a.points.length,b.points.length],registration:{mode:'rigid-xy-z-locked',iterations:best.pose.iterations,rotationCorrection:best.pose.angle,translationCorrection:[best.pose.x,best.pose.y,0]},placement:{rotationZ:angle,translation:[a.center[0]-c*b.center[0]+s*b.center[1]+ny*best.pose.x+nx*best.pose.y,a.center[1]-s*b.center[0]-c*b.center[1]-nx*best.pose.x+ny*best.pose.y,0]},rms:best.rms,normalAngleDegrees:best.normalAngleDegrees,samplingStep:best.samplingStep,samples:best.samples,matchedLayers:best.matchedLayers,layers:best.layers,method:best.method};
}

export function contactText(result){return result.pending?'Compatibilité géométrique · calcul C++ en cours…':result.error?result.error:`Indice de compatibilité géométrique ${result.score.toFixed(1)} % · profils par couche, recalage XY et Z verrouillé · avant recalage ${result.initialScore.toFixed(1)} % · écart RMS ${result.rms===null?'indéterminé':result.rms.toPrecision(4)} · couverture ${result.contact.toFixed(1)} % · écart des normales ${result.normalAngleDegrees===null?'indéterminé':result.normalAngleDegrees.toFixed(1)+'°'} · pénétration locale possible ${result.penetration.toFixed(1)} % · ${result.matchedLayers} couches appariées · tolérance ${result.tolerance}`;}

export async function mechanicalContactAsync(a,b,tolerance=.1,options={}){if(!(tolerance>0&&Number.isFinite(tolerance)))throw Error('La tolérance de contact doit être strictement positive.');const best=await nativeOrFallback({op:'contact',a,b,tolerance},options);return best?contactResult(a,b,tolerance,best):mechanicalContact(a,b,tolerance);}
