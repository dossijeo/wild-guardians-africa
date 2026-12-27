import {hasPackedRepair} from './verify-worker-bank.mjs';
import {createPoseResolver} from './actor-poses.mjs';
import {samplePalette} from './actor-sampler.mjs';
import {createPhysicsProjection} from './actor-physics.mjs';

export function createActorView(config) {
  const resolve = createPoseResolver(config),
    physics = createPhysicsProjection();
  const models = new Map(),
    buffers = new Map(),
    tools = new Map();
  const buffer = (id, count) => {
    let b = buffers.get(id);
    if (!b || b.length !== count) {
      b = new Float32Array(count);
      buffers.set(id, b);
    }
    return b;
  };
  return {
    install(model, {repair, rig, hoe} = {}) {
      if (!model || typeof model.id !== 'string' || !(model.clips instanceof Map))
        throw TypeError('Invalid actor model');
      if (
        hoe &&
        (!repair?.hasHoe ||
          !Array.isArray(hoe) ||
          !hoe.length ||
          hoe.some((part) => !model.materials[part.material]))
      )
        throw Error('Invalid repair materials');
      if (rig) physics.register(model.id, rig);
      else physics.release(model.id);
      const packedRepair = !(repair && hoe) && hasPackedRepair(model);
      models.set(model.id, {model, repair, rig, hoe, packedRepair});
    },
    release(id) {
      models.delete(id);
      physics.release(id);
    },
    frame(state, reply = {}) {
      const tasks = new Map((state.tasks ?? []).map((t) => [t.id, t]));
      const {rows, pending} = physics.project(reply, state, buffer),
        physical = new Map(rows.map((r) => [r[0], r]));
      const blocked = new Set(pending.map((p) => p.actorId)),
        draws = [],
        visible = new Set();
      const add = (actor, type, pose, yaw) => {
        if (visible.has(actor.id)) throw Error('Duplicate actor identity');
        visible.add(actor.id);
        if (blocked.has(actor.id)) return;
        const entry = models.get(type);
        if (!entry) {
          pending.push({actorId: actor.id, species: type, reason: 'model'});
          return;
        }
        const {model, repair, rig, hoe} = entry,
          hit = physical.get(actor.id);
        let clip,
          palette,
          tool = null,
          x = actor.x,
          z = actor.z,
          y;
        if (hit) {
          clip = model.clips.get('Walking');
          if (
            !clip ||
            !rig ||
            clip.bones.length !== rig.names.length ||
            clip.bones.some((v, i) => v !== rig.names[i])
          )
            throw Error('Physical palette does not match model');
          palette = hit[4];
          x = hit[1];
          y = hit[2];
          z = hit[3];
          yaw = 0;
        } else if (pose.name === 'Dig' && !entry.packedRepair) {
          clip = model.clips.get('Walk_Skip');
          if (!repair || !clip || !hoe) {
            pending.push({actorId: actor.id, species: type, reason: 'repair'});
            return;
          }
          palette = buffer(actor.id, clip.bones.length * 16);
          tool = tools.get(actor.id);
          if (!tool) {
            tool = new Float32Array(16);
            tools.set(actor.id, tool);
          }
          repair.sample(pose.time, pose.loop, palette, tool);
        } else {
          clip = model.clips.get(pose.name);
          if (!clip) throw Error('Missing actor clip: ' + pose.name);
          palette = buffer(actor.id, (clip.bones.length + clip.attachments.length) * 16);
          samplePalette(model, pose, palette, true);
        }
        draws.push({id: actor.id, model, clip, palette, x, z, y, yaw, tool, parts: tool ? hoe : null});
      };
      for (const w of state.workers ?? []) {
        if (w.status === 'home' || w.status === 'gone') continue;
        add(
          w,
          w.profile,
          resolve.worker(w, tasks.get(w.taskId), state.elapsed),
          w.downHeading != null && (w.fallRemaining > 0 || w.recovery) ? w.downHeading : w.heading || 0,
        );
      }
      for (const a of state.raid?.animals ?? []) {
        if (a.status === 'gone') continue;
        add(
          a,
          a.species,
          physical.has(a.id) || blocked.has(a.id) ? null : resolve.animal(a, state.elapsed),
          a.heading || 0,
        );
      }
      for (const id of buffers.keys())
        if (!visible.has(id)) {
          buffers.delete(id);
          tools.delete(id);
        }
      return {draws, pending};
    },
  };
}
