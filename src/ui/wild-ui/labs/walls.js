import {
  Group,
  Mesh,
  Line,
  LineBasicMaterial,
  GridHelper,
  PlaneGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Texture,
  SRGBColorSpace,
  DoubleSide,
  BufferGeometry,
  Float32BufferAttribute,
  Vector3,
  Plane
} from 'three';

// Bastión V4 geometry and scene data are the same public assets as the original lab.
const MATERIALS = [
  ['zarzas', 'Zarzas', 'Thorns', 100],
  ['empalizada', 'Empalizada', 'Palisade', 200],
  ['adobe', 'Adobe', 'Adobe', 300],
  ['piedra', 'Piedra', 'Stone', 500],
  ['reforzado', 'Adobe reforzado', 'Reinforced adobe', 400]
];
const DEFAULTS = {
  hp: Object.fromEntries(MATERIALS.map(([id, , , hp]) => [id, hp])),
  impact: 20,
  smooth: true,
  snap: true,
  shadows: true,
  labels: true,
  grid: true
};
const LIMIT = 240,
  UNIT = 2.18,
  BOUNDS = 23,
  COLLAPSE_THRESHOLD = 0.2,
  COLLAPSE_SECONDS = 1.4,
  HEALTH_EPSILON = 1e-9;
const LARGE_GATE_SCALES = { adobe: 1.4, piedra: 1.4, reforzado: 1.6 };
const gateScale = (material, kind = 'gate') => (kind === 'gate' ? LARGE_GATE_SCALES[material] || 1 : 1);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  deep = (x) => JSON.parse(JSON.stringify(x));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function pointSegment(p, a, b) {
  const x = b[0] - a[0],
    z = b[1] - a[1],
    l = x * x + z * z;
  if (!l) return dist(p, a);
  const t = clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * z) / l, 0, 1);
  return dist(p, [a[0] + t * x, a[1] + t * z]);
}
function simplify(points, epsilon = 0.12) {
  if (points.length < 3) return points;
  let d = 0,
    index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const v = pointSegment(points[i], points[0], points.at(-1));
    if (v > d) {
      d = v;
      index = i;
    }
  }
  if (d > epsilon) {
    const a = simplify(points.slice(0, index + 1), epsilon),
      b = simplify(points.slice(index), epsilon);
    return a.slice(0, -1).concat(b);
  }
  return [points[0], points.at(-1)];
}
function smoothPath(p) {
  if (p.length < 3) return p;
  const out = [p[0]];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i],
      b = p[i + 1];
    out.push(
      [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25],
      [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]
    );
  }
  out.push(p.at(-1));
  return out;
}
function resample(points) {
  if (points.length < 2) return [];
  const d = [0];
  for (let i = 1; i < points.length; i++) d.push(d.at(-1) + dist(points[i - 1], points[i]));
  const length = d.at(-1);
  if (length < 0.15) return [];
  const n = Math.min(350, Math.max(1, Math.ceil(length / UNIT))),
    step = length / n;
  const at = (t) => {
    let j = 1;
    while (j < d.length - 1 && d[j] < t) j++;
    const f = clamp((t - d[j - 1]) / (d[j] - d[j - 1] || 1), 0, 1);
    return [points[j - 1][0] * (1 - f) + points[j][0] * f, points[j - 1][1] * (1 - f) + points[j][1] * f];
  };
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = at(i * step),
      b = at((i + 1) * step),
      chord = dist(a, b);
    if (chord >= 0.06)
      out.push({
        x: (a[0] + b[0]) / 2,
        z: (a[1] + b[1]) / 2,
        angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
        scaleX: chord / UNIT
      });
  }
  return out;
}
const ease = (t) => {
  t = clamp(t, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
function morphWeights(t) {
  t = ease(t);
  const scale = Math.sqrt(Math.max(0, 1 - ease((t - 0.5) * 2)));
  return [1 - scale, t * (1 - scale), t * scale];
}

class Core {
  constructor() {
    this.settings = deep(DEFAULTS);
    this.pieces = [];
    this.nextId = 1;
    this.material = 'adobe';
    this.lastAngle = 0;
    this.undoStack = [];
    this.redoStack = [];
  }
  makePiece(material, p = {}, health = 1) {
    const kind = p.kind || 'wall',
      maxHp = this.settings.hp[material] * (kind === 'gate' ? 0.6 : 1),
      g = gateScale(material, kind),
      baseScaleX = Number.isFinite(p.baseScaleX) ? p.baseScaleX : p.scaleX || 1,
      ratio = clamp(health, 0, 1);
    const q = {
      id: this.nextId++,
      material,
      kind,
      autoGate: !!p.autoGate,
      x: p.x || 0,
      z: p.z || 0,
      angle: p.angle || 0,
      baseScaleX,
      scaleX: baseScaleX * g,
      scaleY: g,
      scaleZ: g,
      maxHp,
      hp: maxHp * ratio,
      visual: ratio,
      collapse: null
    };
    if (p.collapse) {
      q.collapse = { ...p.collapse };
      this.advanceCollapse(q, 0);
    } else if (ratio > 0 && ratio <= COLLAPSE_THRESHOLD + HEALTH_EPSILON)
      q.collapse = { elapsed: 0, fromHealth: ratio, fromVisual: ratio };
    return q;
  }
  appendPath(points, material, health = 1, avoid = true) {
    let n = 0;
    for (const s of resample(points)) {
      if (this.pieces.length >= LIMIT) break;
      if (
        avoid &&
        this.pieces.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 0.35 && Math.abs(Math.sin(p.angle - s.angle)) < 0.18)
      )
        continue;
      this.pieces.push(this.makePiece(material, s, health));
      this.lastAngle = s.angle;
      n++;
    }
    return n;
  }
  snapshot() {
    return {
      format: 'bastion.scene',
      version: 4,
      settings: deep(this.settings),
      pieces: this.pieces.map((p) => ({
        id: p.id,
        material: p.material,
        kind: p.kind,
        autoGate: p.autoGate,
        x: p.x,
        z: p.z,
        angle: p.angle,
        scaleX: p.scaleX,
        baseScaleX: p.baseScaleX,
        health: p.hp / p.maxHp,
        ...(p.collapse ? { collapse: { ...p.collapse } } : {})
      }))
    };
  }
  history() {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.redoStack = [];
  }
  restore(data) {
    this.settings = deep(data.settings);
    this.pieces = [];
    this.nextId = 1;
    for (const q of data.pieces) {
      const p = this.makePiece(q.material, q, q.health);
      p.id = q.id;
      this.nextId = Math.max(this.nextId, p.id + 1);
      this.pieces.push(p);
    }
  }
  advanceCollapse(p, seconds) {
    if (!p.collapse) return;
    const c = p.collapse;
    c.elapsed = Math.min(COLLAPSE_SECONDS, c.elapsed + Math.max(0, seconds));
    const t = c.elapsed / COLLAPSE_SECONDS,
      e = t * t * (3 - 2 * t);
    p.hp = p.maxHp * c.fromHealth * (1 - t);
    p.visual = c.fromVisual * (1 - e);
    if (t >= 1) {
      p.hp = 0;
      p.visual = 0;
      p.collapse = null;
    }
  }
  hit(p) {
    if (!p || p.collapse || p.hp <= 0) return false;
    this.history();
    p.hp = Math.max(0, p.hp - this.settings.impact);
    p.flash = 1;
    if (p.hp / p.maxHp <= COLLAPSE_THRESHOLD + HEALTH_EPSILON)
      p.collapse = { elapsed: 0, fromHealth: p.hp / p.maxHp, fromVisual: p.visual };
    return true;
  }
  repair(p, full = false) {
    if (!p || p.collapse || p.hp >= p.maxHp) return false;
    this.history();
    p.hp = full || p.hp === 0 ? p.maxHp : Math.min(p.maxHp, p.hp + this.settings.impact * 2);
    p.flash = 1;
    return true;
  }
  snap(point) {
    let result = point,
      min = 0.95;
    for (const p of this.pieces) {
      if (p.hp <= 0 || p.collapse) continue;
      const c = Math.cos(p.angle),
        s = Math.sin(p.angle);
      for (const side of [-1, 1]) {
        const q = [p.x + side * c * UNIT * p.scaleX * 0.5, p.z + side * s * UNIT * p.scaleX * 0.5],
          d = dist(point, q);
        if (d < min) {
          min = d;
          result = q;
        }
      }
    }
    return result;
  }
  buildStroke(input) {
    let p = input.filter((q) => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)).map((q) => q.slice());
    if (p.length < 2) return 0;
    let length = 0;
    for (let i = 1; i < p.length; i++) length += dist(p[i - 1], p[i]);
    const closed = p.length >= 3 && length > UNIT * 2.2 && dist(p[0], p.at(-1)) < 1.1;
    if (closed) p[p.length - 1] = p[0].slice();
    p = simplify(p, 0.13);
    if (this.settings.smooth) p = smoothPath(p);
    if (this.settings.snap) {
      p[0] = this.snap(p[0]);
      p[p.length - 1] = closed ? p[0].slice() : this.snap(p.at(-1));
    }
    if (closed) p[p.length - 1] = p[0].slice();
    if (this.pieces.length >= LIMIT) return 0;
    this.history();
    const n = this.appendPath(p, this.material, 1, true);
    if (!n) this.undoStack.pop();
    else this.ensureAutomaticGates();
    return n;
  }
  endpoints(p) {
    const half = UNIT * p.scaleX * 0.5,
      dx = Math.cos(p.angle) * half,
      dz = Math.sin(p.angle) * half;
    return [
      [p.x - dx, p.z - dz],
      [p.x + dx, p.z + dz]
    ];
  }
  closedFaces() {
    const EPS = 0.1,
      cross = (a, b) => a[0] * b[1] - a[1] * b[0];
    const segs = this.pieces
      .filter((p) => p.hp > 0 && !p.collapse)
      .map((p) => {
        const [a, b] = this.endpoints(p);
        return { p, a, b, d: [b[0] - a[0], b[1] - a[1]], cuts: [0, 1] };
      });
    // Split the logical graph at crossings and T junctions. Rendering remains
    // modular; an intersection cannot silently create or delete a visual piece.
    for (let i = 0; i < segs.length; i++)
      for (let j = i + 1; j < segs.length; j++) {
        const a = segs[i],
          b = segs[j],
          den = cross(a.d, b.d),
          v = [b.a[0] - a.a[0], b.a[1] - a.a[1]];
        if (Math.abs(den) > 1e-8) {
          const t = cross(v, b.d) / den,
            u = cross(v, a.d) / den;
          if (t >= -1e-6 && t <= 1 + 1e-6 && u >= -1e-6 && u <= 1 + 1e-6) {
            a.cuts.push(clamp(t, 0, 1));
            b.cuts.push(clamp(u, 0, 1));
          }
        }
        for (const [s, o] of [
          [a, b],
          [b, a]
        ])
          for (const q of [o.a, o.b]) {
            const l = s.d[0] * s.d[0] + s.d[1] * s.d[1];
            if (l < 1e-8) continue;
            const t = ((q[0] - s.a[0]) * s.d[0] + (q[1] - s.a[1]) * s.d[1]) / l;
            if (t > 0 && t < 1 && pointSegment(q, s.a, s.b) < EPS) s.cuts.push(t);
          }
      }
    const nodes = [],
      edges = [],
      edgeKeys = new Set();
    const node = (q) => {
      let id = nodes.findIndex((n) => dist(n.q, q) < EPS);
      if (id < 0) {
        id = nodes.length;
        nodes.push({ q, out: [] });
      }
      return id;
    };
    for (const s of segs) {
      const ts = s.cuts.sort((a, b) => a - b).filter((t, i, a) => i === 0 || Math.abs(t - a[i - 1]) > 1e-5);
      for (let i = 1; i < ts.length; i++) {
        const at = (t) => [s.a[0] + s.d[0] * t, s.a[1] + s.d[1] * t],
          u = node(at(ts[i - 1])),
          v = node(at(ts[i]));
        if (u === v) continue;
        const key = [Math.min(u, v), Math.max(u, v)].join(':');
        if (edgeKeys.has(key)) continue;
        edgeKeys.add(key);
        const id = edges.length,
          a = { id, from: u, to: v, piece: s.p, twin: id + 1, used: false },
          b = { id: id + 1, from: v, to: u, piece: s.p, twin: id, used: false };
        edges.push(a, b);
        nodes[u].out.push(a);
        nodes[v].out.push(b);
      }
    }
    for (const n of nodes)
      n.out.sort(
        (a, b) =>
          Math.atan2(nodes[a.to].q[1] - n.q[1], nodes[a.to].q[0] - n.q[0]) -
          Math.atan2(nodes[b.to].q[1] - n.q[1], nodes[b.to].q[0] - n.q[0])
      );
    const faces = [];
    for (const start of edges) {
      if (start.used) continue;
      let edge = start,
        path = [],
        valid = false;
      for (let guard = 0; guard <= edges.length; guard++) {
        if (edge.used) {
          valid = edge.id === start.id;
          break;
        }
        edge.used = true;
        path.push(edge);
        const out = nodes[edge.to].out,
          i = out.findIndex((q) => q.id === edge.twin);
        edge = out[(i - 1 + out.length) % out.length];
      }
      if (!valid || path.length < 3) continue;
      let area = 0;
      for (const e of path) {
        const a = nodes[e.from].q,
          b = nodes[e.to].q;
        area += cross(a, b) * 0.5;
      }
      if (area < 0.6) continue; // Exterior walk is negative; zero-area doubled lines are not enclosures.
      const walked = new Set(path.map((e) => e.id)),
        boundary = path.filter((e) => !walked.has(e.twin));
      const ids = [...new Set(boundary.map((e) => e.piece.id))];
      if (ids.length < 3) continue;
      const hosts = ids.filter((id) =>
        boundary.some(
          (e) =>
            e.piece.id === id &&
            pointSegment([e.piece.x, e.piece.z], nodes[e.from].q, nodes[e.to].q) < 0.025 &&
            dist([e.piece.x, e.piece.z], nodes[e.from].q) > 0.18 &&
            dist([e.piece.x, e.piece.z], nodes[e.to].q) > 0.18
        )
      );
      faces.push({
        area,
        ids,
        hosts,
        x: Math.min(...path.map((e) => nodes[e.from].q[0])),
        z: Math.min(...path.map((e) => nodes[e.from].q[1]))
      });
    }
    faces.sort((a, b) => a.x - b.x || a.z - b.z || a.area - b.area);
    return faces;
  }
  ensureAutomaticGates() {
    const byId = new Map(this.pieces.map((p) => [p.id, p]));
    let added = 0;
    for (const face of this.closedFaces()) {
      const perimeter = face.ids.map((id) => byId.get(id)),
        hosts = face.hosts.map((id) => byId.get(id));
      if (hosts.some((p) => p.kind === 'gate')) continue;
      const candidates = hosts.filter((p) => p.kind === 'wall' && p.hp > 0 && !p.collapse && p.scaleX >= 0.55);
      if (!candidates.length) continue;
      // Canonical geometric order + perimeter count. Never Math.random(), and no
      // dependency on transient frame timing. Existing gates are never moved.
      candidates.sort(
        (a, b) =>
          Math.round(a.x * 1e5) - Math.round(b.x * 1e5) ||
          Math.round(a.z * 1e5) - Math.round(b.z * 1e5) ||
          a.material.localeCompare(b.material) ||
          a.id - b.id
      );
      const p = candidates[Math.floor(perimeter.length / 2) % candidates.length],
        health = p.hp / p.maxHp;
      p.kind = 'gate';
      p.autoGate = true;
      p.baseScaleX = p.baseScaleX ?? p.scaleX;
      const gs = gateScale(p.material, 'gate');
      p.scaleX = p.baseScaleX * gs;
      p.scaleY = gs;
      p.scaleZ = gs;
      p.maxHp = this.settings.hp[p.material] * 0.6;
      p.hp = p.maxHp * health;
      p.visual = health;
      delete p._target;
      added++;
    }
    return added;
  }
}

async function loadAssets(assetUrl, signal) {
  const get = async (path) => {
    signal?.throwIfAborted();
    const r = await fetch(assetUrl(path), { signal });
    if (!r.ok) throw Error(`Bastión asset ${r.status}: ${path}`);
    return r;
  };
  const manifest = await (await get('/library/walls/bastion-assets.json')).json(),
    cache = new Map(),
    queue = [];
  let active = 0,
    bank = null;
  if (manifest.bufferBank) {
    const spec = manifest.bufferBank;
    if (
      typeof spec.url !== 'string' ||
      !/^\/?content\//.test(spec.url) ||
      !Number.isSafeInteger(spec.byteLength) ||
      spec.byteLength <= 0
    )
      throw Error('Invalid Bastión buffer bank');
    bank = await (await get(spec.url)).arrayBuffer();
    if (bank.byteLength !== spec.byteLength) throw Error('Incomplete Bastión buffer bank');
  }
  async function limited(work) {
    if (active >= 8) await new Promise((resolve) => queue.push(resolve));
    active++;
    try {
      signal?.throwIfAborted();
      return await work();
    } finally {
      active--;
      queue.shift()?.();
    }
  }
  async function array(ref, Type) {
    if (!ref || ref.encoding !== 'external-binary' || typeof ref.url !== 'string') throw Error('Invalid Bastión binary');
    if (bank) {
      const { bankOffset: o, bankLength: n } = ref;
      if (
        !ref.url.startsWith('repository:assets/') ||
        !Number.isSafeInteger(o) ||
        !Number.isSafeInteger(n) ||
        o < 0 ||
        n <= 0 ||
        o + n > bank.byteLength ||
        n % Type.BYTES_PER_ELEMENT
      )
        throw Error('Invalid Bastión bank range');
      return new Type(bank.slice(o, o + n));
    }
    if (!ref.url.startsWith('/assets/')) throw Error('Invalid Bastión binary URL');
    let p = cache.get(ref.url);
    if (!p) {
      p = limited(async () => (await get(ref.url)).arrayBuffer());
      cache.set(ref.url, p);
    }
    return new Type(await p);
  }
  const entries = await Promise.all(
    Object.entries(manifest.pieces).map(async ([key, p]) => {
      const [positions, normals, uv, indices, regions, ...bridges] = await Promise.all([
        array(p.p, Float32Array),
        array(p.n, Float32Array),
        array(p.uv, Float32Array),
        array(p.i, Uint16Array),
        array(p.faceRegions, Uint16Array),
        ...Object.entries(p.morph).map(async ([name, v]) => [
          name,
          { peers: v.peers, positions: await array(v.p, Float32Array), normals: await array(v.n, Float32Array) }
        ])
      ]);
      return [key, { positions, normals, uv, indices, regions, roots: p.regions, bridges: Object.fromEntries(bridges) }];
    })
  );
  const blob = await (await get(manifest.texture)).blob(),
    image = await createImageBitmap(blob, {
      imageOrientation: 'none',
      colorSpaceConversion: 'none',
      premultiplyAlpha: 'none'
    });
  if (signal?.aborted) {
    image.close();
    signal.throwIfAborted();
  }
  const texture = new Texture(image);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.needsUpdate = true;
  return { pieces: Object.fromEntries(entries), texture, image };
}
function geometryFor(source, dest) {
  const bridge = dest ? source.bridges[dest] : null;
  if (dest && !bridge) throw Error('Missing Bastión morph bridge ' + dest);
  const count = source.indices.length,
    pos = new Float32Array(count * 3),
    norm = new Float32Array(count * 3),
    uv = new Float32Array(count * 2),
    morph = bridge ? Array.from({ length: 4 }, () => new Float32Array(count * 3)) : null,
    normalMorph = bridge ? Array.from({ length: 4 }, () => new Float32Array(count * 3)) : null;
  for (let i = 0; i < count; i++) {
    const vi = source.indices[i],
      region = source.regions[Math.floor(i / 3)];
    for (let c = 0; c < 3; c++) {
      const dst = i * 3 + c,
        src = vi * 3 + c,
        p = source.positions[src],
        n = source.normals[src];
      pos[dst] = p;
      norm[dst] = n;
      if (bridge) {
        const root = source.roots[region].root[c],
          peer = bridge.peers[region][c];
        morph[0][dst] = root - p;
        morph[1][dst] = peer - root;
        morph[2][dst] = bridge.positions[src] - p;
        normalMorph[3][dst] = bridge.normals[src] - n;
      }
    }
    uv[i * 2] = source.uv[vi * 2];
    uv[i * 2 + 1] = source.uv[vi * 2 + 1];
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(norm, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  if (bridge) {
    g.morphTargetsRelative = true;
    g.morphAttributes.position = morph.map((x) => new Float32BufferAttribute(x, 3));
    g.morphAttributes.normal = normalMorph.map((x) => new Float32BufferAttribute(x, 3));
  }
  g.computeBoundingSphere();
  return g;
}
function stages(p) {
  if (p.asset) return [{ key: p.asset }];
  const d = 1 - clamp(p.visual ?? p.hp / p.maxHp, 0, 1);
  let a, b, t;
  if (p.kind === 'gate') {
    a = 'puerta';
    b = 'destruido';
    t = d;
  } else if (d <= 0.5) {
    a = 'intacto';
    b = 'danado';
    t = d * 2;
  } else {
    a = 'danado';
    b = 'destruido';
    t = d * 2 - 1;
  }
  const first = p.material + '_' + a,
    last = p.material + '_' + b;
  if (t <= 0) return [{ key: first }];
  if (t >= 1) return [{ key: last }];
  return [
    { key: first, dest: last, morph: t },
    { key: last, dest: first, morph: 1 - t, second: true }
  ];
}
function validateScene(s) {
  if (
    !s ||
    s.format !== 'bastion.scene' ||
    ![1, 2, 3, 4].includes(s.version) ||
    !Array.isArray(s.pieces) ||
    s.pieces.length > LIMIT
  )
    throw Error('Invalid Bastión scene');
  const settings = deep(DEFAULTS);
  for (const [id] of MATERIALS) {
    const v = s.settings?.hp?.[id];
    if (v !== undefined) {
      if (!Number.isFinite(v) || v < 25 || v > 5000) throw Error('Invalid resistance');
      settings.hp[id] = v;
    }
  }
  for (const k of ['smooth', 'snap', 'shadows', 'labels', 'grid'])
    if (typeof s.settings?.[k] === 'boolean') settings[k] = s.settings[k];
  if (Number.isFinite(s.settings?.impact)) settings.impact = clamp(s.settings.impact, 5, 100);
  const ids = new Set(),
    pieces = s.pieces.map((p, i) => {
      if (
        !p ||
        !MATERIALS.some(([id]) => id === p.material) ||
        !['wall', 'gate'].includes(p.kind) ||
        !['x', 'z', 'angle', 'scaleX', 'health'].every((k) => Number.isFinite(p[k])) ||
        Math.abs(p.x) > BOUNDS + 2 ||
        Math.abs(p.z) > BOUNDS + 2 ||
        p.scaleX < 0.02 ||
        p.scaleX > 3 ||
        p.health < 0 ||
        p.health > 1 ||
        Math.abs(p.angle) > 1000 ||
        (p.baseScaleX !== undefined && !Number.isFinite(p.baseScaleX))
      )
        throw Error('Invalid wall');
      let id = Number.isInteger(p.id) && p.id > 0 ? p.id : i + 1;
      while (ids.has(id)) id++;
      ids.add(id);
      const q = {
        id,
        material: p.material,
        kind: p.kind,
        autoGate: !!p.autoGate,
        x: p.x,
        z: p.z,
        angle: p.angle,
        scaleX: p.scaleX,
        baseScaleX: p.baseScaleX,
        health: p.health
      };
      if (p.collapse != null) {
        const c = p.collapse;
        if (
          !c ||
          !['elapsed', 'fromHealth', 'fromVisual'].every((k) => Number.isFinite(c[k])) ||
          c.elapsed < 0 ||
          c.elapsed > COLLAPSE_SECONDS ||
          c.fromHealth < 0 ||
          c.fromHealth > COLLAPSE_THRESHOLD + HEALTH_EPSILON ||
          c.fromVisual < 0 ||
          c.fromVisual > 1
        )
          throw Error('Invalid collapse');
        q.collapse = { elapsed: c.elapsed, fromHealth: c.fromHealth, fromVisual: c.fromVisual };
        q.health = c.fromHealth * (1 - c.elapsed / COLLAPSE_SECONDS);
      }
      return q;
    });
  let camera = null;
  if (s.camera && ['theta', 'elev', 'size', 'x', 'z'].every((k) => Number.isFinite(s.camera[k])))
    camera = {
      theta: s.camera.theta % (Math.PI * 2),
      elev: clamp(s.camera.elev, 0.32, 1.48),
      size: clamp(s.camera.size, 4, 40),
      x: clamp(s.camera.x, -30, 30),
      z: clamp(s.camera.z, -30, 30),
      top: !!s.camera.top
    };
  return { format: 'bastion.scene', version: s.version, settings, pieces, camera };
}

export async function createLab({
  scene,
  camera,
  orbit,
  renderer,
  assetUrl,
  signal,
  refresh = () => {},
  say = (es) => es,
  notify = () => {},
  saveJSON = () => {},
  loadJSON = async () => null,
  confirm = async () => false,
  home = () => {},
  quality = () => {},
  shadows = () => {},
  fullscreen = () => {}
}) {
  if (!scene || typeof assetUrl !== 'function') throw TypeError('Bastión requires scene and assetUrl');
  signal?.throwIfAborted();
  const core = new Core(),
    root = new Group(),
    groundGeometry = new PlaneGeometry(48, 48),
    groundMaterial = new MeshStandardMaterial({ color: 0xcbb992, roughness: 1 }),
    ground = new Mesh(groundGeometry, groundMaterial);
  const grid = new GridHelper(46, 23, 0xa69e7c, 0xb6ab8d),
    barGeometry = new PlaneGeometry(1, 0.12),
    barBack = new MeshBasicMaterial({ color: 0x321c11, depthTest: false }),
    barFront = new MeshBasicMaterial({ color: 0x98d864, depthTest: false });
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.04;
  ground.receiveShadow = true;
  grid.position.y = 0.01;
  root.add(ground, grid);
  scene.add(root);
  const loadLife = new AbortController();
  let assets,
    disposed = false,
    mode = 'draw',
    selected = null,
    library = false,
    drag = null,
    preview = null,
    viewObjects = [],
    records = new Map(),
    geometries = new Map(),
    saveClock = 0;
  let baseMaterial, secondMaterial;
  const plane = new Plane(new Vector3(0, 1, 0), 0),
    point = new Vector3();
  const closePreview = () => {
    if (preview) {
      root.remove(preview);
      preview.geometry.dispose();
      preview.material.dispose();
      preview = null;
    }
  };
  const close = () => {
    if (disposed) return;
    disposed = true;
    signal?.removeEventListener('abort', close);
    loadLife.abort();
    closePreview();
    root.removeFromParent();
    for (const g of geometries.values()) g.dispose();
    geometries.clear();
    grid.geometry.dispose();
    for (const m of Array.isArray(grid.material) ? grid.material : [grid.material]) m.dispose();
    barGeometry.dispose();
    barBack.dispose();
    barFront.dispose();
    groundGeometry.dispose();
    groundMaterial.dispose();
    baseMaterial?.dispose();
    secondMaterial?.dispose();
    assets?.texture.dispose();
    assets?.image.close();
  };
  signal?.addEventListener('abort', close, { once: true });
  try {
    assets = await loadAssets(assetUrl, loadLife.signal);
    if (disposed || signal?.aborted) {
      assets.texture.dispose();
      assets.image.close();
      signal?.throwIfAborted();
      throw Error('Bastión disposed');
    }
  } catch (e) {
    close();
    throw e;
  }
  baseMaterial = new MeshStandardMaterial({ map: assets.texture, side: DoubleSide, roughness: 1 });
  secondMaterial = baseMaterial.clone();
  secondMaterial.polygonOffset = true;
  secondMaterial.polygonOffsetFactor = -1;
  secondMaterial.polygonOffsetUnits = -1;
  function geometry(key, dest) {
    const id = key + '>' + String(dest || '');
    if (!geometries.has(id)) geometries.set(id, geometryFor(assets.pieces[key], dest));
    return geometries.get(id);
  }
  function framePiece(p) {
    const stagesNow = stages(p),
      old = records.get(p.id),
      sig = stagesNow.map((s) => s.key + '>' + String(s.dest || '')).join('|');
    let rec = old;
    if (!old || old.sig !== sig) {
      if (old) root.remove(old.group);
      const group = new Group(),
        meshes = stagesNow.map((s) => {
          const mesh = new Mesh(geometry(s.key, s.dest), s.second ? secondMaterial : baseMaterial);
          mesh.frustumCulled = false;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData.wallId = p.id;
          group.add(mesh);
          return mesh;
        });
      const bar = new Group(),
        back = new Mesh(barGeometry, barBack),
        front = new Mesh(barGeometry, barFront);
      front.position.z = 0.01;
      front.renderOrder = 2;
      back.renderOrder = 1;
      bar.add(back, front);
      bar.position.y = 2.3;
      bar.renderOrder = 10;
      group.add(bar);
      root.add(group);
      rec = { sig, group, meshes, bar, front };
      records.set(p.id, rec);
    }
    rec.group.position.set(p.x, 0, p.z);
    rec.group.rotation.y = -p.angle;
    rec.group.scale.set(p.scaleX, (p.scaleY || 1) * (1 + (p.flash || 0) * 0.035), p.scaleZ || 1);
    const ratio = clamp(p.hp / p.maxHp, 0, 1);
    rec.bar.visible = !library && core.settings.labels && (ratio < 0.999 || p.id === selected);
    rec.front.scale.x = Math.max(0.001, ratio);
    rec.front.position.x = (ratio - 1) * 0.5;
    rec.bar.quaternion.copy(camera.quaternion);
    rec.bar.quaternion.premultiply(rec.group.quaternion.clone().invert());
    stagesNow.forEach((s, i) => {
      if (s.dest) {
        const weights = morphWeights(s.morph),
          t = ease(s.morph);
        rec.meshes[i].morphTargetInfluences.splice(0, 4, ...weights, t);
      }
    });
  }
  function redraw() {
    if (disposed) return;
    grid.visible = core.settings.grid;
    const all = library ? catalog() : core.pieces,
      keep = new Set(all.map((p) => p.id));
    for (const [id, r] of records)
      if (!keep.has(id)) {
        root.remove(r.group);
        records.delete(id);
      }
    for (const p of all) framePiece(p);
    viewObjects = [...records.values()].map((r) => r.group);
  }
  function snapshot() {
    const s = core.snapshot(),
      target = orbit?.target ?? new Vector3(),
      delta = camera.position.clone().sub(target),
      horizontal = Math.hypot(delta.x, delta.z);
    s.camera = {
      theta: Math.atan2(delta.x, delta.z),
      elev: clamp(Math.atan2(delta.y, horizontal), 0.32, 1.48),
      size: clamp(delta.length() * Math.tan(((camera.fov || 38) * Math.PI) / 360), 4, 40),
      x: target.x,
      z: target.z,
      top: false
    };
    return s;
  }
  function persist() {
    try {
      globalThis.localStorage?.setItem('bastion.scene.v4', JSON.stringify(snapshot()));
    } catch {}
  }
  function changed(target) {
    redraw();
    persist();
    refresh(target);
  }
  function note(es, en) {
    notify(say(es, en));
  }
  function cameraHome() {
    home([19, 24, 24], [0, 0, 0]);
  }
  function restoreCamera(c) {
    if (!c) {
      cameraHome();
      return;
    }
    const e = c.top ? 1.565 : c.elev,
      d = c.size / Math.tan(((camera.fov || 38) * Math.PI) / 360),
      horizontal = d * Math.cos(e);
    home([c.x + Math.sin(c.theta) * horizontal, d * Math.sin(e), c.z + Math.cos(c.theta) * horizontal], [c.x, 0, c.z]);
  }
  function demo() {
    core.pieces = [];
    core.nextId = 1;
    core.appendPath(
      smoothPath([
        [-7.1, 4.4],
        [-7.1, -3.6],
        [-5.7, -5.1],
        [4.7, -5.1],
        [6.4, -3.5],
        [6.4, 4.4],
        [-7.1, 4.4]
      ]),
      'adobe',
      1,
      false
    );
    core.ensureAutomaticGates();
    core.appendPath(
      smoothPath([
        [-10.5, 5.4],
        [-11.1, 1],
        [-10.4, -3.7]
      ]),
      'empalizada',
      1,
      false
    );
    core.appendPath(
      [
        [10.2, -4.4],
        [10.2, 3.9]
      ],
      'piedra',
      1,
      false
    );
    core.appendPath(
      [
        [-6, 8.4],
        [-1.9, 8.4]
      ],
      'zarzas',
      1,
      false
    );
    core.appendPath(
      [
        [4.7, 8.1],
        [8.8, 8.1]
      ],
      'reforzado',
      1,
      false
    );
    const ad = core.pieces.filter((p) => p.material === 'adobe' && p.kind === 'wall');
    for (const [i, h] of [
      [3, 0.68],
      [13, 0.34]
    ])
      if (ad[i]) {
        ad[i].hp = ad[i].maxHp * h;
        ad[i].visual = h;
      }
    const stone = core.pieces.filter((p) => p.material === 'piedra');
    if (stone[2]) {
      stone[2].hp = 0;
      stone[2].visual = 0;
    }
    if (stone[1]) {
      stone[1].hp = stone[1].maxHp * 0.5;
      stone[1].visual = 0.5;
    }
    selected = null;
    library = false;
  }
  function catalog() {
    return MATERIALS.flatMap(([id], col) =>
      ['intacto', 'puerta', 'danado', 'destruido'].map((state, row) => ({
        id: 'atlas-' + col + '-' + row,
        asset: id + '_' + state,
        material: id,
        kind: state === 'puerta' ? 'gate' : 'wall',
        x: (col - 2) * 5,
        z: (row - 1.5) * 4,
        angle: 0,
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1,
        visual: 1,
        hp: 1,
        maxHp: 1
      }))
    );
  }
  function groundPoint(raycaster) {
    if (!raycaster?.ray?.intersectPlane(plane, point)) return null;
    return [clamp(point.x, -BOUNDS, BOUNDS), clamp(point.z, -BOUNDS, BOUNDS)];
  }
  function pick(raycaster) {
    const hits = raycaster?.intersectObjects?.(viewObjects, true) || [];
    const id = hits.find((h) => h.object?.userData?.wallId !== undefined)?.object.userData.wallId;
    return (library ? catalog() : core.pieces).find((p) => p.id === id) || null;
  }
  function selectMode(next) {
    mode = next;
    library = false;
    selected = null;
    closePreview();
    changed('tools');
  }
  function single(pos) {
    if (core.pieces.length >= LIMIT || core.pieces.some((p) => Math.hypot(p.x - pos[0], p.z - pos[1]) < 0.8))
      return false;
    core.history();
    const p = core.makePiece(core.material, { x: pos[0], z: pos[1], angle: core.lastAngle });
    core.pieces.push(p);
    core.ensureAutomaticGates();
    selected = p.id;
    return true;
  }
  function showPreview() {
    closePreview();
    if (!drag || drag.points.length < 2) return;
    const g = new BufferGeometry().setFromPoints(drag.points.map((p) => new Vector3(p[0], 0.06, p[1])));
    preview = new Line(g, new LineBasicMaterial({ color: 0x455b43 }));
    root.add(preview);
  }
  function onUndo(redo = false) {
    const from = redo ? core.redoStack : core.undoStack,
      to = redo ? core.undoStack : core.redoStack;
    if (!from.length) return;
    to.push(core.snapshot());
    core.restore(from.pop());
    shadows(core.settings.shadows);
    selected = null;
    changed();
  }
  function pages() {
    const chosen = core.pieces.find((p) => p.id === selected),
      item = (id, es, en, action, extra = {}) => ({ id, label: say(es, en), action, ...extra });
    const material = MATERIALS.map(([id, es, en]) =>
      item(
        'mat-' + id,
        es,
        en,
        () => {
          core.material = id;
          refresh();
        },
        { detail: id === core.material ? '✓' : '' }
      )
    );
    const tools = [
      item('draw', 'Trazar', 'Draw', () => selectMode('draw'), { primary: mode === 'draw' }),
      item('inspect', 'Examinar', 'Inspect', () => selectMode('inspect'), { primary: mode === 'inspect' }),
      item('hit', 'Golpear', 'Hit', () => selectMode('hit'), { primary: mode === 'hit' }),
      item('repair', 'Reparar', 'Repair', () => selectMode('repair'), { primary: mode === 'repair' }),
      item('undo', 'Deshacer', 'Undo', () => onUndo(), { disabled: !core.undoStack.length }),
      item('redo', 'Rehacer', 'Redo', () => onUndo(true), { disabled: !core.redoStack.length })
    ];
    const sceneItems = [
      item('demo', 'Ejemplo', 'Example', async () => {
        const ok = await confirm(say('¿Restaurar el ejemplo?', 'Restore example?'));
        if (!disposed && ok) {
          core.history();
          demo();
          cameraHome();
          changed();
        }
      }),
      item(
        'clear',
        'Limpiar',
        'Clear',
        async () => {
          const ok = await confirm(say('¿Vaciar el terreno?', 'Clear the terrain?'));
          if (!disposed && ok) {
            core.history();
            core.pieces = [];
            selected = null;
            library = false;
            changed();
          }
        },
        { danger: true }
      ),
      item('export', 'Guardar escena', 'Save scene', () => saveJSON('bastion_escena.json', snapshot())),
      item('import', 'Cargar escena', 'Load scene', async () => {
        try {
          const data = await loadJSON();
          if (disposed || data === null) return;
          const validated = validateScene(data);
          core.history();
          core.restore(validated);
          core.ensureAutomaticGates();
          selected = null;
          library = false;
          shadows(core.settings.shadows);
          restoreCamera(validated.camera);
          changed();
        } catch (e) {
          if (!disposed) note('Escena no válida: ' + e.message, 'Invalid scene: ' + e.message);
        }
      }),
      item(
        'atlas',
        'Atlas · 20 piezas',
        'Atlas · 20 pieces',
        () => {
          library = !library;
          selected = null;
          redraw();
          cameraHome();
          refresh();
        },
        { primary: library }
      ),
      item('top', 'Vista cenital', 'Top view', () => home([0, 44, 0.01], [0, 0, 0]))
    ];
    const opts = [
      item('impact', 'Daño por toque', 'Damage per hit', () => {}, {
        detail: String(core.settings.impact),
        value: (core.settings.impact - 5) / 95,
        adjust: (v) => {
          const value = Math.round((5 + clamp(v, 0, 1) * 95) / 5) * 5;
          if (value === core.settings.impact) return;
          core.history();
          core.settings.impact = value;
          changed();
        }
      }),
      ...['smooth', 'snap', 'shadows', 'labels', 'grid'].map((k) =>
        item(
          'setting-' + k,
          ...{
            smooth: ['Suavizar', 'Smooth'],
            snap: ['Conectar', 'Snap'],
            shadows: ['Sombras', 'Shadows'],
            labels: ['Vida', 'Health'],
            grid: ['Cuadrícula', 'Grid']
          }[k],
          () => {
            core.history();
            core.settings[k] = !core.settings[k];
            if (k === 'shadows') shadows(core.settings[k]);
            changed();
          },
          { detail: core.settings[k] ? '✓' : '—' }
        )
      )
    ];
    const resist = MATERIALS.map(([id, es, en]) =>
      item('hp-' + id, es, en, () => {}, {
        detail: String(core.settings.hp[id]),
        value: (core.settings.hp[id] - 25) / 4975,
        adjust: (v) => {
          const hp = clamp(Math.round((25 + clamp(v, 0, 1) * 4975) / 5) * 5, 25, 5000);
          if (hp === core.settings.hp[id]) return;
          core.history();
          core.settings.hp[id] = hp;
          for (const p of core.pieces)
            if (p.material === id) {
              const ratio = p.hp / p.maxHp;
              p.maxHp = hp * (p.kind === 'gate' ? 0.6 : 1);
              p.hp = p.maxHp * ratio;
            }
          changed();
        }
      })
    );
    resist.push(
      item('reset-settings', 'Restablecer', 'Reset', () => {
        core.history();
        core.settings = deep(DEFAULTS);
        for (const p of core.pieces) {
          const ratio = p.hp / p.maxHp;
          p.maxHp = core.settings.hp[p.material] * (p.kind === 'gate' ? 0.6 : 1);
          p.hp = p.maxHp * ratio;
        }
        shadows(true);
        changed();
      })
    );
    const inspect = chosen
      ? [
          item('health', 'Vida', 'Health', () => {}, {
            detail: Math.round((chosen.hp / chosen.maxHp) * 100) + '%',
            value: chosen.hp / chosen.maxHp,
            disabled: !!chosen.collapse,
            adjust: (v) => {
              if (chosen.collapse) return;
              core.history();
              chosen.hp = chosen.maxHp * clamp(v, 0, 1);
              if (chosen.hp / chosen.maxHp <= 0.2 && (chosen.hp > 0 || chosen.visual > 0))
                chosen.collapse = { elapsed: 0, fromHealth: chosen.hp / chosen.maxHp, fromVisual: chosen.visual };
              changed();
            }
          }),
          item(
            'inspect-hit',
            'Golpear',
            'Hit',
            () => {
              core.hit(chosen);
              changed();
            },
            { disabled: !!chosen.collapse || chosen.hp <= 0 }
          ),
          item(
            'inspect-repair',
            'Restaurar',
            'Restore',
            () => {
              core.repair(chosen, true);
              changed();
            },
            { disabled: !!chosen.collapse || chosen.hp >= chosen.maxHp }
          ),
          item(
            'delete',
            'Eliminar pieza',
            'Delete piece',
            () => {
              core.history();
              core.pieces = core.pieces.filter((p) => p !== chosen);
              selected = null;
              changed();
            },
            { danger: true }
          )
        ]
      : [item('none', 'Toca una pieza', 'Tap a piece', () => {}, { disabled: true })];
    return [
      { id: 'tools', label: say('Herramientas', 'Tools'), items: tools },
      { id: 'materials', label: say('Materiales', 'Materials'), items: material },
      { id: 'inspect', label: say('Pieza', 'Piece'), items: inspect },
      { id: 'scene', label: say('Escena', 'Scene'), items: sceneItems },
      { id: 'settings', label: say('Ajustes', 'Settings'), items: opts },
      { id: 'resistance', label: say('Resistencia', 'Resistance'), items: resist }
    ];
  }
  let restored = false,
    restoredCamera = null;
  try {
    for (const key of ['bastion.scene.v4', 'bastion.scene.v3', 'bastion.scene.v2', 'bastion.scene.v1']) {
      const raw = globalThis.localStorage?.getItem(key);
      if (raw) {
        const saved = validateScene(JSON.parse(raw));
        core.restore(saved);
        restoredCamera = saved.camera;
        restored = true;
        break;
      }
    }
  } catch {}
  if (!restored) demo();
  shadows(core.settings.shadows);
  restoreCamera(restoredCamera);
  redraw();
  return {
    pages,
    update(dt) {
      if (disposed) return;
      let active = false,
        finished = false;
      for (const p of core.pieces) {
        if (p.flash > 0.002) {
          p.flash *= Math.exp(-Math.max(0, dt) * 9);
          active = true;
        } else p.flash = 0;
        if (p.collapse) {
          core.advanceCollapse(p, Math.max(0, dt));
          active = true;
          finished ||= !p.collapse;
        } else {
          const target = p.hp / p.maxHp;
          if (Math.abs(target - p.visual) > 1e-5) {
            p.visual += (target - p.visual) * (1 - Math.exp(-Math.max(0, dt) * 8));
            if (Math.abs(target - p.visual) < 0.001) p.visual = target;
            active = true;
          }
        }
      }
      if (active) {
        redraw();
        saveClock += Math.max(0, dt);
        if (finished || saveClock >= 0.5) {
          persist();
          saveClock = 0;
        }
        refresh();
      } else
        for (const rec of records.values())
          if (rec.bar.visible) {
            rec.bar.quaternion.copy(camera.quaternion);
            rec.bar.quaternion.premultiply(rec.group.quaternion.clone().invert());
          }
    },
    tap(raycaster) {
      if (disposed) return;
      const p = pick(raycaster);
      if (library) {
        if (p) {
          const [material, state] = p.asset.split('_');
          const names = {
              intacto: ['Intacto', 'Intact'],
              puerta: ['Puerta', 'Gate'],
              danado: ['Dañado', 'Damaged'],
              destruido: ['Escombros', 'Rubble']
            },
            entry = MATERIALS.find((x) => x[0] === material);
          notify(say(entry[1], entry[2]) + ' · ' + say(...names[state]));
        }
        return;
      }
      if (mode === 'inspect') {
        selected = p?.id ?? null;
        redraw();
        refresh('inspect');
      } else if (mode === 'hit') {
        if (core.hit(p)) {
          selected = null;
          changed();
        }
      } else if (mode === 'repair') {
        if (core.repair(p)) {
          selected = p.id;
          changed('inspect');
        }
      }
    },
    dragStart(raycaster) {
      if (disposed || library || mode !== 'draw') return false;
      const p = groundPoint(raycaster);
      if (!p) return false;
      drag = { points: [p] };
      return true;
    },
    dragMove(raycaster) {
      if (!drag) return;
      const p = groundPoint(raycaster);
      if (p && dist(p, drag.points.at(-1)) > 0.12) {
        drag.points.push(p);
        showPreview();
      }
    },
    dragEnd(raycaster) {
      if (!drag) return;
      const p = groundPoint(raycaster);
      if (p && dist(p, drag.points.at(-1)) > 0.12) drag.points.push(p);
      const points = drag.points;
      drag = null;
      closePreview();
      if (points.length < 2 || (dist(points[0], points.at(-1)) < 0.15 && points.length < 3)) {
        const picked = pick(raycaster);
        if (picked) {
          selected = picked.id;
          refresh('inspect');
          return;
        }
        if (p && single(p)) changed();
      } else if (core.buildStroke(points)) {
        selected = null;
        changed();
      } else note('No se pudo construir', 'Could not build');
    },
    dragCancel() {
      drag = null;
      closePreview();
    },
    key(e) {
      if (e.repeat) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const p = core.pieces.find((x) => x.id === selected);
        if (p) {
          core.history();
          core.pieces = core.pieces.filter((x) => x !== p);
          selected = null;
          changed();
        }
      } else if (e.key.toLowerCase() === 'd') selectMode('draw');
      else if (e.key.toLowerCase() === 'i') selectMode('inspect');
      else if (e.key.toLowerCase() === 'g') selectMode('hit');
      else if (e.key.toLowerCase() === 'r') selectMode('repair');
    },
    dispose: close
  };
}
