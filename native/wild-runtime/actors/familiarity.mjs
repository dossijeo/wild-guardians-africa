// Presentation memory shared by both members of a pair. Never use contract IDs:
// a new shift can assign a different contract to the same person.
const limit = 256, radius = 3.6;
const valid = id => typeof id === 'string' && id.length > 0 && id.length <= 80 && !id.includes('\0');
const key = (a,b) => a < b ? a+'\0'+b : b+'\0'+a;

export class Familiarity {
  constructor(rows) {
    this.pairs = new Map();
    if (!Array.isArray(rows)) return;
    for (const row of rows.slice(-limit)) {
      if (!Array.isArray(row)) continue;
      const [a,b,value] = row;
      if (Number.isFinite(value) && value > 0 && value <= 1) this.add(a,b,value);
    }
  }
  save() {
    return Array.from(this.pairs, ([pair,value]) => [...pair.split('\0'),value]);
  }
  get(a,b) {
    return this.pairs.get(key(a,b)) ?? 0;
  }
  add(a,b,amount) {
    if (!valid(a) || !valid(b) || a === b) return;
    const pair = key(a,b), value = this.pairs.get(pair) ?? 0;
    this.pairs.delete(pair);
    this.pairs.set(pair,Math.min(1,value+amount));
    if (this.pairs.size > limit) this.pairs.delete(this.pairs.keys().next().value);
  }
  // Sample once per campaign second. Check only neighbouring cells, cap dense
  // groups and credit at most one nearby colleague per person per observation.
  observe(state) {
    const now = state.elapsed, dt = now - this.last;
    if (state.raid || state.result || state.pauses?.length) { this.last = now; return; }
    if (dt >= 0 && dt < 1) return;
    this.last = now;
    if (!(dt >= 1 && dt <= 1.25)) return;
    const cells = new Map();
    for (const w of state.workers) {
      if (!valid(w.personId) || w.incapacitated || w.gateWaiting || w.fallRemaining || w.recovery ||
          !['acting','carrying','idle','waiting'].includes(w.status) ||
          !Number.isFinite(w.x) || !Number.isFinite(w.z)) continue;
      const x = Math.floor(w.x/radius), z = Math.floor(w.z/radius);
      const cell = x+','+z;
      if (!cells.has(cell)) cells.set(cell,[]);
      if (cells.get(cell).length < 8) cells.get(cell).push(w);
    }
    const credited = new Set();
    for (const group of cells.values()) for (const a of group) {
      if (credited.has(a.personId)) continue;
      const x = Math.floor(a.x/radius), z = Math.floor(a.z/radius);
      let best = radius*radius, other;
      for (let i=-1;i<=1;++i) for (let j=-1;j<=1;++j) {
        const neighbours = cells.get((x+i)+','+(z+j));
        if (!neighbours) continue;
        for (const b of neighbours) {
          if (a.personId === b.personId || credited.has(b.personId) || a.centerId !== b.centerId) continue;
          const d = (a.x-b.x)**2 + (a.z-b.z)**2;
          if (d >= .64 && d < best) { best = d; other = b; }
        }
      }
      if (!other) continue;
      credited.add(a.personId);
      credited.add(other.personId);
      const working = a.status === 'acting' || other.status === 'acting';
      this.add(a.personId,other.personId,dt/(working ? 45 : 100));
    }
  }
}
