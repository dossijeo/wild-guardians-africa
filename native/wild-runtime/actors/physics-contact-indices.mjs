// Deduplicate exact position, joint and weight tuples without per-vertex allocation.
export function buildContactIndices(mesh, excluded) {
  if (
    !mesh ||
    !(mesh.positions instanceof Float32Array) ||
    !(
      mesh.joints instanceof Uint8Array ||
      mesh.joints instanceof Uint16Array ||
      mesh.joints instanceof Uint32Array
    ) ||
    !(mesh.weights instanceof Float32Array) ||
    !(excluded instanceof Uint8Array)
  )
    throw TypeError('Invalid contact inputs');
  const count = excluded.length;
  if (
    count > 2000000 ||
    mesh.positions.length !== count * 3 ||
    mesh.joints.length !== count * 4 ||
    mesh.weights.length !== count * 4
  )
    throw RangeError('Invalid contact buffer sizes');
  let capacity = 1;
  while (capacity < count * 2) capacity *= 2;
  const slots = new Int32Array(capacity).fill(-1),
    reps = new Int32Array(count).fill(-1),
    selected = new Uint32Array(count);
  const scratch = new DataView(new ArrayBuffer(4));
  let used = 0;
  function floatBits(v) {
    if (!Number.isFinite(v)) throw Error('Nonfinite contact attribute');
    if (v === 0) return 0;
    scratch.setFloat32(0, v, true);
    return scratch.getUint32(0, true);
  }
  function equal(a, b) {
    for (let k = 0; k < 3; k++) if (mesh.positions[a * 3 + k] !== mesh.positions[b * 3 + k]) return false;
    for (let k = 0; k < 4; k++)
      if (
        mesh.joints[a * 4 + k] !== mesh.joints[b * 4 + k] ||
        mesh.weights[a * 4 + k] !== mesh.weights[b * 4 + k]
      )
        return false;
    return true;
  }
  for (let i = 0; i < count; i++) {
    const mask = excluded[i];
    if (mask !== 0 && mask !== 1) throw Error('Invalid contact exclusion');
    if (mask) continue;
    let h = 2166136261;
    for (let k = 0; k < 3; k++) h = Math.imul(h ^ floatBits(mesh.positions[i * 3 + k]), 16777619);
    for (let k = 0; k < 4; k++) h = Math.imul(h ^ mesh.joints[i * 4 + k], 16777619);
    for (let k = 0; k < 4; k++) h = Math.imul(h ^ floatBits(mesh.weights[i * 4 + k]), 16777619);
    let slot = (h ^ (h >>> 16)) & (capacity - 1);
    while (slots[slot] !== -1 && !equal(i, slots[slot])) slot = (slot + 1) & (capacity - 1);
    if (slots[slot] === -1) {
      slots[slot] = i;
      selected[used++] = i;
    }
    reps[i] = slots[slot];
  }
  return {indices: selected.slice(0, used), representatives: reps};
}
