// Presentation-only sowing contacts projected from confirmed worker/task/plant data.
import {farmActivity} from 'game/src/audio/farm-contact-audio.js';
function event(kind, e, extra = {}) {
  return {
    kind,
    workerId: e.workerId,
    taskId: e.taskId,
    targetId: e.targetId,
    ...(Number.isFinite(e.x) && Number.isFinite(e.z) ? {x: e.x, z: e.z} : {}),
    ...extra
  };
}
export class SowAudioProjection {
  constructor() {
    this.entries = new Map();
    this.elapsed = null;
  }
  reset() {
    const out = Array.from(this.entries.values(), e => event('plant-stop', e));
    this.entries.clear();
    this.elapsed = null;
    return out;
  }
  update(state, {resolveTask, resolveTarget} = {}) {
    if (!Number.isFinite(state?.elapsed) || !Array.isArray(state.workers) || !Array.isArray(state.tasks) ||
        !Array.isArray(state.plants))
      throw TypeError('Invalid confirmed farm state');
    if (state.result || state.pauses?.length) return this.reset();
    const dt = this.elapsed === null ? 0 : state.elapsed - this.elapsed,
          out = dt < 0 || dt > .25 ? this.reset() : [], continuous = this.elapsed !== null && dt > 0;
    this.elapsed = state.elapsed;
    let plants;
    const next = new Map();
    for (const w of state.workers) {
      if (!w.taskId || w.status !== 'acting') continue;
      const task = resolveTask ? resolveTask(w.taskId) : state.tasks.find(t => t.id === w.taskId);
      if (task?.kind !== 'initial') continue;
      if (!resolveTarget) plants ??= new Map(state.plants.map(p => [p.id, p]));
      const target = resolveTarget ? resolveTarget(task.kind, task.targetId) : plants.get(task.targetId), plan = target && farmActivity(w, task, target);
      if (plan?.phase !== 'plant') continue;
      const old = this.entries.get(w.id),
            same = old && old.taskId === task.id && old.targetId === task.targetId &&
          plan.progress >= old.progress;
      const entry =
          {workerId: w.id, taskId: task.id, targetId: task.targetId, x: w.x, z: w.z, progress: plan.progress};
      if (old && !same) out.push(event('plant-stop', old));
      if (!same) out.push(event('plant-start', entry));
      if (same && continuous)
        for (const m of plan.markers)
          if ((m.id === 'farm_sow' || m.id === 'farm_seeds_drop') && old.progress < m.at &&
              plan.progress >= m.at)
            out.push(event(m.id, entry, {gain: m.gain}));
      next.set(w.id, entry);
    }
    for (const [id, old] of this.entries)
      if (!next.has(id)) out.push(event('plant-stop', old));
    this.entries = next;
    return out;
  }
}
