// Rigid least-squares plane leveling: preserve thickness and all point distances.
export function levelingTransform(raw,targetZ=null){
 const n=raw.length/3;if(!Number.isInteger(n)||n<3)throw Error('Au moins trois points sont nécessaires pour mettre un fragment à plat.');
 const center=[0,0,0];for(let i=0;i<raw.length;i++){if(!Number.isFinite(raw[i]))throw Error('Coordonnées non finies.');center[i%3]+=raw[i]/n;}
 const a=Array.from({length:3},()=>[0,0,0]),v=[[1,0,0],[0,1,0],[0,0,1]];
 for(let i=0;i<raw.length;i+=3){const p=[0,1,2].map(d=>raw[i+d]-center[d]);for(let r=0;r<3;r++)for(let c=0;c<3;c++)a[r][c]+=p[r]*p[c]/n;}
 for(let iter=0;iter<40;iter++){let p=0,q=1;for(let r=0;r<3;r++)for(let c=r+1;c<3;c++)if(Math.abs(a[r][c])>Math.abs(a[p][q])){p=r;q=c;}if(Math.abs(a[p][q])<Math.max(1,...a.map((r,i)=>Math.abs(r[i])))*1e-14)break;const t=.5*Math.atan2(2*a[p][q],a[q][q]-a[p][p]),co=Math.cos(t),si=Math.sin(t),pp=a[p][p],qq=a[q][q],pq=a[p][q];for(let k=0;k<3;k++)if(k!==p&&k!==q){const x=a[k][p],y=a[k][q];a[k][p]=a[p][k]=co*x-si*y;a[k][q]=a[q][k]=si*x+co*y;}a[p][p]=co*co*pp-2*si*co*pq+si*si*qq;a[q][q]=si*si*pp+2*si*co*pq+co*co*qq;a[p][q]=a[q][p]=0;for(let k=0;k<3;k++){const x=v[k][p],y=v[k][q];v[k][p]=co*x-si*y;v[k][q]=si*x+co*y;}}
 const order=[0,1,2].sort((i,j)=>a[i][i]-a[j][j]);if(a[order[1]][order[1]]<=Math.max(1,a[order[2]][order[2]])*1e-12)throw Error('Plan indéterminé : points alignés ou confondus.');
 const normal=v.map(row=>row[order[0]]);if(normal[2]<0)for(let i=0;i<3;i++)normal[i]*=-1;
 const [x,y,z]=normal,k=[[0,0,-x],[0,0,-y],[x,y,0]],r=Array.from({length:3},(_,i)=>Array.from({length:3},(_,j)=>+(i===j)+k[i][j]+k[i].reduce((s,value,d)=>s+value*k[d][j],0)/(1+z)));
 const height=targetZ??center[2],destination=[center[0],center[1],height],matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];for(let i=0;i<3;i++){for(let j=0;j<3;j++)matrix[i*4+j]=r[i][j];matrix[i*4+3]=destination[i]-r[i].reduce((s,value,d)=>s+value*center[d],0);}
 return {matrix,normal,center,angleDegrees:Math.acos(Math.min(1,Math.max(-1,z)))*180/Math.PI};
}
