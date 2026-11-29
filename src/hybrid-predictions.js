import {prepareNativePredictions} from './native-predictions.js';
import {prepareDistancePlan,metalConfiguration,decodeFloat32} from './prediction-distance-plan.js';
const tick=()=>new Promise(r=>setTimeout(r,0));
export class GPUFallback extends Error {constructor(message){super(message);this.name='GPUFallback';}}
export async function createHybridPredictions({sets,metricContext,scoreGroups,scoreGroupsGPU=null,nativeModel=null,cpuBridge=globalThis.window?.webkit?.messageHandlers?.predictionCPU,threshold=.5,enabled=true,bridge=globalThis.window?.webkit?.messageHandlers?.predictionGPU,cancelled=()=>false,progress=()=>{},now=null}){
 const plan=prepareDistancePlan(sets,metricContext),total=plan.aCount*plan.bCount;let native=null,nativeActive=false,nativeMilliseconds=Infinity,hybridMilliseconds=Infinity;let id=null,gpu=false,reason='CPU optimisé',maxScoreError=0,refinements=0,gpuMilliseconds=0;
 const clock=now??(()=>globalThis.performance?.now()??Date.now());
 const cpuScore=index=>Math.fround(scoreGroups(plan.groups(index)));
 async function deviceBatch(start,count){const result=await bridge.postMessage({op:'batch',id,start,count});if(result?.count!==count)throw Error('Lot GPU incomplet.');const values=decodeFloat32(result.data);if(values.length!==count*3)throw Error('Lot GPU incomplet.');gpuMilliseconds+=result.gpuMilliseconds??0;return values;}
 function validate(values,start,samples=32){for(let n=0;n<Math.min(samples,values.length/3);n++){const i=Math.floor(n*(values.length/3)/Math.min(samples,values.length/3)),groups=Array.from(values.subarray(i*3,i*3+3)),exactGroups=plan.groups(start+i);let approx=Math.fround(scoreGroupsGPU?scoreGroupsGPU(groups):scoreGroups(groups));const exact=Math.fround(scoreGroups(exactGroups));if(!Number.isFinite(approx)||Math.abs(approx-threshold)<=5e-4)approx=exact;const error=Math.abs(approx-exact);maxScoreError=Math.max(maxScoreError,error);if(groups.some((v,g)=>!Number.isFinite(v)||Math.abs(v-exactGroups[g])>5e-6*(1+Math.abs(exactGroups[g])))||(!Number.isFinite(approx)&&Number.isFinite(exact))||error>2e-4||(approx>=threshold)!==(exact>=threshold))return false;}return true;}

 function gpuScoreAt(values,i,index){const at=i*3,groups=[values[at],values[at+1],values[at+2]];let value=Math.fround(scoreGroupsGPU?scoreGroupsGPU(groups):scoreGroups(groups));if(!Number.isFinite(groups[0])||!Number.isFinite(groups[1])||!Number.isFinite(groups[2])||!Number.isFinite(value)||Math.abs(value-threshold)<=5e-4){value=cpuScore(index);refinements++;}return value;}
 let cached=null;
 if(enabled&&bridge&&plan.gpuSupported&&total>=16384){
  try{
   progress('Préparation Metal et contrôle CPU/GPU…');const prepared=await bridge.postMessage(metalConfiguration(plan));id=prepared.id;if(!id)throw Error('Session GPU indisponible.');
   const size=Math.min(8192,total);for(let i=0;i<size;i++)cpuScore(i);const warm=await deviceBatch(0,size);for(let i=0;i<size;i++)gpuScoreAt(warm,i,i);const t0=clock();for(let i=0;i<size;i++)cpuScore(i);const cpuMs=clock()-t0,t1=clock(),values=await deviceBatch(0,size);for(let i=0;i<size;i++)gpuScoreAt(values,i,i);const gpuMs=clock()-t1;hybridMilliseconds=gpuMs;
   if(cancelled())throw Error('Prédictions annulées.');
   if(!validate(values,0,128))reason='CPU optimisé · contrôle numérique GPU non concluant';
   else if(gpuMs>=cpuMs*.9)reason=`CPU optimisé · plus rapide sur le lot de contrôle (${cpuMs.toFixed(1)} ms CPU / ${gpuMs.toFixed(1)} ms hybride complet)`;
   else{gpu=true;cached={start:0,count:size,values};reason=`Metal ${prepared.device??''} · distances GPU, classifieur CPU · contrôle ${cpuMs.toFixed(1)} / ${gpuMs.toFixed(1)} ms`;}
  }catch(error){reason='CPU optimisé · Metal indisponible : '+error.message;}
 }else if(!plan.gpuSupported)reason='CPU optimisé · méthode ou largeur non prise en charge par Metal';else if(!enabled)reason='CPU optimisé · GPU désactivé';else if(!bridge)reason='CPU optimisé · Metal accessible dans l’application Mac';else reason='CPU optimisé · jeu trop petit pour amortir les transferts GPU';
 if(cpuBridge&&nativeModel&&plan.gpuSupported&&total>=16384){
  try{
   native=await prepareNativePredictions(plan,nativeModel,{bridge:cpuBridge,cancelled,progress});
   const size=Math.min(8192,total);await native.batch(0,size);
   const t0=clock();for(let i=0;i<size;i++)cpuScore(i);const jsMs=clock()-t0;
   const t1=clock(),tested=await native.batch(0,size);nativeMilliseconds=clock()-t1;
   const checked=await native.batch(0,size,true);let valid=true;
   for(let n=0;n<128;n++){const i=Math.floor(n*size/128),exact=cpuScore(i),actual=checked.scores[i],g=plan.groups(i);if(!(Number.isNaN(exact)&&Number.isNaN(actual))&&(!Number.isFinite(actual)||Math.abs(actual-exact)>1e-6||(actual>=threshold)!==(exact>=threshold)))valid=false;for(let d=0;d<3;d++)if(!Number.isFinite(checked.groups[i*3+d])||Math.abs(checked.groups[i*3+d]-g[d])>1e-9*(1+Math.abs(g[d])))valid=false;}
   if(cancelled())throw Error('Prédictions annulées.');
   if(valid&&nativeMilliseconds<Math.min(jsMs,gpu?hybridMilliseconds:Infinity)*.9){nativeActive=true;gpu=false;cached=null;reason=`C++ parallèle · distances et classifieur natifs · contrôle ${jsMs.toFixed(1)} ms JavaScript / ${nativeMilliseconds.toFixed(1)} ms C++ complet`;}
   else{await native.close();native=null;reason+=valid?' · C++ testé, transfert non amorti':' · C++ écart numérique, moteur actuel conservé';}
  }catch(error){if(native)await native.close();native=null;reason+=' · C++ indisponible : '+error.message;}
 }
 if(!gpu&&id){await bridge.postMessage({op:'release',id}).catch(()=>{});id=null;}
 return {plan,cpuScore,scorePair:p=>cpuScore(p.a.id*plan.bCount+p.b.id),get description(){return reason;},get diagnostics(){return {backend:nativeActive?'cpp':gpu?'metal':'cpu',nativeControlMilliseconds:Number.isFinite(nativeMilliseconds)?nativeMilliseconds:null,reason,maxSampleScoreError:maxScoreError,cpuRefinements:refinements,gpuMilliseconds};},
  async batch(start,count){
   if(cancelled())throw Error('Prédictions annulées.');let values=null;
   if(nativeActive){try{
    const result=await native.batch(start,count),scores=result.scores;
    for(let n=0;n<Math.min(16,count);n++){const i=Math.floor(n*count/Math.min(16,count)),exact=cpuScore(start+i),actual=scores[i];if(!(Number.isNaN(exact)&&Number.isNaN(actual))&&(!Number.isFinite(actual)||Math.abs(actual-exact)>1e-6))throw Error('Dérive numérique C++ détectée.');}
    for(let i=0;i<count;i++)if(Number.isFinite(scores[i])&&Math.abs(scores[i]-threshold)<=1e-6){scores[i]=cpuScore(start+i);refinements++;}
    if(cancelled())throw Error('Prédictions annulées.');return scores;
   }catch(error){throw new GPUFallback(error.message);}}

   if(gpu){try{if(cached&&start===cached.start&&count===cached.count){values=cached.values;cached=null;}else{cached=null;values=await deviceBatch(start,count);}if(!validate(values,start,16))throw Error('Dérive numérique détectée.');}catch(error){throw new GPUFallback(error.message);}}
   const scores=new Float32Array(count);let since=clock();
   for(let i=0;i<count;i++){
    let value;
    if(values)value=gpuScoreAt(values,i,start+i);
    else value=cpuScore(start+i);
    scores[i]=value;
    if(i%256===0&&clock()-since>12){if(cancelled())throw Error('Prédictions annulées.');progress(`${reason} · ${(start+i).toLocaleString('fr-FR')} / ${total.toLocaleString('fr-FR')}`);await tick();since=clock();}
   }
   return scores;
  },disableGPU(message){gpu=false;nativeActive=false;cached=null;reason='CPU optimisé · repli complet après '+message;},async close(){if(native){await native.close();native=null;}if(id){await bridge.postMessage({op:'release',id}).catch(()=>{});id=null;}}
 };
}
