import {validateSpatialTerrainState} from '../world/wild-engine/spatial-state.js';
import {createSpatialTerrainView} from '../world/wild-engine/spatial-terrain-view.js';
import {BufferAttribute,BufferGeometry} from 'three';
import {prepareNaturalWaterBed} from './natural-water-edges.js';
import {mangroveBankBytes} from './mangrove-shore.js';

// The mud worker already owns the chunk job. Reuse its native sampler across
// regions until the procedural recipe (including settlement water falloff) changes.
export function createMangroveBankDerivation(core) {
  let recipe, field;
  function regionField(state, cx, cz) {
    validateSpatialTerrainState(state);
    if (state.biome !== 'mangrove') throw TypeError('Expected mangrove terrain');
    const key = JSON.stringify(state);
    if (key !== recipe) {
      recipe = null;
      core.generate(state.seed, cx, cz, state.biome, state);
      for (let i=0; i<state.settlements.length; i+=256) core.applySettlements(state.settlements.slice(i,i+256));
      field = createSpatialTerrainView(core);
      recipe = key;
    }
    return field;
  }
  function derive(state,cx,cz) {
    return mangroveBankBytes(regionField(state,cx,cz), {minX:cx*48-24,minZ:cz*48-24});
  }
  derive.waterBed = (state,cx,cz,positions) => {
    const geometry = new BufferGeometry();
    try {
      geometry.setAttribute('position',new BufferAttribute(positions,3));
      const world = {state:{biome:'manglares'},nav:{field:regionField(state,cx,cz)}};
      return prepareNaturalWaterBed(world,geometry,cx,cz,{yielding:false,directWetland:true}).next().value;
    } finally { geometry.dispose(); }
  };
  return derive;
}
