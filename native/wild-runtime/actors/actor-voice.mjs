import {sampleTrack, interpolate} from './actor-track.mjs';
import {multiply, compose} from './actor-rig.mjs';
const finiteArray = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
export function createVoicePose(doc, bones) {
  if (
    doc?.version !== 1 ||
    !Array.isArray(doc.nodes) ||
    !doc.nodes.length ||
    doc.nodes.length > 1024 ||
    !Array.isArray(doc.bones) ||
    !doc.bones.length ||
    doc.bones.length !== bones.length
  )
    throw Error('Invalid guardian tracks');
  const nodes = doc.nodes.map((n, i) => {
    if (
      !Number.isInteger(n.parent) ||
      n.parent < -1 ||
      n.parent >= i ||
      !finiteArray(n.position, 3) ||
      !finiteArray(n.quaternion, 4) ||
      !finiteArray(n.scale, 3)
    )
      throw Error('Invalid guardian node');
    return {
      parent: n.parent,
      base: [...n.position, ...n.quaternion, ...n.scale],
      local: new Float64Array(16),
      world: new Float64Array(16),
      acc: Array.from({length: 3}, () => ({v: [0, 0, 0, 0], w: 0})),
    };
  });
  const ordered = doc.bones.map((b, i) => {
    if (
      !Number.isInteger(b.node) ||
      !nodes[b.node] ||
      doc.nodes[b.node].name !== bones[i] ||
      !finiteArray(b.inverse, 16)
    )
      throw Error('Guardian bone order mismatch');
    return {node: b.node, inverse: Float64Array.from(b.inverse)};
  });
  for (const ts of doc.timeSets)
    if (!ts.length || ts.some((x, i) => !Number.isFinite(x) || x < 0 || (i && x <= ts[i - 1])))
      throw Error('Invalid track times');
  for (const name of ['Idle', 'Float', 'Mantle_Breeze', 'Explain', 'Warning', 'Enthusiasm'])
    if (!doc.clips[name]) throw Error('Missing guardian clip');
  for (const clip of Object.values(doc.clips)) {
    if (!Number.isFinite(clip.duration) || clip.duration <= 0) throw Error('Invalid duration');
    for (const t of clip.tracks) {
      const dim = t.property === 'quaternion' ? 4 : 3;
      if (
        !nodes[t.node] ||
        !doc.timeSets[t.times] ||
        !['position', 'quaternion', 'scale'].includes(t.property) ||
        !['step', 'linear'].includes(t.interpolation) ||
        !finiteArray(t.values, doc.timeSets[t.times].length * dim)
      )
        throw Error('Invalid track');
    }
  }
  const transform = new Float64Array(10),
    value = new Float32Array(4);
  function apply(name, clock, w, loop) {
    if (w <= 0) return;
    const c = doc.clips[name],
      time = loop ? clock % c.duration : Math.min(clock, c.duration);
    for (const t of c.tracks) {
      const prop = t.property === 'position' ? 0 : t.property === 'quaternion' ? 1 : 2;
      const dim = prop === 1 ? 4 : 3;
      sampleTrack(doc.timeSets[t.times], t.values, time, dim, t.interpolation === 'step', value, 0);
      const acc = nodes[t.node].acc[prop];
      if (!acc.w) {
        for (let j = 0; j < dim; j++) acc.v[j] = value[j];
      } else interpolate(acc.v, 0, value, 0, w / (acc.w + w), dim, acc.v, 0);
      acc.w += w;
    }
  }
  return {
    sample(gesture, out) {
      if (!(out instanceof Float32Array) || out.length < ordered.length * 16 || !gesture)
        throw TypeError('Invalid guardian sample');
      const {idleTime, floatTime, mantleTime, gestureTime, gestureWeight, clip} = gesture;
      if (
        ![idleTime, floatTime, mantleTime, gestureTime, gestureWeight].every(Number.isFinite) ||
        Math.min(idleTime, floatTime, mantleTime, gestureTime, gestureWeight) < 0 ||
        gestureWeight > 1 ||
        (gestureWeight > 0 && !['Explain', 'Warning', 'Enthusiasm'].includes(clip))
      )
        throw Error('Invalid guardian gesture');
      for (const n of nodes)
        for (const a of n.acc) {
          a.w = 0;
          a.v.fill(0);
        }
      apply('Idle', idleTime, 1 - gestureWeight, true);
      apply('Float', floatTime, 1, true);
      apply('Mantle_Breeze', mantleTime, 1, true);
      if (gestureWeight > 0) apply(clip, gestureTime, gestureWeight, false);
      for (const n of nodes) {
        transform.set(n.base);
        for (let p = 0; p < 3; p++) {
          const a = n.acc[p];
          if (!a.w) continue;
          const offset = p === 0 ? 0 : p === 1 ? 3 : 7,
            dim = p === 1 ? 4 : 3;
          if (a.w < 1) interpolate(n.base, offset, a.v, 0, a.w, dim, transform, offset);
          else for (let j = 0; j < dim; j++) transform[offset + j] = a.v[j];
        }
        compose(n.local, transform);
        if (n.parent < 0) n.world.set(n.local);
        else multiply(n.world, nodes[n.parent].world, n.local);
      }
      for (let i = 0; i < ordered.length; i++) {
        const bone = ordered[i];
        multiply(out, nodes[bone.node].world, bone.inverse, i * 16);
      }
      return out;
    },
  };
}
