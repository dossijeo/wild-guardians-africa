// Optional WGA1 extension. Append indices only, keeping every existing payload offset.
// Two 49 x 33 caps fold to a line in the open pose. Preserve all columns
// and the crease. Validate topology so future art falls back safely.
function cap(indices, level) {
  const [step, radius] = [[2,5], [3,3], [4,2]][level];
  const rows = [];
  for (let r = 0; r <= 48; ++r)
    if (r <= 1 || r >= 47 || r % step === 0 || Math.abs(25-r) <= radius) rows.push(r);
  const out = [];
  for (const base of [0, 1617]) {
    for (let r = 0; r < 48; ++r)
      for (let x = 0; x < 32; ++x) {
        const i = base + r * 33 + x;
        const p = ((base ? 48 : 0) * 32 + r * 32 + x) * 6;
        if ([i,i+33,i+34,i,i+34,i+1].some((v,k) => indices[p+k] !== v))
          throw Error('Unexpected lid topology');
      }
    for (let r = 1; r < rows.length; ++r)
      for (let x = 0; x < 32; ++x) {
        const a = base + rows[r-1] * 33 + x, b = base + rows[r] * 33 + x;
        out.push(a,b,b+1,a,b+1,a+1);
      }
  }
  return [Uint32Array.from(out), [.001,.002,.004][level]];
}

// Position welding alone must never author a triangle across disjoint
// indexed components. Adjacent UV charts can occupy unrelated atlas tiles.
function indexComponents(indices, count) {
  const parent = Uint32Array.from({ length: count }, (_, i) => i);
  function root(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = root(indices[i]);
    parent[root(indices[i + 1])] = a;
    parent[root(indices[i + 2])] = a;
  }
  for (let i = 0; i < count; ++i) parent[i] = root(i);
  return parent;
}

function checkComponents(groups, cut, name) {
  for (let i = 0; i < cut.length; i += 3) {
    const a = groups[cut[i]];
    if (groups[cut[i + 1]] !== a || groups[cut[i + 2]] !== a)
      throw Error('Disconnected actor detail triangle in ' + name);
  }
}

export async function buildDetail(file, simplifier) {
  // Repair packing returns a Uint8Array. Retain the exact view without copying.
  if (!Buffer.isBuffer(file) && file instanceof Uint8Array)
    file = Buffer.from(file.buffer, file.byteOffset, file.byteLength);
  if (file.toString('ascii', 0, 4) !== 'WGA1' || file.readUInt32LE(4) !== 1) throw Error('Expected WGA1');
  const start = file.readUInt32LE(12);
  const model = JSON.parse(file.toString('utf8', 16, 16 + file.readUInt32LE(8)));
  if (model.kind === 'guardian') return file;
  await simplifier.ready;
  const data = file.subarray(start), chunks = [data];
  let length = data.length;
  const align = () => {
    const n = (16 - length % 16) % 16;
    if (n) chunks.push(Buffer.alloc(n));
    length += n;
  };
  const compactCan = model.meshes.some(m => m.name === 'Prop_WateringCan_geometry_2' &&
      m.vertexCount === 257 && m.indexCount === 416 * 3);
  const compactHoe = model.meshes.some(m => m.name === 'Repair_Hoe_3' &&
      m.vertexCount === 194 && m.indexCount === 220 * 3);
  for (const mesh of model.meshes) {
    if (mesh.detail || model.variableIndices) throw Error('Already processed ' + mesh.name);
    if (mesh.indexCount < 96 || ['RhinoOralAnatomy', 'LionOralAnatomy'].includes(mesh.name)) continue;
    const count = mesh.vertexCount;
    const indices = new Uint32Array(data.buffer, data.byteOffset + mesh.indexOffset, mesh.indexCount);
    const pos = new Float32Array(count * 3);
    const attributes = [], weights = [.012, .012, .012, .015, .015];
    const keys = mesh.blinkOffset != null ? 4 : mesh.mouthOffset != null ? 1 : 0;
    const delta = mesh.blinkOffset ?? mesh.mouthOffset;
    const rigid = !!mesh.attachment;
    // The compact hoe is already smaller than the original first cut.
    if (rigid && compactHoe && /^Repair_Hoe_/.test(mesh.name)) continue;
    const canPart = rigid && compactCan && /^(Can_|Prop_WateringCan)/.test(mesh.name);
    if (canPart && mesh.name === 'Can_Nozzle_geometry_3') continue;
    const lid = /Lid/.test(mesh.name);
    const skin = !rigid && keys !== 4;
    if (skin) weights.push(...Array(8).fill(.045));
    for (let k = 0; k < keys; ++k) weights.push(1, 1, 1, .003, .003, .003);
    // Signed projections of the skin influences. Bone slots can be permuted between vertices.
    for (let i = 0; i < count; ++i) {
      const base = mesh.vertexOffset + 60 * i;
      for (let j = 0; j < 3; ++j) pos[3 * i + j] = data.readFloatLE(base + 4 * j);
      for (let j = 3; j < 8; ++j) attributes.push(data.readFloatLE(base + 4 * j));
      if (skin) {
        const signature = new Float32Array(8);
        for (let j = 0; j < 4; ++j) {
          const joint = data.readUInt16LE(base + 32 + j * 2);
          const weight = data.readFloatLE(base + 40 + j * 4);
          const hash = Math.imul(joint + 1, 0x9e3779b1);
          for (let k = 0; k < 8; ++k) signature[k] += ((hash >>> (k * 4)) & 1 ? 1 : -1) * weight;
        }
        attributes.push(...signature);
      }
      for (let k = 0; k < keys; ++k)
        for (let j = 0; j < 6; ++j) attributes.push(data.readFloatLE(delta + 24 * (keys * i + k) + j * 4));
    }
    const attr = new Float32Array(attributes);
    const options = ['ErrorAbsolute', 'RegularizeLight', 'PreserveFolds'];
    if (!rigid) options.push('LockBorder');
    // Keep texture chart boundaries intact, including the hat and shirt.
    const folded = keys === 4 && model.id === 'olderMale';
    if (folded && (count !== 3234 || indices.length !== 18432)) throw Error('Unexpected cap grid');
    const levels = [];
    // Preserve the authored grid used for lashes and the closure deltas, even
    // when some grid points are no longer referenced by the triangle list.
    const pins = new Uint8Array(count);
    // Protect the handle under the palm, including the adjacent rings.
    if (canPart && mesh.name === 'Prop_WateringCan_geometry_2')
      for (let i=0; i<count; ++i)
        if (pos[3*i+1] > .205) pins[i] = 1;
    if (lid && count === 5330)
      for (let side = 0; side < 2; ++side)
        for (let x = 0; x < 65; ++x) pins[side * 2665 + 34 * 65 + x] = 1;
    if (!rigid && !lid) {
      // Keep every edge with non-paired incidence and its incident faces.
      const id = simplifier.generatePositionRemap(pos, 3);
      const edges = new Map(), fixed = new Uint8Array(count);
      const edge = (a, b) => Math.min(a, b) * count + Math.max(a, b);
      for (let i = 0; i < indices.length; i += 3)
        for (let k = 0; k < 3; ++k) {
          const key = edge(id[indices[i+k]], id[indices[i+(k+1)%3]]);
          edges.set(key, (edges.get(key) || 0) + 1);
        }
      for (const [key, n] of edges)
        if (n !== 2) fixed[Math.floor(key/count)] = fixed[key%count] = 1;
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i], b = indices[i+1], c = indices[i+2];
        if (fixed[id[a]] || fixed[id[b]] || fixed[id[c]]) pins[a] = pins[b] = pins[c] = 1;
      }
    }
    const groups = indexComponents(indices, count);
    let prior = mesh.indexCount, error = 0;
    // Thin tools lose their silhouette and blade alignment before most props.
    const fractions = canPart ? [.56] : rigid && /^Repair_Hoe_/.test(mesh.name) ? [.42]
      : rigid && /^(Can_|Prop_WateringCan)/.test(mesh.name) ? [.42, .18]
      : folded ? [0,1,2] : rigid ? [.42, .18, .07] : lid ? [.50, .30, .16, .08] : /Oral/.test(mesh.name) ? [.55, .28, .12] : [.42, .20, .085];
    for (const fraction of fractions) {
      const target = 3 * Math.max(4, Math.floor(fraction * mesh.indexCount / 3));
      const [cut, cost] = folded ? cap(indices, fraction) : simplifier.simplifyWithAttributes(indices, pos, 3, attr, weights.length,
        weights, pins, target, 1, options);
      if (cut.length < 12 || cut.length > prior * .92 || !Number.isFinite(cost)) continue;
      if (cut.length % 3 || cut.some(i => i >= count)) throw Error('Invalid cut ' + mesh.name);
      checkComponents(groups, cut, mesh.name);
      align();
      error = Math.max(error + .00001, cost);
      levels.push({indexOffset: length, indexCount: cut.length, error});
      chunks.push(Buffer.from(cut.buffer, cut.byteOffset, cut.byteLength));
      length += cut.byteLength;
      prior = cut.length;
    }
    if (lid && levels.length) {
      // Make the near cut the actual authored draw for all readers.
      const near = levels.shift();
      mesh.indexCount = near.indexCount;
      mesh.indexOffset = near.indexOffset;
    }
    if (levels.length) mesh.detail = levels;
  }
  if (chunks.length === 1) return file;
  model.variableIndices = 1;
  const json = Buffer.from(JSON.stringify(model));
  const header = Buffer.alloc(Math.ceil((16 + json.length) / 16) * 16);
  file.copy(header, 0, 0, 8);
  header.writeUInt32LE(json.length, 8);
  header.writeUInt32LE(header.length, 12);
  json.copy(header, 16);
  return Buffer.concat([header, ...chunks]);
}
