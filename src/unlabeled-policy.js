export function regionContainsPair(zones,pair){return Boolean(pair&&zones.some(z=>z.indices.has(z.fragment?pair.b.anchor:pair.a.anchor)));}
export function unlabeledRule(automatic,isUnlabeled,includeNeighbors){return row=>row.label===1?1:isUnlabeled(row.pair)?-1:0;}

export function groundTruthPointLabels(counts,positive,zones){const result=counts.map(n=>new Int8Array(n));for(const [source,pair]of positive??[]){if(source>=0&&source<result[1].length)result[1][source]=1;if(pair.target>=0&&pair.target<result[0].length)result[0][pair.target]=1;}for(const z of zones)for(const i of z.indices)if(i>=0&&i<result[z.fragment].length)result[z.fragment][i]=z.label??-1;return result;}

export function manualPairLabel(zones,pair,fallback=0){for(let n=zones.length-1;n>=0;n--){const z=zones[n];if(z.indices.has(z.fragment?pair.b.anchor:pair.a.anchor))return z.label??-1;}return fallback;}
