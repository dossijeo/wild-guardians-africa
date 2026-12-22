import {buildRagdollLinks} from './physics-ragdoll-links.mjs';
import {multiply} from './actor-rig.mjs';
import {
  readRotation,
  multiplyRotation,
  blendRotation,
  setRotation,
  rotatePoint,
  inversePoint,
} from './physics-body-math.mjs';

export function createBodyBinding(asset, links, restWorld) {
  const skeleton = asset?.skeleton;
  if (!skeleton || !Array.isArray(skeleton.nodes) || !Array.isArray(skeleton.order))
    throw new TypeError('Invalid physics skeleton');
  const nodes = skeleton.nodes,
    count = nodes.length;
  const {bones, entries} = buildRagdollLinks(asset, links, restWorld);
  const physical = new Set(entries.map((e) => e.bone.id));
  const passive = [
    ...new Set([...bones.values()].filter((b) => b.point === null && !physical.has(b.id)).map((b) => b.id)),
  ];
  const saved = passive.map(() => new Float64Array(16));
  const local = nodes.map(() => new Float64Array(16));
  const world = nodes.map(() => new Float64Array(16));
  const lengths = new Float64Array(entries.length),
    offsets = new Float64Array(entries.length * 4);
  const qa = new Float64Array(4),
    qb = new Float64Array(4),
    qc = new Float64Array(4),
    qd = new Float64Array(4);
  const p = new Float64Array(3),
    target = new Float64Array(3);
  const result = {local, world};
  let bound = false;

  function matrix(m) {
    if (!(m instanceof Float64Array) || m.length !== 16) throw new TypeError('Invalid transform');
    for (let i = 0; i < 16; i++) if (!Number.isFinite(m[i])) throw new RangeError('Nonfinite transform');
  }
  function matrices(value) {
    if (!Array.isArray(value) || value.length !== count) throw new TypeError('Invalid local matrices');
    for (let i = 0; i < count; i++) matrix(value[i]);
  }
  // Resolve each node exactly once after its parent, including unbound intermediates.
  const linkIndex = new Int32Array(count).fill(-1);
  entries.forEach((entry, i) => {
    linkIndex[entry.bone.id] = i;
  });
  return {
    bind(input, captured) {
      matrices(input);
      if (
        !(captured?.lengths instanceof Float64Array) ||
        captured.lengths.length !== lengths.length ||
        !(captured.offsets instanceof Float64Array) ||
        captured.offsets.length !== offsets.length
      )
        throw new TypeError('Invalid captured frame');
      for (let i = 0; i < lengths.length; i++)
        if (!Number.isFinite(captured.lengths[i]) || captured.lengths[i] <= 0)
          throw new RangeError('Invalid bone length');
      for (let i = 0; i < offsets.length; i++)
        if (!Number.isFinite(captured.offsets[i])) throw new RangeError('Invalid bone offset');
      for (let j = 0; j < offsets.length; j += 4) {
        const o = captured.offsets;
        if (Math.hypot(o[j], o[j + 1], o[j + 2], o[j + 3]) < 1e-6) throw RangeError('Invalid bone rotation');
      }
      for (let i = 0; i < passive.length; i++) saved[i].set(input[passive[i]]);
      lengths.set(captured.lengths);
      offsets.set(captured.offsets);
      bound = true;
    },
    apply(input, modelRoot, snapshot, weight = 1) {
      if (!bound) throw new Error('Body binding is not captured');
      matrices(input);
      matrix(modelRoot);
      if (
        !(snapshot instanceof Float64Array || snapshot instanceof Float32Array) ||
        snapshot.length !== entries.length * 7 ||
        !Number.isFinite(weight) ||
        weight < 0 ||
        weight > 1
      )
        throw new TypeError('Invalid body snapshot or weight');
      for (let i = 0; i < snapshot.length; i++)
        if (!Number.isFinite(snapshot[i])) throw new RangeError('Nonfinite body snapshot');
      for (let i = 0; i < entries.length; i++) {
        const j = i * 7;
        if (Math.hypot(snapshot[j + 3], snapshot[j + 4], snapshot[j + 5], snapshot[j + 6]) < 1e-12)
          throw new RangeError('Invalid body rotation');
      }
      for (let i = 0; i < count; i++) local[i].set(input[i]);
      for (let i = 0; weight > 0 && i < passive.length; i++) {
        const m = local[passive[i]],
          original = saved[i];
        for (let k = 12; k < 15; k++) m[k] += (original[k] - m[k]) * weight;
        readRotation(m, qa);
        readRotation(original, qb);
        blendRotation(qa, qb, weight, qc);
        setRotation(m, qc);
      }
      for (const id of skeleton.order) {
        const i = linkIndex[id],
          parent = nodes[id].parent,
          parentWorld = parent < 0 ? modelRoot : world[parent];
        if (i >= 0 && weight > 0) {
          const j = i * 7,
            k = i * 4;
          const norm = Math.hypot(snapshot[j + 3], snapshot[j + 4], snapshot[j + 5], snapshot[j + 6]);
          for (let n = 0; n < 4; n++) qa[n] = snapshot[j + 3 + n] / norm;
          if (i === 0) {
            rotatePoint(qa, 0, -lengths[i] / 2, 0, p);
            inversePoint(
              parentWorld,
              snapshot[j] + p[0],
              snapshot[j + 1] + p[1],
              snapshot[j + 2] + p[2],
              target,
            );
            for (let n = 0; n < 3; n++) local[id][12 + n] += (target[n] - local[id][12 + n]) * weight;
          }
          for (let n = 0; n < 4; n++) qb[n] = offsets[k + n];
          multiplyRotation(qa, qb, qc);
          readRotation(parentWorld, qb);
          qb[0] = -qb[0];
          qb[1] = -qb[1];
          qb[2] = -qb[2];
          multiplyRotation(qb, qc, qd);
          readRotation(local[id], qa);
          blendRotation(qa, qd, weight, qb);
          setRotation(local[id], qb);
        }
        multiply(world[id], parentWorld, local[id]);
      }
      return result;
    },
  };
}
