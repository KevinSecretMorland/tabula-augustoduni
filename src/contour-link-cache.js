import {groupingPreparation} from './grouping-cache.js';
import {nativePatchLinks} from './native-compute.js';
// The reference builder is injected to avoid a module cycle.
export async function preparedContourLinks(sets,raws,reference,options={}){if(options.cancelled?.())throw Error('Recherche de voisinage annulée.');const preparation=groupingPreparation(sets,raws);if(preparation.links)return preparation.links;const links=await nativePatchLinks(sets,raws,options)??sets.map((s,f)=>reference(s,raws[f]));if(options.cancelled?.())throw Error('Recherche de voisinage annulée.');preparation.stats.linkBuilds++;preparation.links=links;return links;}
