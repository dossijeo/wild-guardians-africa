import {buildRagdollLinks} from './physics-ragdoll-links.mjs';
import {readRotation, multiplyRotation, rotatePoint} from './physics-body-math.mjs';

export function createBodySnapshot(asset, links, restWorld) {
  const {entries} = buildRagdollLinks(asset, links, restWorld);
  const rotation = new Float64Array(4),
    inverse = new Float64Array(4),
    body = new Float64Array(4),
    delta = new Float64Array(3);
  return function snapshot(world, captured, out) {
    if (
      !Array.isArray(world) ||
      !(out instanceof Float64Array) ||
      out.length < 98 ||
      !(captured?.lengths instanceof Float64Array) ||
      captured.lengths.length !== 14 ||
      !(captured.offsets instanceof Float64Array) ||
      captured.offsets.length !== 56
    )
      throw TypeError('Invalid body snapshot');
    for (let i = 0; i < 14; i++) {
      const matrix = world[entries[i].bone.id],
        length = captured.lengths[i],
        j = i * 4,
        k = i * 7;
      if (
        !(matrix instanceof Float64Array) ||
        matrix.length !== 16 ||
        !Number.isFinite(length) ||
        length <= 0
      )
        throw Error('Invalid body matrix or length');
      if (!Number.isFinite(matrix[12]) || !Number.isFinite(matrix[13]) || !Number.isFinite(matrix[14]))
        throw RangeError('Invalid body position');
      const x = captured.offsets[j],
        y = captured.offsets[j + 1],
        z = captured.offsets[j + 2],
        w = captured.offsets[j + 3],
        n = Math.hypot(x, y, z, w);
      if (!Number.isFinite(n) || n < 1e-6) throw Error('Invalid body offset');
      inverse[0] = -x / n;
      inverse[1] = -y / n;
      inverse[2] = -z / n;
      inverse[3] = w / n;
      readRotation(matrix, rotation);
      multiplyRotation(rotation, inverse, body);
      rotatePoint(body, 0, length / 2, 0, delta);
      out[k] = matrix[12] + delta[0];
      out[k + 1] = matrix[13] + delta[1];
      out[k + 2] = matrix[14] + delta[2];
      out[k + 3] = body[0];
      out[k + 4] = body[1];
      out[k + 5] = body[2];
      out[k + 6] = body[3];
    }
    return out;
  };
}
