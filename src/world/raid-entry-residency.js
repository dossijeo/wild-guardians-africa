// Finite sparse residency demand; never fills the expanded active rectangle.
export const MAX_COLD_RAID_CHUNK_BATCH=16;
// Terrain and solid contacts sampled around an animal by beast physics.
export const BEAST_CONTACT_RADIUS=8;

// An exit is a physical corridor. Local navigation alone only samples the
// terrain. A missing chunk may nominate a candidate for residency, never a body.
export function raidExitClear(nav,point,exit,radius){
  if(nav.segmentClear?!nav.segmentClear(point,exit,radius,null,false):!nav.path(point,exit,radius,null,false))return false;
  if(!nav.raidExitSweep)return true;
  const result=nav.raidExitSweep(point,exit,radius);
  return result===1||result===-1&&!!nav.raidEntryResident;
}

export function raidEntryChunks(entry, radii, contactRadius=0) {
  const keys = new Set();
  if (!entry) return keys;
  for (let i = 0; i < radii.length; i++) {
    for (const point of [entry.entries[i], entry.exits[i]]) {
      const radius = Math.max(radii[i],point===entry.entries[i]?contactRadius:0) + 1;
      for (let z = Math.floor((point.z - radius + 24) / 48); z <= Math.floor((point.z + radius + 24) / 48); z++) {
        for (let x = Math.floor((point.x - radius + 24) / 48); x <= Math.floor((point.x + radius + 24) / 48); x++) keys.add(`${x},${z}`);
      }
    }
  }
  return keys;
}
export function addRaidCorridorChunks(keys, animal, points) {
  const margin = animal.radius + 1;
  let previous = animal;
  for (const point of points) {
    for (let z = Math.floor((Math.min(previous.z, point.z) - margin + 24) / 48);
      z <= Math.floor((Math.max(previous.z, point.z) + margin + 24) / 48); z++) {
      for (let x = Math.floor((Math.min(previous.x, point.x) - margin + 24) / 48);
        x <= Math.floor((Math.max(previous.x, point.x) + margin + 24) / 48); x++) keys.add(`${x},${z}`);
    }
    previous = point;
  }
}
export function raidResidentDemand(state, nav) {
  const keys = new Set(), pending = nav.raidEntryDemand ?? nav.pendingRaidEntry;
  if(state.raid)for(const key of nav.raidConnectivityDemand??[])keys.add(key);
  const add = (entry, radii) => { for (const key of raidEntryChunks(entry, radii, BEAST_CONTACT_RADIUS)) keys.add(key); };
  if (pending) add(pending.entry, pending.radii);
  for (const actor of state.raid?.animals ?? []) {
    if (actor.status === 'gone') continue;
    add({entries: [actor], exits: [actor.exit ?? actor.spawn]}, [actor.radius]);
    if (actor.path?.length) {
      const point = actor.path[0], length = Math.hypot(point.x - actor.x, point.z - actor.z);
      const t = length ? Math.min(1, 4 / length) : 0;
      const next = {x: actor.x + (point.x - actor.x) * t, z: actor.z + (point.z - actor.z) * t};
      add({entries: [actor], exits: [next]}, [actor.radius]);
    }
  }
  return keys;
}
export function includeRaidBounds(bounds, keys) {
  const result = [...bounds];
  for (const key of keys) {
    const [x, z] = key.split(',').map(Number);
    result[0] = Math.min(result[0], x * 48 - 24); result[1] = Math.min(result[1], z * 48 - 24);
    result[2] = Math.max(result[2], x * 48 + 24); result[3] = Math.max(result[3], z * 48 + 24);
  }
  return result;
}
