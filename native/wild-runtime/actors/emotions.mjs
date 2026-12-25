// Temporary expression envelopes. Time comes from confirmed campaign observations.
const clamp = x => Math.min(1, Math.max(0, x));
function ease(x) {
  const t = clamp(x);
  return t*t*(3-2*t);
}
function pulse(t, duration) {
  return ease(t/.36)*ease((duration-t)/(duration*.7));
}

export class Emotions {
  constructor() {
    this.memory = new Map();
    this.last = null;
    this.rows = null;
  }

  update(state, events, bonds) {
    const now = state.elapsed;
    const delta = this.last === null ? 0 : now-this.last;
    if (delta < 0 || state.result) this.memory.clear();
    this.last = now;
    this.rows = null;
    if (state.result) return;
    const dt = delta > 0 && delta <= .25 ? delta : 0;
    const happy = new Set(), injured = new Set();
    let safe = false;
    for (const e of events) {
      if (e.type === 'CropPicked' || e.type === 'CrateDelivered') happy.add(e.workerId);
      if (e.type === 'WorkerHit' || e.type === 'WorkerIncapacitated') injured.add(e.targetId);
      if (e.type === 'RaidEnded') safe = true;
    }
    // Resolve casualties once per observation, never once per witness.
    const casualties = injured.size ? state.workers.filter(w => injured.has(w.id)).slice(0,8) : [];
    const next = new Map();
    for (const w of state.workers) {
      if (w.status === 'home' || w.status === 'gone') continue;
      const id = w.personId ?? w.id;
      const m = this.memory.get(id) ?? {fatigue:0, joy:-Infinity, worry:-Infinity, relief:-Infinity};
      next.set(id,m);
      const busy = !w.gateWaiting && (w.status === 'acting' || w.status === 'carrying');
      const resting = w.status === 'idle' || w.status === 'waiting';
      if (!state.pauses?.length) m.fatigue = clamp(m.fatigue + dt*(busy ? 1/34 : resting ? -1/14 : -1/70));
      if (state.raid) {
        m.joy = m.relief = -Infinity;
        m.exposed = true;
      } else if (safe && m.exposed) {
        m.relief = now;
        m.exposed = false;
      }
      if (w.incapacitated || w.fallRemaining || w.recovery || w.recoveryExitRemaining) continue;
      if (happy.has(w.id) && !state.raid && now-m.joy > 1.2) m.joy = now;
      for (const victim of casualties) {
        if (victim.id === w.id) continue;
        const bond = bonds.get(id,victim.personId ?? victim.id);
        const distance = Math.hypot(w.x-victim.x,w.z-victim.z);
        if (distance > 5 + 7*bond) continue;
        const strength = (.46+.54*bond)*(1-.35*distance/(5+7*bond));
        if (now-m.worry > 1 || strength > m.strength) {
          m.worry = now;
          m.strength = strength;
        }
      }
      const concern = pulse(now-m.worry,7)*(m.strength ?? 0);
      const joy = pulse(now-m.joy,4.5);
      const relief = pulse(now-m.relief,8);
      // One compact optional entry per affected actor. A recent injury tempers celebration.
      const values = [joy, m.fatigue, concern, relief].map(x => Math.round(x*255));
      if (values.some(Boolean)) (this.rows ??= Object.create(null))[w.id] = values;
    }
    this.memory = next;
  }
}
