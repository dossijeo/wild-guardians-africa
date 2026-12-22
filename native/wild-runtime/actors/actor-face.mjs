// WGF1 facial bank. Keeps only a view of caller-owned bytes; no I/O or full payload copy.
// verifiedWgaSha256, when supplied, must be computed/verified by the caller over the actual WGA bytes.
export function openGuardianFace(bytes, {model, verifiedWgaSha256} = {}) {
  const fail = (s) => {
    throw new Error(`WGF1: ${s}`);
  };
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 16 || bytes.byteLength > 16 * 1024 * 1024)
    fail('invalid size');
  if (!model || model.id !== 'guardian' || !Array.isArray(model.meshes)) fail('guardian model required');
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (header.getUint32(0, true) !== 0x31464757 || header.getUint32(4, true) !== 1) fail('invalid header');
  const length = header.getUint32(8, true),
    base = header.getUint32(12, true);
  if (length > 16 * 1024 * 1024 || base < 16 || base % 16 || length > base - 16 || base > bytes.byteLength)
    fail('invalid metadata range');
  let doc;
  try {
    doc = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(16, 16 + length)));
  } catch {
    fail('invalid metadata');
  }
  if (doc.version !== 1 || typeof doc.wgaSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(doc.wgaSha256))
    fail('invalid identity');
  if (verifiedWgaSha256 !== undefined && verifiedWgaSha256 !== doc.wgaSha256) fail('WGA identity mismatch');
  if (!Array.isArray(doc.meshes) || doc.meshes.length !== 4 || !Array.isArray(doc.records))
    fail('invalid tables');
  const view = new DataView(bytes.buffer, bytes.byteOffset + base, bytes.byteLength - base),
    meshes = new Map(),
    spans = [];
  const integer = (n) => Number.isSafeInteger(n) && n >= 0;
  for (const mesh of doc.meshes) {
    if (
      !mesh ||
      typeof mesh.name !== 'string' ||
      !mesh.name ||
      meshes.has(mesh.name) ||
      !integer(mesh.vertexCount) ||
      !mesh.vertexCount ||
      !integer(mesh.indexCount) ||
      !Array.isArray(mesh.targets)
    )
      fail('invalid mesh');
    const matching = model.meshes.filter(
      (m) => m.name === mesh.name && m.vertexCount === mesh.vertexCount && m.indexCount === mesh.indexCount,
    );
    if (matching.length !== 1) fail('WGA mesh mismatch');
    const names = new Set();
    for (const t of mesh.targets) {
      if (
        !t ||
        typeof t.name !== 'string' ||
        !t.name ||
        names.has(t.name) ||
        !integer(t.offset) ||
        t.offset % 4 ||
        !integer(t.length) ||
        t.length !== mesh.vertexCount * 24 ||
        t.offset > view.byteLength ||
        t.length > view.byteLength - t.offset
      )
        fail('invalid target');
      names.add(t.name);
      spans.push([t.offset, t.offset + t.length]);
    }
    meshes.set(mesh.name, mesh);
  }
  spans.sort((a, b) => a[0] - b[0]);
  let end = 0;
  for (const [a, b] of spans) {
    if (a !== end) fail('overlapping or missing deltas');
    end = b;
  }
  if (end !== view.byteLength || view.byteLength % 4) fail('truncated deltas');
  for (let i = 0; i < view.byteLength; i += 4)
    if (!Number.isFinite(view.getFloat32(i, true))) fail('nonfinite delta');
  const records = new Map(),
    letters = 'ABCDEFGHX';
  for (const r of doc.records) {
    if (
      !r ||
      typeof r.id !== 'string' ||
      !r.id ||
      records.has(r.id) ||
      typeof r.language !== 'string' ||
      !Number.isFinite(r.duration) ||
      r.duration <= 0 ||
      !Array.isArray(r.mouthCues) ||
      !Array.isArray(r.pauses) ||
      !Array.isArray(r.gestures)
    )
      fail('invalid record');
    let last = -1;
    for (const c of r.mouthCues) {
      if (
        !Number.isFinite(c.start) ||
        !Number.isFinite(c.end) ||
        c.start < 0 ||
        c.start < last ||
        c.end <= c.start ||
        c.end > r.duration ||
        typeof c.value !== 'string' ||
        c.value.length !== 1 ||
        !letters.includes(c.value)
      )
        fail('invalid cue');
      last = c.end;
    }
    for (const p of r.pauses)
      if (
        !Number.isFinite(p.start) ||
        !Number.isFinite(p.end) ||
        p.start < 0 ||
        p.end < p.start ||
        p.end > r.duration
      )
        fail('invalid pause');
    for (const e of r.gestures)
      if (
        !Number.isFinite(e.start) ||
        !Number.isFinite(e.end) ||
        e.start < 0 ||
        e.end <= e.start ||
        e.end > r.duration ||
        (e.expression !== undefined && typeof e.expression !== 'string')
      )
        fail('invalid gesture');
    records.set(r.id, r);
  }
  const smooth = (x) => {
    x = Math.max(0, Math.min(1, x));
    return x * x * (3 - 2 * x);
  };
  // out = {visemes: Float32Array(9), blink, expression, expressionWeight}; false = absent record/language.
  function sample(id, language, voiceTime, visualTime, audioPresent, ended, paused, reduced, out) {
    const r = records.get(id);
    if (!r || r.language !== language || !Number.isFinite(visualTime) || visualTime < 0) return false;
    if (!out || !(out.visemes instanceof Float32Array) || out.visemes.length < 9)
      throw new TypeError('WGF1: output needs nine visemes');
    out.visemes.fill(0, 0, 9);
    out.blink = 0;
    out.expression = '';
    out.expressionWeight = 0;
    const talking = !!audioPresent && !ended && Number.isFinite(voiceTime);
    const inRange = talking && voiceTime >= 0 && voiceTime < r.duration;
    let i = 0;
    if (inRange) while (i < r.mouthCues.length && r.mouthCues[i].end <= voiceTime) ++i;
    else i = r.mouthCues.length;
    const c = r.mouthCues[i];
    if (!c || voiceTime < c.start) out.visemes[8] = 1;
    else {
      const idx = letters.indexOf(c.value),
        width = Math.min(0.035, (c.end - c.start) / 3);
      out.visemes[idx] = 1;
      if (voiceTime < c.start + width) {
        const a = smooth((voiceTime - c.start + width) / (2 * width));
        out.visemes[idx] = a;
        out.visemes[i ? letters.indexOf(r.mouthCues[i - 1].value) : 8] += 1 - a;
      } else if (voiceTime > c.end - width) {
        const a = smooth((voiceTime - c.end + width) / (2 * width));
        out.visemes[idx] = 1 - a;
        out.visemes[i + 1 < r.mouthCues.length ? letters.indexOf(r.mouthCues[i + 1].value) : 8] += a;
      }
    }
    if (!reduced) {
      const t = visualTime % 17.3;
      for (const center of [3.1, 7.8, 12.4, 12.77]) {
        const d = Math.abs(t - center);
        if (d < 0.11) out.blink = Math.max(out.blink, Math.cos(((d / 0.11) * Math.PI) / 2) ** 2);
      }
      if (talking && !paused)
        for (const p of r.pauses)
          if (voiceTime >= p.start && voiceTime <= p.end) {
            out.blink = Math.max(
              out.blink,
              Math.max(0, 1 - Math.abs(voiceTime - (p.start + p.end) / 2) / 0.1),
            );
            break;
          }
    }
    if (talking)
      for (const e of r.gestures)
        if (voiceTime >= e.start && voiceTime < e.end) {
          out.expression = e.expression ?? '';
          out.expressionWeight = 0.35 * Math.min(1, (voiceTime - e.start) / 0.35, (e.end - voiceTime) / 0.45);
          break;
        }
    return true;
  }
  // Writes per-target weights in descriptor order. Does not mix weights with vertex deltas.
  function weights(meshName, frame, out) {
    const m = meshes.get(meshName);
    if (
      !m ||
      !frame ||
      !(frame.visemes instanceof Float32Array) ||
      frame.visemes.length < 9 ||
      !(out instanceof Float32Array) ||
      out.length < m.targets.length ||
      !Number.isFinite(frame.blink) ||
      frame.blink < 0 ||
      frame.blink > 1 ||
      !Number.isFinite(frame.expressionWeight) ||
      frame.expressionWeight < 0 ||
      frame.expressionWeight > 1
    )
      throw new TypeError('WGF1: invalid weight input');
    for (let i = 0; i < 9; i++)
      if (!Number.isFinite(frame.visemes[i]) || frame.visemes[i] < 0 || frame.visemes[i] > 1)
        throw new RangeError('WGF1: invalid viseme');
    for (let i = 0; i < m.targets.length; i++) {
      const n = m.targets[i].name;
      let w = 0;
      if (n.startsWith('viseme_') && n.length === 8) {
        const k = letters.indexOf(n[7]);
        if (k >= 0) w = frame.visemes[k];
      } else if (n === frame.expression) w = frame.expressionWeight;
      else
        for (const side of ['blink_L', 'blink_R']) {
          if (n === side) {
            const shells = ['25', '50', '75'].every((s) => m.targets.some((t) => t.name === side + '_' + s));
            w = shells ? Math.max(0, 1 - Math.abs(frame.blink - 1) * 4) : frame.blink;
            break;
          }
          if (n.startsWith(side + '_')) {
            const suffix = n.slice(side.length + 1);
            if (suffix === '25' || suffix === '50' || suffix === '75')
              w = Math.max(0, 1 - Math.abs(frame.blink - Number(suffix) / 100) * 4);
            break;
          }
        }
      out[i] = w;
    }
    return out;
  }
  // Target contains float32 XYZ position followed by XYZ normal for each vertex.
  function delta(meshName, targetIndex, vertex, out) {
    const m = meshes.get(meshName);
    if (
      !m ||
      !Number.isSafeInteger(targetIndex) ||
      targetIndex < 0 ||
      targetIndex >= m.targets.length ||
      !Number.isSafeInteger(vertex) ||
      vertex < 0 ||
      vertex >= m.vertexCount ||
      !(out instanceof Float32Array) ||
      out.length < 6
    )
      throw new RangeError('WGF1: invalid delta request');
    const p = m.targets[targetIndex].offset + vertex * 24;
    for (let i = 0; i < 6; i++) out[i] = view.getFloat32(p + i * 4, true);
    return out;
  }
  return {
    meshes,
    records,
    view,
    wgaSha256: doc.wgaSha256,
    identityVerified: verifiedWgaSha256 !== undefined,
    sample,
    weights,
    delta,
  };
}
