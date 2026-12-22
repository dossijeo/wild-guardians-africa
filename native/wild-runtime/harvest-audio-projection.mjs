// Presentation-only harvest and crate contacts from confirmed task data.
import {farmActivity} from 'game/src/audio/farm-contact-audio.js';
function event(kind, e, extra = {}) {
  return {
    kind,
    workerId: e.workerId,
    taskId: e.taskId,
    targetId: e.targetId,
    phase: e.phase,
    ...(Number.isFinite(e.x) && Number.isFinite(e.z) ? {x: e.x, z: e.z} : {}),
    ...extra
  };
}
function carryTail(w, e, crates) {
  return e.phase === 'crate' && w.status === 'carrying' && !w.incapacitated && !w.fallRemaining &&
      !w.gateWaiting && w.crateId === e.targetId &&
      crates.some(c => c.id === e.targetId && !c.delivered && c.carrierId === w.id);
}
export class HarvestAudioProjection {
  constructor() {
    this.entries = new Map();
    this.elapsed = null;
  }
  reset() {
    const out = Array.from(this.entries.values(), e => event('contact-stop', e));
    this.entries.clear();
    this.elapsed = null;
    return out;
  }
  // Optional resolver lets multiple projectors share a confirmed target index. Default avoids building plant
  // tables.
  update(state, {resolveTarget, resolveTask} = {}) {
    if (!Number.isFinite(state?.elapsed) || !Array.isArray(state.workers) || !Array.isArray(state.tasks) ||
        !Array.isArray(state.plants) || !Array.isArray(state.crates))
      throw TypeError('Invalid confirmed farm state');
    if (resolveTarget !== undefined && typeof resolveTarget !== 'function')
      throw TypeError('Invalid target resolver');
    if (state.result || state.pauses?.length) return this.reset();
    const dt = this.elapsed === null ? 0 : state.elapsed - this.elapsed,
          out = dt < 0 || dt > .25 ? this.reset() : [], continuous = this.elapsed !== null && dt > 0;
    this.elapsed = state.elapsed;
    let tasks;
    const next = new Map();
    for (const w of state.workers) {
      const old = this.entries.get(w.id),
            task = w.status === 'acting' && w.taskId ?
          (resolveTask ? resolveTask(w.taskId) :
                         (tasks ??= new Map(state.tasks.map(t => [t.id, t]))).get(w.taskId)) :
          undefined;
      const candidate = task && ['harvest', 'crate'].includes(task.kind),
            target = candidate ?
          (resolveTarget ?
               resolveTarget(task.kind, task.targetId) :
               (task.kind === 'harvest' ? state.plants : state.crates).find(x => x.id === task.targetId)) :
          null,
            plan = target && farmActivity(w, task, target);
      if (!plan || !['harvest', 'crate'].includes(plan.phase)) {
        if (old && carryTail(w, old, state.crates) && (continuous || dt === 0)) {
          next.set(w.id, old);
          continue;
        }
        continue;
      }
      const same = old && old.taskId === task.id && old.targetId === task.targetId &&
          old.phase === plan.phase && plan.progress >= old.progress;
      const entry = {
        workerId: w.id,
        taskId: task.id,
        targetId: task.targetId,
        phase: plan.phase,
        x: w.x,
        z: w.z,
        progress: plan.progress
      };
      if (old && !same) out.push(event('contact-stop', old));
      if (!same) out.push(event('contact-start', entry));
      if (same && continuous)
        for (const m of plan.markers)
          if (old.progress < m.at && plan.progress >= m.at) out.push(event(m.id, entry, {gain: m.gain}));
      next.set(w.id, entry);
    }
    for (const [id, old] of this.entries)
      if (!next.has(id)) out.push(event('contact-stop', old));
    this.entries = next;
    return out;
  }
}
