import {ANIMAL_ACTIONS} from './animal-actions-data.js';

// Game divides a plan into batches before asking for entry positions.
// This limit applies to a single batch, never to the history of the raid.
export const ACTIVE_WAVE_LIMIT=16;

export function raidFootprintRadius(species){
 if(typeof species!=='string')return null;
 const radius=ANIMAL_ACTIONS.animals[species]?.presentation?.footprint?.radius;
 return Number.isFinite(radius)&&radius>0?radius:null;
}
