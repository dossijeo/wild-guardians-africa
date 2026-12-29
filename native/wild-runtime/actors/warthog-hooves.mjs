import {hoofTriangles} from './physics-walk-hooves.mjs';

// The baked Walking track already plants these soles. Express its foot
// matrices in the new bind pose so the adjustment is only applied once.
function rebindWalk(clip, joint, change) {
  const {matrices, descriptor: d} = clip;
  const stride = 64 * (d.bones.length + d.attachments.length);
  const inverse = change.clone().invert();
  const pose = change.clone();
  for (let frame = 0; frame < d.layers * d.frames; frame++) {
    const base = frame * stride + joint * 64;
    for (let k = 0; k < 16; k++) pose.elements[k] = matrices.readFloatLE(base + 4 * k);
    pose.multiply(inverse);
    for (let k = 0; k < 16; k++) matrices.writeFloatLE(pose.elements[k], base + 4 * k);
  }
}

// The preview's forward-tilted soles are asymmetric. Calibrate them once
// for the uncorrected native clips, including interrupted and blended poses.
export function levelWarthogHooves(hash, skeleton, vertices, clips, three) {
  if (hash !== 'f8430edde5aaa55debff3cf9fe8ecb023286a5b75a4a219196bf2f8ba9f8a657') return;
  const {Matrix4, Quaternion, Vector3} = three;
  const walk = clips.find(clip => clip.descriptor.name === 'Walking');
  const read = i => new Vector3(...[0, 4, 8].map(k => vertices.readFloatLE(i + k)));
  const write = (i, v) => v.toArray().forEach((value, k) => vertices.writeFloatLE(value, i + 4 * k));
  for (const [name, ids] of hoofTriangles) {
    const joint = skeleton.bones.findIndex(b => b.name === name);
    if (joint < 0 || !walk) throw Error('Missing warthog foot track');
    const [a, b, c] = ids.map(i => read(i * 60));
    const normal = b.sub(a).cross(c.sub(a)).normalize();
    if (!(normal.y < -.6 && normal.z > .5)) throw Error('Unexpected sole orientation');
    const rotation = new Quaternion().setFromUnitVectors(normal, new Vector3(0, -1, 0));
    const pivot = new Vector3().setFromMatrixPosition(skeleton.boneInverses[joint].clone().invert());
    const offset = pivot.clone().sub(pivot.clone().applyQuaternion(rotation));
    const points = [];
    let low = Infinity, bottom = Infinity;
    for (let i = 0; i < vertices.length; i += 60) {
      let w = 0;
      for (let k = 0; k < 4; k++)
        if (vertices.readUInt16LE(i + 32 + 2 * k) === joint) w += vertices.readFloatLE(i + 40 + 4 * k);
      if (!w) continue;
      // The mesh also has stray foot influences on the tail. End this
      // bind-pose edit below the wraps, before reaching those vertices.
      const p = read(i);
      if (p.y >= .35 || Math.abs(p.z - pivot.z) > .40 || p.x * pivot.x <= 0) continue;
      const t = Math.min(1, (.35 - p.y) / .11);
      w *= t * t * (3 - 2 * t);
      const target = p.clone().applyQuaternion(rotation);
      if (w > .99) {
        low = Math.min(low, p.y);
        bottom = Math.min(bottom, target.y);
      }
      points.push({i, w, p, target});
    }
    if (!Number.isFinite(low)) throw Error('Missing warthog sole');
    // Match the contact sampler's original low point and fade into the
    // shin with the existing skin weights, including split seam vertices.
    offset.y = low - bottom;
    for (const {i, w, p, target} of points) {
      const n = read(i + 12);
      write(i, p.lerp(target.add(offset), w));
      write(i + 12, n.lerp(n.clone().applyQuaternion(rotation), w).normalize());
    }
    rebindWalk(walk, joint, new Matrix4().makeRotationFromQuaternion(rotation).setPosition(offset));
  }
}
