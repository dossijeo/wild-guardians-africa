import {multiply} from './actor-rig.mjs';
import {createPhysicsPalette} from './physics-palette.mjs';
import {samplePhysicsPoint} from './physics-points.mjs';
import {
  readRotation,
  multiplyRotation,
  blendRotation,
  setRotation,
  inversePoint,
} from './physics-body-math.mjs';

export function createRecoverySurface(prepared, surface) {
  const asset = prepared?.asset,
    sk = asset?.skeleton,
    nodes = sk?.nodes;
  if (
    !Array.isArray(nodes) ||
    !Array.isArray(sk.order) ||
    !Array.isArray(asset.meshes) ||
    !Array.isArray(prepared.samples) ||
    prepared.samples.length !== asset.meshes.length ||
    typeof surface !== 'function'
  )
    throw new TypeError('Invalid recovery surface');
  const joints = new Set(sk.skins.flatMap((s) => s.joints));
  let hip = -1;
  for (const id of sk.order)
    if (joints.has(id) && nodes[id].name.replace(/^mixamorig[:_]?/, '') === 'Hips') hip = id;
  if (hip < 0) throw new Error('Recovery skeleton lacks Hips');
  const palette = createPhysicsPalette(asset),
    root = new Float64Array(16),
    pointBuffer = new Float64Array(3);
  const q = new Float64Array(4),
    identity = new Float64Array([0, 0, 0, 1]);
  const a = new Float64Array(4),
    b = new Float64Array(4),
    c = new Float64Array(4);
  const ctx = {
    hip,
    frame: null,
    surface,
    bind,
    refresh,
    refreshWorld,
    refreshPalette,
    point,
    clearance,
    lift,
    rotate,
  };
  function bind(frame, modelRoot) {
    if (
      !frame ||
      !Array.isArray(frame.local) ||
      !Array.isArray(frame.world) ||
      !Array.isArray(frame.palettes) ||
      frame.local.length !== nodes.length ||
      frame.world.length !== nodes.length ||
      frame.palettes.length !== palette.palettes.length ||
      !(modelRoot instanceof Float64Array) ||
      modelRoot.length !== 16
    )
      throw new TypeError('Invalid recovery frame');
    for (let i = 0; i < 16; i++) if (!Number.isFinite(modelRoot[i])) throw new RangeError('Invalid root');
    for (let i = 0; i < nodes.length; i++)
      if (
        !(frame.local[i] instanceof Float64Array) ||
        frame.local[i].length !== 16 ||
        !(frame.world[i] instanceof Float64Array) ||
        frame.world[i].length !== 16
      )
        throw new TypeError('Invalid recovery matrices');
    for (let i = 0; i < frame.palettes.length; i++)
      if (
        !(frame.palettes[i] instanceof Float64Array) ||
        frame.palettes[i].length !== palette.palettes[i].length
      )
        throw new TypeError('Invalid recovery palette');
    root.set(modelRoot);
    ctx.frame = frame;
  }
  // During inverse kinematics only descendants of the edited joint need new
  // world transforms. Defer skin matrices until a contact sample needs them.
  const dirty = new Uint8Array(nodes.length);
  function refreshWorld(start = -1) {
    const f = ctx.frame;
    if (!f) throw new Error('Recovery frame not bound');
    for (let i = 0; i < sk.order.length; i++) {
      const id = sk.order[i],
        parent = nodes[id].parent;
      if (start >= 0) {
        dirty[id] = id === start || (parent >= 0 && dirty[parent]) ? 1 : 0;
        if (!dirty[id]) continue;
      }
      multiply(f.world[id], parent < 0 ? root : f.world[parent], f.local[id]);
    }
  }
  function refresh() {
    refreshWorld();
    refreshPalette();
  }
  function refreshPalette() {
    const f = ctx.frame;
    const values = palette.update(f.world);
    for (let i = 0; i < values.length; i++) if (f.palettes[i] !== values[i]) f.palettes[i].set(values[i]);
  }
  function point(meshIndex, vertex, out) {
    const mesh = asset.meshes[meshIndex];
    if (!ctx.frame || !mesh) throw new RangeError('Invalid recovery mesh');
    return samplePhysicsPoint(mesh, ctx.frame.palettes[mesh.skin], vertex, out);
  }
  function clearance(excluded = null) {
    let min = Infinity;
    for (let m = 0; m < prepared.samples.length; m++) {
      const samples = prepared.samples[m];
      for (let i = 0; i < samples.length; i++) {
        const v = samples[i];
        if (excluded?.[m]?.has(v)) continue;
        point(m, v, pointBuffer);
        min = Math.min(min, pointBuffer[1] - surface(pointBuffer[0], pointBuffer[2]));
      }
    }
    return min;
  }
  function lift(dy) {
    if (!Number.isFinite(dy) || !ctx.frame) throw new TypeError('Invalid recovery lift');
    const f = ctx.frame,
      m = f.world[hip],
      parent = nodes[hip].parent;
    inversePoint(parent < 0 ? root : f.world[parent], m[12], m[13] + dy, m[14], pointBuffer);
    f.local[hip][12] = pointBuffer[0];
    f.local[hip][13] = pointBuffer[1];
    f.local[hip][14] = pointBuffer[2];
    refresh();
  }
  function rotate(id, from, to, weight, maxAngle, updateSkin = true) {
    if (
      !ctx.frame ||
      !Number.isInteger(id) ||
      id < 0 ||
      id >= nodes.length ||
      !from ||
      !to ||
      !Number.isFinite(weight) ||
      weight < 0 ||
      weight > 1 ||
      !Number.isFinite(maxAngle) ||
      maxAngle < 0
    )
      throw new TypeError('Invalid recovery rotation');
    const fx = from[0],
      fy = from[1],
      fz = from[2],
      tx = to[0],
      ty = to[1],
      tz = to[2];
    if (![fx, fy, fz, tx, ty, tz].every(Number.isFinite)) throw new TypeError('Invalid rotation vectors');
    let w = 1 + fx * tx + fy * ty + fz * tz;
    if (w < 1e-8) {
      w = 0;
      if (Math.abs(fx) > Math.abs(fz)) {
        q[0] = -fy;
        q[1] = fx;
        q[2] = 0;
      } else {
        q[0] = 0;
        q[1] = -fz;
        q[2] = fy;
      }
    } else {
      q[0] = fy * tz - fz * ty;
      q[1] = fz * tx - fx * tz;
      q[2] = fx * ty - fy * tx;
    }
    q[3] = w;
    const n = Math.hypot(q[0], q[1], q[2], q[3]);
    if (!n) throw new RangeError('Invalid rotation vectors');
    for (let i = 0; i < 4; i++) q[i] /= n;
    const angle = 2 * Math.acos(Math.min(1, Math.abs(q[3]))),
      t = weight * Math.min(1, maxAngle / Math.max(angle, 1e-6));
    blendRotation(identity, q, t, a);
    const f = ctx.frame,
      parent = nodes[id].parent;
    readRotation(f.world[id], b);
    multiplyRotation(a, b, c);
    readRotation(parent < 0 ? root : f.world[parent], b);
    b[0] = -b[0];
    b[1] = -b[1];
    b[2] = -b[2];
    multiplyRotation(b, c, a);
    setRotation(f.local[id], a);
    refreshWorld(id);
    if (updateSkin) refreshPalette();
  }
  return ctx;
}
