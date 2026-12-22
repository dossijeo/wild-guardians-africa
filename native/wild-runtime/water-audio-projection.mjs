// Presentation-only projection of confirmed task snapshots; no animation-clip inference.
import {farmActivity} from 'game/src/audio/farm-contact-audio.js';
import {wateringActivity} from 'game/src/audio/work-audio.js';

function event(kind, entry) {
  const {workerId, taskId, targetId, x, z} = entry;
  return {kind, workerId, taskId, targetId, ...(Number.isFinite(x) && Number.isFinite(z) ? {x, z} : {})};
}

export class WaterAudioProjection {
  constructor() {
    this.entries = new Map();
    this.elapsed = null;
  }

  reset() {
    const out = [];
    for (const entry of this.entries.values())
      if (entry.can) out.push(event('can-stop', entry));
    this.entries.clear();
    this.elapsed = null;
    return out;
  }

  update(state, {resolveTask, resolveTarget} = {}) {
    if (!Number.isFinite(state?.elapsed) || !Array.isArray(state.workers) ||
        !Array.isArray(state.tasks) || !Array.isArray(state.plants))
      throw new TypeError('Invalid confirmed watering state');
    if (state.result || state.pauses?.length) return this.reset();

    const dt = this.elapsed === null ? 0 : state.elapsed - this.elapsed;
    const out = dt < 0 || dt > .25 ? this.reset() : [];
    const continuous = this.elapsed !== null && dt > 0;
    this.elapsed = state.elapsed;

    // Avoid indexing the field when no one is performing a water task.
    let plants;
    const next = new Map();
    for (const worker of state.workers) {
      if (!worker.taskId || worker.status !== 'acting') continue;
      const task = resolveTask ? resolveTask(worker.taskId) : state.tasks.find(t => t.id === worker.taskId);
      if (task?.kind !== 'water' && task?.kind !== 'initial') continue;
      if (!resolveTarget) plants ??= new Map(state.plants.map(p => [p.id, p]));
      const target = resolveTarget ? resolveTarget(task.kind, task.targetId) : plants.get(task.targetId);
      const plan = target && farmActivity(worker, task, target);
      if (plan?.phase !== 'water') continue;
      const prior = this.entries.get(worker.id);
      const same = prior && prior.taskId === task.id && prior.targetId === task.targetId &&
        plan.progress >= prior.progress;
      const entry = {workerId: worker.id, taskId: task.id, targetId: task.targetId,
        progress: plan.progress, can: wateringActivity(worker, task), x: worker.x, z: worker.z};
      if (prior?.can && (!same || !entry.can)) out.push(event('can-stop', prior));
      if (entry.can && (!same || !prior.can)) out.push(event('can-start', entry));
      if (entry.can && same && continuous) {
        for (const marker of plan.markers)
          if (marker.id === 'farm_water_soil' && prior.progress < marker.at && plan.progress >= marker.at)
            out.push(event('soil', entry));
      }
      next.set(worker.id, entry);
    }
    for (const [id, prior] of this.entries)
      if (prior.can && !next.has(id)) out.push(event('can-stop', prior));
    this.entries = next;
    return out;
  }
}
