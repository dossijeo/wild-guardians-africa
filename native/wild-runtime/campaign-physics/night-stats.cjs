'use strict';
// Bounded diagnostics: quantiles use the first 8192 samples per action.
const CAP = 8192, MAX_ACTIONS = 64;
function quantiles(samples) {
  if (!samples.length) return null;
  const ordered = samples.slice().sort((a, b) => a - b);
  const at = p => ordered[Math.ceil(p * ordered.length) - 1];
  return {p50: at(.5), p95: at(.95), p99: at(.99), max: ordered[ordered.length - 1]};
}
function validBytes(v) {
  return Number.isSafeInteger(v) && v >= 0;
}
class NightStats {
  constructor() {
    this.actions = new Map();
    this.total = {responses: 0, bytes: 0, binaryBytes: 0};
    this.pose = {
      observed: 0,
      physicalFrames: 0,
      exitFrames: 0,
      bothFrames: 0,
      physicalRows: 0,
      exitRows: 0,
      maxPhysicalRows: 0,
      maxExitRows: 0,
      phases: {}
    };
    this.memory = {samples: 0, initial: null, final: null, peak: null};
  }
  add(action, ms, bytes, binaryBytes, json) {
    if (typeof action !== 'string' || !action || action.length > 128 || !Number.isFinite(ms) || ms < 0 ||
        !validBytes(bytes) || !validBytes(binaryBytes) || binaryBytes > bytes || !json ||
        typeof json !== 'object' || Array.isArray(json))
      throw new TypeError('Invalid response sample');
    const owners = json.impactOwners;
    if (owners != null &&
        (typeof owners !== 'object' || Array.isArray(owners) || !Array.isArray(owners.rows) ||
         (owners.exits !== undefined && !Array.isArray(owners.exits))))
      throw new TypeError('Invalid impact owner metadata');
    const rows = owners?.rows ?? [], exits = owners?.exits ?? [];
    if (rows.length > 256 || exits.length > 256) throw new RangeError('Too many impact owners');
    const phaseCounts = {};
    for (const row of rows) {
      if (!row || typeof row.phase !== 'string' || row.phase.length > 64)
        throw new TypeError('Invalid impact phase');
      const phase =
          ['falling', 'rolling', 'recovering', 'rising', 'generic', 'complete'].includes(row.phase) ?
          row.phase :
          'other';
      phaseCounts[phase] = (phaseCounts[phase] || 0) + 1;
    }
    let entry = this.actions.get(action);
    if (!entry) {
      if (this.actions.size >= MAX_ACTIONS) throw new RangeError('Too many actions');
      entry = {count: 0, bytes: 0, binaryBytes: 0, ms: [], maxMs: 0};
      this.actions.set(action, entry);
    }
    entry.count++;
    entry.bytes += bytes;
    entry.binaryBytes += binaryBytes;
    entry.maxMs = Math.max(entry.maxMs, ms);
    if (entry.ms.length < CAP) entry.ms.push(ms);
    this.total.responses++;
    this.total.bytes += bytes;
    this.total.binaryBytes += binaryBytes;
    if (owners != null) {
      const p = this.pose;
      p.observed++;
      p.physicalFrames += Number(rows.length > 0);
      p.exitFrames += Number(exits.length > 0);
      p.bothFrames += Number(rows.length > 0 && exits.length > 0);
      p.physicalRows += rows.length;
      p.exitRows += exits.length;
      p.maxPhysicalRows = Math.max(p.maxPhysicalRows, rows.length);
      p.maxExitRows = Math.max(p.maxExitRows, exits.length);
      for (const [phase, count] of Object.entries(phaseCounts))
        p.phases[phase] = (p.phases[phase] || 0) + count;
    }
  }
  observe(sample) {
    if (sample == null) return;
    const keys = ['rss', 'heapUsed', 'external', 'arrayBuffers'];
    if (typeof sample !== 'object' || keys.some(k => !validBytes(sample[k])))
      throw new TypeError('Invalid child memory sample');
    const next = Object.fromEntries(keys.map(k => [k, sample[k]]));
    const m = this.memory;
    if (!m.samples) {
      m.initial = {...next};
      m.peak = {...next};
    } else
      for (const k of keys) m.peak[k] = Math.max(m.peak[k], next[k]);
    m.final = next;
    m.samples++;
  }
  summary() {
    const actions = {};
    for (const [name, entry] of this.actions) {
      const q = quantiles(entry.ms);
      actions[name] = {
        count: entry.count,
        bytes: entry.bytes,
        binaryBytes: entry.binaryBytes,
        latencyMs: q && {...q, max: entry.maxMs},
        percentileSamples: entry.ms.length,
        percentilesTruncated: entry.count > entry.ms.length
      };
    }
    const advance = actions.advance ?? null;
    delete actions.advance;
    return {
      total: {...this.total},
      advance,
      specialActions: actions,
      poses: {...this.pose, phases: {...this.pose.phases}},
      memory: {
        samples: this.memory.samples,
        initial: this.memory.initial && {...this.memory.initial},
        final: this.memory.final && {...this.memory.final},
        peak: this.memory.peak &&
            {
              ...this.memory.peak
            }
      }
    };
  }
}
module.exports = {NightStats};
