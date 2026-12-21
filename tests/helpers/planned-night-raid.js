import {spawnRaid} from '../../src/simulation/raids.js';

// Directly starting a raid skips the clock event that records its plan.
// Persist the same group and completion flag as the normal clock path.
export function spawnPlannedNightRaid(state,group,nav){
 const plan=state.nightPlan={at:state.time,group,done:false};
 plan.done=spawnRaid(state,plan,nav)!==false;
}
