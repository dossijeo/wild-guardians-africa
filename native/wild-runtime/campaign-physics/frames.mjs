// Single synchronous session. Driver must publish poseTime after a successful
// solver step, only after all re-strikes and before publishing the reply.
let binding = null;
const MAX_JSON = 96 * 1024 * 1024, MAX_BINARY = 4 * 1024 * 1024;
export function bindPoses(module, entries) {
  if (binding || !(entries instanceof Map) || !module || typeof module._wg_joints !== 'function' ||
      typeof module._wg_origin !== 'function' || typeof module._wg_palette !== 'function' ||
      !(module.HEAPU8 instanceof Uint8Array))
    throw Error('Campaign pose service unavailable');
  const owner = {module, entries, exits: new Map()};
  binding = owner;
  return () => {
    if (binding === owner) binding = null;
  };
}
// The last local transforms are available for one step only. Preserve them
// before reset, never retain a view into a growable Wasm heap.
export function captureExit(m, {handle, animal}, at) {
  if (binding?.module !== m || binding.exits.size >= 256 || !Number.isFinite(at) || at < 0) return;
  const bones = m._wg_exit_bones(handle);
  if (!Number.isInteger(bones) || bones < 1 || bones > 256) return;
  const p = m._wg_exit(handle, animal.x, animal.z), end = p + (bones + 2) * 80;
  if (!Number.isSafeInteger(p) || p <= 0 || end > m.HEAPU8.length) return;
  const {id, species} = animal;
  binding.exits.set(id, {descriptor: {id, species, at, bones}, bytes: m.HEAPU8.slice(p, end)});
}
function pose(row, elapsed, service) {
  if (!service || !row || typeof row.id !== 'string' || !row.id || typeof row.species !== 'string' ||
      !['falling', 'rolling', 'recovering'].includes(row.phase) || !Number.isFinite(row.since) ||
      !Number.isFinite(elapsed) || row.since > elapsed || row.palette !== false)
    return null;
  const record = service.entries.get(row.id), animal = record?.animal, down = animal?.magicDown;
  if (!record || !Number.isSafeInteger(record.handle) || record.handle <= 0 || record.poseTime !== elapsed ||
      animal?.id !== row.id || animal.species !== row.species || !down || down.phase !== row.phase ||
      down.since !== row.since || (animal.magicImpact?.at ?? null) !== row.at ||
      (animal.magicImpact?.impactAt ?? null) !== row.impactAt || record.last !== row.at)
    return null;
  const m = service.module, joints = m._wg_joints(record.handle);
  if (!Number.isInteger(joints) || joints < 1 || joints > 256) return null;
  const origin = m._wg_origin(record.handle), matrices = m._wg_palette(record.handle);
  const heap = m.HEAPU8, matrixBytes = joints * 64;
  if (!(heap instanceof Uint8Array) || !Number.isSafeInteger(origin) || !Number.isSafeInteger(matrices) ||
      origin <= 0 || matrices <= 0 || origin + 24 > heap.length || matrices + matrixBytes > heap.length)
    return null;
  return {joints, origin, matrices, matrixBytes};
}

// Only one command can be outstanding. Each actor has its own solver and
// storage. Take views after all palette requests (the WASM heap can grow),
// drain synchronously before the next mutation, never queue borrowed data.

const chunks = [];
const encoder = new TextEncoder();
export function encodeFrame(reply) {
  chunks.length = 0;
  let total = 0;
  // These rows belong only to the outgoing view, never to the saved game.
  for (const row of reply.impactOwners?.rows ?? []) {
    const part = pose(row, reply.elapsed, binding);
    row.joints = 0;
    if (!part || total + 24 + part.matrixBytes > MAX_BINARY) continue;
    total += 24 + part.matrixBytes;
    row.joints = part.joints;
    chunks.push(part);
  }
  if (binding?.exits.size) {
    for (const {descriptor, bytes} of binding.exits.values()) {
      const {id, species, at} = descriptor;
      if (!reply.impactOwners || at > reply.elapsed || total + bytes.length > MAX_BINARY ||
          reply.impactOwners.rows.some(row => row.id === id) ||
          !reply.actors?.some(actor => actor.id === id && actor.species === species))
        continue;
      (reply.impactOwners.exits ??= []).push(descriptor);
      total += bytes.length;
    }
  }
  const json = encoder.encode(JSON.stringify(reply));
  if (!json.length || json.length > MAX_JSON) throw RangeError('Campaign frame JSON exceeds limit');
  const frame = new Uint8Array(12 + json.length + total);
  const header = new DataView(frame.buffer);
  header.setUint32(0, 0x57475031, false); // WGP1
  header.setUint32(4,json.length,true); header.setUint32(8,total,true);
  frame.set(json,12);
  let offset=12+json.length;
  for (const {origin, matrices, matrixBytes} of chunks) {
    const heap = binding.module.HEAPU8;
    frame.set(heap.subarray(origin,origin+24),offset); offset+=24;
    frame.set(heap.subarray(matrices,matrices+matrixBytes),offset); offset+=matrixBytes;
  }
  for (const {id} of reply.impactOwners?.exits ?? []) {
    const bytes=binding.exits.get(id).bytes;frame.set(bytes,offset);offset+=bytes.length;
  }
  binding?.exits.clear();
  return frame.buffer;
}
export function writeFrame(reply, writeAll) { writeAll(new Uint8Array(encodeFrame(reply))); }
