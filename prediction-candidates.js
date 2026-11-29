// Recover the top stored ML scores, not geometric distances for every pair.
export function storedPredictionCandidates(global,sets,k=1){
 const count=Math.max(1,Math.min(10,Math.round(k))),rows=[];
 for(let a=0;a<sets[0].length;a++){let best=[];if(global.candidateA&&count<=global.candidateA.k){for(let n=0;n<count;n++){const at=a*global.candidateA.k+n,b=global.candidateA.ids[at];if(b>=0)best.push({b,score:global.candidateA.scores[at]});}}
  else if(global.scores){for(let b=0;b<sets[1].length;b++){const score=global.scores[a*global.bCount+b];if(!Number.isFinite(score))continue;let at=0;while(at<best.length&&best[at].score>=score)at++;if(at<count){best.splice(at,0,{b,score});if(best.length>count)best.pop();}}}
  best.forEach((row,i)=>rows.push({a:sets[0][a],b:sets[1][row.b],rank:i+1,mlScore:row.score}));
 }return rows;
}
