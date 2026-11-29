// Adjacent gaps after sorting all source Z coordinates; zero gaps are retained.
export function zSpacing(points){
 const zs=new Float64Array(points.length/3);for(let i=0;i<zs.length;i++){zs[i]=points[i*3+2];if(!Number.isFinite(zs[i]))throw Error('Coordonnée Z non finie');}zs.sort();
 let duplicates=0,minPositive=Infinity,max=0,sumSquares=0,positive=0;
 for(let i=1;i<zs.length;i++){const gap=zs[i]-zs[i-1];if(gap===0)duplicates++;else{positive++;minPositive=Math.min(minPositive,gap);}max=Math.max(max,gap);sumSquares+=gap*gap;}
 const range=zs.length?zs.at(-1)-zs[0]:0;
 return {points:zs.length,levels:zs.length-duplicates,zeroGaps:duplicates,mean:zs.length>1?range/(zs.length-1):null,rms:zs.length>1?Math.sqrt(sumSquares/(zs.length-1)):null,positiveMean:positive?range/positive:null,minPositive:positive?minPositive:null,max:zs.length>1?max:null};
}
