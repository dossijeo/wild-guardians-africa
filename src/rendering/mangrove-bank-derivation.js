import {validateSpatialTerrainState} from '../world/wild-engine/spatial-state.js';
import {createSpatialTerrainView} from '../world/wild-engine/spatial-terrain-view.js';
import {mangroveBankBytes} from './mangrove-shore.js';

// The mud worker already owns the chunk job. Reuse its native sampler across
// regions until the procedural recipe (including settlement water falloff) changes.
export function createMangroveBankDerivation(core) {
  let recipe, field;
  return function derive(state, cx, cz) {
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
    return mangroveBankBytes(field, {minX: cx * 48 - 24, minZ: cz * 48 - 24});
  };
}
