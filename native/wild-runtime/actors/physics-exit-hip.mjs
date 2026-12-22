import {
  readRotation,
  multiplyRotation,
  blendRotation,
  setRotation,
  inversePoint,
} from './physics-body-math.mjs';

// Capture the final recovery hip in world space; outputs are caller-owned.
export function createExitHip(initialWorld) {
  function valid(m) {
    if (!(m instanceof Float64Array) || m.length !== 16) throw new TypeError('Invalid hip transform');
    for (let i = 0; i < 16; i++) if (!Number.isFinite(m[i])) throw new RangeError('Nonfinite hip transform');
  }
  valid(initialWorld);
  const start = new Float64Array([initialWorld[12], initialWorld[13], initialWorld[14]]);
  const initialQ = new Float64Array(4),
    nativeQ = new Float64Array(4),
    parentQ = new Float64Array(4);
  const mixedQ = new Float64Array(4),
    localQ = new Float64Array(4),
    position = new Float64Array(3);
  readRotation(initialWorld, initialQ);
  return function applyHip(outLocal, nativeHipWorld, blendedParentWorld, weight) {
    valid(outLocal);
    valid(nativeHipWorld);
    valid(blendedParentWorld);
    if (!Number.isFinite(weight) || weight < 0 || weight > 1)
      throw new RangeError('Invalid hip blend weight');
    // Resolve every world-space input before writing, including aliased matrices.
    const x = start[0] + (nativeHipWorld[12] - start[0]) * weight;
    const y = start[1] + (nativeHipWorld[13] - start[1]) * weight;
    const z = start[2] + (nativeHipWorld[14] - start[2]) * weight;
    readRotation(nativeHipWorld, nativeQ);
    readRotation(blendedParentWorld, parentQ);
    blendRotation(initialQ, nativeQ, weight, mixedQ);
    parentQ[0] = -parentQ[0];
    parentQ[1] = -parentQ[1];
    parentQ[2] = -parentQ[2];
    multiplyRotation(parentQ, mixedQ, localQ);
    inversePoint(blendedParentWorld, x, y, z, position);
    setRotation(outLocal, localQ);
    outLocal[12] = position[0];
    outLocal[13] = position[1];
    outLocal[14] = position[2];
    return outLocal;
  };
}
