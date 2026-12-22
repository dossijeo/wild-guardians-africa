import {buildRagdollLinks} from './physics-ragdoll-links.mjs';
import {writeRagdollFrame} from './physics-ragdoll-frame.mjs';

// Results belong to this capture instance and are overwritten by the next call.
export function createRagdollCapture(asset, links, restWorld) {
  const nodes = asset?.skeleton?.nodes;
  if (!Array.isArray(nodes)) throw new TypeError('Invalid physics skeleton');
  const {bones, entries, parents} = buildRagdollLinks(asset, links, restWorld);
  if (
    !(bones instanceof Map) ||
    !Array.isArray(entries) ||
    entries.length !== 14 ||
    !Array.isArray(parents) ||
    parents.length !== entries.length
  )
    throw new TypeError('Invalid ragdoll links');

  const pose = Object.create(null),
    descriptors = [],
    positions = new Map();
  function positionFor(desc) {
    if (
      !desc ||
      !Number.isSafeInteger(desc.id) ||
      desc.id < 0 ||
      desc.id >= nodes.length ||
      (desc.point !== null &&
        (!(desc.point instanceof Float64Array) ||
          desc.point.length !== 3 ||
          !Number.isFinite(desc.point[0]) ||
          !Number.isFinite(desc.point[1]) ||
          !Number.isFinite(desc.point[2])))
    )
      throw new TypeError('Invalid ragdoll bone descriptor');
    let position = positions.get(desc);
    if (!position) {
      position = {x: 0, y: 0, z: 0};
      positions.set(desc, position);
      descriptors.push({id: desc.id, point: desc.point, position});
    }
    return position;
  }
  for (const [name, descriptor] of bones) {
    if (typeof name !== 'string' || name === 'parents') throw new TypeError('Invalid ragdoll bone name');
    pose[name] = positionFor(descriptor);
  }
  const work = entries.map((entry, i) => {
    if (!entry || !Number.isInteger(parents[i]) || parents[i] < -1 || parents[i] >= entries.length)
      throw new TypeError('Invalid ragdoll entry');
    return {id: entry.bone?.id, a: positionFor(entry.bone), b: positionFor(entry.tip)};
  });
  pose.parents = parents.slice();
  const lengths = new Float64Array(entries.length),
    offsets = new Float64Array(entries.length * 4);
  const result = {pose, lengths, offsets};
  return {
    capture(world) {
      if (!Array.isArray(world) || world.length !== nodes.length)
        throw new TypeError('Invalid world matrix array');
      // Validate before writing any output, including matrices not used as endpoints.
      for (let i = 0; i < world.length; i++) {
        const m = world[i];
        if (!(m instanceof Float64Array) || m.length !== 16) throw new TypeError('Invalid world matrix');
        for (let j = 0; j < 16; j++)
          if (!Number.isFinite(m[j])) throw new RangeError('Nonfinite world matrix');
      }
      for (let i = 0; i < descriptors.length; i++) {
        const d = descriptors[i],
          m = world[d.id],
          p = d.point,
          out = d.position;
        if (p === null) {
          out.x = m[12];
          out.y = m[13];
          out.z = m[14];
        } else {
          const x = p[0],
            y = p[1],
            z = p[2];
          out.x = m[0] * x + m[4] * y + m[8] * z + m[12];
          out.y = m[1] * x + m[5] * y + m[9] * z + m[13];
          out.z = m[2] * x + m[6] * y + m[10] * z + m[14];
        }
      }
      for (let i = 0; i < work.length; i++) {
        const e = work[i];
        writeRagdollFrame(world[e.id], e.a, e.b, lengths, offsets, i);
      }
      return result;
    },
  };
}
