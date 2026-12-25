// Short-lived visual contacts survive skipped publications, never a saved game.
const markers = new Map([
  ['farm_sow', 'soil'], ['farm_seeds_drop', 'seed'], ['soil', 'splash'],
  ['farm_hoe_dig', 'soil'], ['farm_plant_pull', 'leaf'], ['farm_harvest_pick', 'leaf'],
  ['farm_crop_interact', 'leaf'], ['farm_crate_move', 'lift']
]);

export class VillageContacts {
  reset() {
    this.active = [];
    this.carriers = new Map();
    this.inbound = new Set();
    this.at = null;
  }
  constructor() { this.reset(); }

  update(state, lookup, events, groups) {
    const now = state.elapsed;
    if (this.at !== null && (now < this.at || now - this.at > .25)) this.reset();
    this.at = now;
    this.active = this.active.filter(c => now - c.start < c.duration);
    const emit = (kind, point, duration = .55) => {
      if (!Number.isFinite(point?.x) || !Number.isFinite(point.z)) return;
      if (this.active.length >= 24) this.active.shift();
      this.active.push({kind, x:point.x, z:point.z, start:now, duration});
    };
    for (const group of groups) for (const marker of group) {
      const kind = markers.get(marker.kind);
      if (!kind) continue;
      const point = lookup.resolveTarget(marker.phase, marker.targetId);
      emit(kind, point ?? marker);
    }
    // Track displacement, not the looping carry clip: a closed gate produces no dust.
    const next = new Map();
    const inbound = new Set();
    for (const w of state.workers) {
      if (w.status === 'arriving' && !w.raidReturn && !w.incapacitated) inbound.add(w.id);
      else if (this.inbound.has(w.id) && !state.raid && !w.incapacitated &&
               ['idle','waiting','walking','acting'].includes(w.status)) emit('arrival', w, .65);
      if (w.status !== 'carrying' || !w.crateId || w.gateWaiting || w.incapacitated) continue;
      const prior = this.carriers.get(w.id);
      const same = prior?.crateId === w.crateId;
      const distance = same ? Math.hypot(w.x-prior.x, w.z-prior.z) : 0;
      if (same && distance < 1.25) next.set(w.id, prior);
      else {
        if (same && distance < 2.5) emit('step', w, .32);
        next.set(w.id, {crateId:w.crateId, x:w.x, z:w.z});
      }
    }
    this.carriers = next;
    this.inbound = inbound;
    for (const e of events) {
      if (e.type === 'PlacementCommitted' && e.kind === 'center') emit('center', e.presentation, .85);
      if (e.type === 'HiringConfirmed' && e.count > 0) {
        // Hires are appended at the village entrance. One welcome per entrance, not per person.
        const entries = new Set();
        for (const w of state.workers.slice(-e.count)) {
          if (!entries.has(w.villageId)) emit('hire', w, .85);
          entries.add(w.villageId);
        }
      }
      if (e.type === 'WallChainBuilt' && e.count > 0) {
        const points = e.presentation?.points ?? [e.presentation];
        const count = Math.min(8, points.length);
        for (let i = 0; i < count; ++i)
          emit('wall', points[Math.round(i*(points.length-1)/Math.max(1,count-1))], .7);
      }
      if (e.type === 'RepairApplied') emit('repair', e.presentation, .75);
      if (e.type === 'BlessingApplied') emit('bless', e.presentation, 1.1);
      if (e.type === 'CropPicked') emit('lift', lookup.resolveTarget('harvest', e.targetId));
      if (e.type === 'CrateDropped') emit('drop', e.presentation);
      if (e.type === 'CrateDelivered') emit('delivery', lookup.resolveTarget('crate', e.targetId), .8);
    }
  }

  rows(now) {
    return this.active.map(c => [c.kind, c.x, c.z, now-c.start, c.duration]);
  }
}
