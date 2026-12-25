import {temperament} from './actors/temperament.mjs';
import {Familiarity} from './actors/familiarity.mjs';
import {Emotions} from './actors/emotions.mjs';

// Short-lived visual contacts survive skipped publications, never a saved game.
const markers = new Map([
  ['farm_sow', 'soil'], ['farm_seeds_drop', 'seed'], ['soil', 'splash'],
  ['farm_hoe_dig', 'soil'], ['farm_plant_pull', 'leaf'], ['farm_harvest_pick', 'leaf'],
  ['farm_crop_interact', 'leaf'], ['farm_crate_move', 'lift']
]);

// Sample the original rest interval rather than starting another animation clock.
// Only the neck moves; the base clip, feet and hand attachments retain their phase.
export function restPose(worker, now) {
  const rest = worker.idleState;
  if (rest?.mode !== 'rest' || !(rest.elapsed > 0 && rest.remaining > 0)) return null;
  const t = Math.min(1, rest.elapsed / .52, rest.remaining / .42);
  const weight = t*t*(3-2*t);
  const traits = temperament(worker);
  const curious = ((traits >>> 8) & 255)/255, energy = (traits >>> 16)/255;
  const phase = (traits & 255)/255;
  const breath = now * (1.23 + .89*energy) + phase*6.283185;
  return [weight*(.046+.084*curious)*Math.sin(.56*breath + phase*4),
          weight*(.029+.031*energy)*Math.sin(breath)];
}

export class VillageContacts {
  reset(saved) {
    this.bonds = new Familiarity(saved);
    this.clearMotion();
  }
  clearMotion() {
    this.emotions = new Emotions();
    this.active = [];
    this.carriers = new Map();
    this.inbound = new Set();
    this.escape = new Map();
    this.down = new Set();
    this.exchange = null;
    this.acknowledged = false;
    this.rests = null;
    this.nextExchange = null;
    this.at = null;
  }
  constructor() { this.reset(); }

  update(state, lookup, events, groups, gesture = null) {
    const now = state.elapsed;
    if (this.at !== null && (now < this.at || now - this.at > .25)) this.clearMotion();
    this.bonds.observe(state);
    this.emotions.update(state,events,this.bonds);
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
    const escape = new Map(), down = new Set();
    const quiet = !state.raid && !state.result && !gesture && !state.pauses?.length;
    this.rests = null;
    if (this.nextExchange === null) this.nextExchange = now + 2;
    if (!quiet || (this.exchange && now - this.exchange.at >= 2.1)) this.exchange = null;
    const choose = quiet && now >= this.nextExchange;
    const resting = [];
    let tracks = 0;
    const trail = (actor, stride) => {
      const prior = this.escape.get(actor.id);
      const distance = prior ? Math.hypot(actor.x-prior.x, actor.z-prior.z) : 0;
      if (prior && distance < stride) escape.set(actor.id, prior);
      else {
        if (prior && distance < stride*2 && tracks < 4) {
          emit('rush', actor, .34);
          ++tracks;
        }
        escape.set(actor.id, {x:actor.x,z:actor.z});
      }
    };
    for (const w of state.workers) {
      if (quiet && (w.status === 'idle' || w.status === 'waiting') && !w.taskId && !w.crateId &&
          !w.incapacitated && !w.recovery && !w.recoveryExitRemaining && !w.fallRemaining &&
          !w.gateWaiting && (!w.idleState || w.idleState.mode === 'rest')) {
        const pose = restPose(w, now);
        if (pose) (this.rests ??= Object.create(null))[w.id] = pose;
        if (this.exchange) {
          if (w.id === this.exchange.from || w.id === this.exchange.to) resting.push(w);
        } else if (choose && resting.length < 12 && (w.idleState?.remaining ?? 0) >= 2.1) {
          // Let both poses settle before their next authored watch/walk transition.
          resting.push(w);
        }
      }
      if (w.fallRemaining > 0 || w.recovery) down.add(w.id);
      else if (!w.incapacitated && w.status !== 'home' && w.status !== 'gone') {
        if (this.down.has(w.id)) emit('rise', w, .45);
        if (w.status === 'fleeing' && !w.gateWaiting) trail(w, 1.65);
      }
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
    for (const a of state.raid?.animals ?? []) {
      if (!a.magicDown && a.status !== 'gone' && a.status !== 'attacking') trail(a, 2.1);
    }
    this.escape = escape;
    this.down = down;
    if (this.exchange && resting.length !== 2) this.exchange = null;
    if (choose) {
      this.nextExchange = now + .75;
      // One pair, at most 66 comparisons. A sociable neighbour usually initiates,
      // but a small time-varying bias lets two similar people take turns.
      const faces = (a,b) => (b.x-a.x)*Math.sin(a.heading ?? 0)+(b.z-a.z)*Math.cos(a.heading ?? 0);
      const candidates = resting.map(w => {
        const traits = temperament(w), social = (traits & 255)/255;
        return {social, initiative:social + .19*Math.sin(.39*now + (traits >>> 8)*.03)};
      });
      let best = -Infinity;
      for (let i = 0; i < resting.length; ++i) {
        const a = resting[i];
        for (let j = i+1; j < resting.length; ++j) {
          const b = resting[j], d = Math.hypot(a.x-b.x,a.z-b.z);
          if (d < .85 || d > 3.6 || Math.min(faces(a,b),faces(b,a)) < .35*d) continue;
          const left = candidates[i], right = candidates[j];
          const affinity = this.bonds.get(a.personId,b.personId);
          const score = left.initiative + right.initiative - .34*d + .78*affinity;
          if (score <= best) continue;
          best = score;
          const reverse = right.initiative > left.initiative;
          this.exchange = {from:reverse ? b.id : a.id, to:reverse ? a.id : b.id, at:now, affinity};
          this.acknowledged = false;
          this.nextExchange = now + 8 + d + 3*(2-left.social-right.social);
        }
      }
    }
    for (const e of events) {
      const p = e.presentation;
      if (e.type === 'AnimalLogicalHit' && p?.shield && p.animal) {
        const dx = p.animal.x-p.shield.x, dz = p.animal.z-p.shield.z;
        const scale = p.shield.radius / Math.max(.01, Math.hypot(dx,dz));
        emit('block', {x:p.shield.x+dx*scale,z:p.shield.z+dz*scale}, .5);
      }
      if (e.type === 'WorkerHit' || e.type === 'WorkerIncapacitated') emit('impact', p, .42);
      if (e.type === 'StructureHit' && e.structureHit?.previousHp > e.structureHit.hp)
        emit('impact', p, .5);
      if (e.type === 'StructureRuined') emit('collapse', p, .95);
      if (e.type === 'CropHit') emit('leaf', lookup.resolveTarget('harvest', e.targetId));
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
    if (this.active.some(c => ['arrival','repair','bless'].includes(c.kind))) this.exchange = null;
    // Only a completed response builds trust. Keep the current gesture's score fixed.
    if (this.exchange && !this.acknowledged && now-this.exchange.at >= 1) {
      this.bonds.add(resting[0].personId,resting[1].personId,.14);
      this.acknowledged = true;
    }
  }

  rows(now) {
    return this.active.map(c => [c.kind, c.x, c.z, now-c.start, c.duration]);
  }
}
