const percentFormat=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:1});

export function progressPercent(done,total){
 if(done>=total&&total>0)return '100 %';
 if(done<=0||total<=0)return '0 %';
 const percent=Math.floor(1000*done/total)/10;
 return percent<.1?'< 0,1 %':percentFormat.format(percent)+' %';
}

export function remainingTime(done,total,elapsedMs){
 if(!Number.isFinite(done)||!Number.isFinite(total)||!Number.isFinite(elapsedMs)||total<=0)return null;
 if(done>=total)return '0 s';
 if(done<=0||elapsedMs<750)return null;
 const seconds=Math.ceil((elapsedMs/1000)*(total-done)/done);
 if(seconds<60)return seconds+' s';
 const minutes=Math.ceil(seconds/60);
 if(minutes<60)return minutes+' min';
 const hours=Math.floor(minutes/60);
 if(hours<24)return hours+' h'+(minutes%60?' '+minutes%60+' min':'');
 const days=Math.floor(hours/24);
 return days+' j'+(hours%24?' '+hours%24+' h':'');
}

// A stage can have a real counter or an indeterminate setup phase. The
// estimator starts over when the stage or the counter's unit changes.
export function createCalculationProgress({root,bar,summary}){
 let stage=null,started=0,completed=0,work=null,lastDraw=0;
 function update(name,done,total){
  const units=Number.isFinite(total)&&total>0?total:null;
  const now=performance.now();
  if(name!==stage||units!==work||units!==null&&done<completed){
   stage=name;work=units;started=now;lastDraw=-Infinity;
  }
  completed=units===null?0:Math.min(units,Math.max(0,done??0));
  root.hidden=false;
  if(now-lastDraw<150&&completed!==work)return;
  lastDraw=now;
  if(work===null){
   bar.removeAttribute('value');
   summary.textContent=stage+' · estimation en cours…';
  }else{
   bar.max=work;bar.value=completed;
   const eta=remainingTime(completed,work,now-started);
   summary.textContent=stage+' · '+progressPercent(completed,work)+(eta?' · temps restant pour l’étape ≈ '+eta:' · estimation en cours…');
  }
 }
 return {update,finish(){root.hidden=true;stage=null;work=null;}};
}
