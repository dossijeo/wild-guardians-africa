// Offline WGM2 exporter; no Three or runtime Node dependency.
import {readFileSync, writeFileSync, mkdirSync, realpathSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {createRequire} from 'node:module';
import {openPhysicsAsset} from '../actors/index.mjs';

if (process.argv.length !== 4) throw Error('Usage: node export-motion.mjs <web-root> <output-dir>');
const root = realpathSync(process.argv[2]),
  out = resolve(process.argv[3]),
  requireRoot = createRequire(join(root, 'package.json'));
const decoder = requireRoot('meshoptimizer/decoder.cjs');
const MAX = 32 * 1024 * 1024;
class Writer {
  constructor() {
    this.buffer = Buffer.allocUnsafe(65536);
    this.size = 0;
  }
  space(n) {
    const start = this.size,
      end = start + n;
    if (end > MAX) throw Error('WGM2 exceeds 32 MiB');
    if (end > this.buffer.length) {
      const next = Buffer.allocUnsafe(Math.min(MAX, Math.max(end, this.buffer.length * 2)));
      this.buffer.copy(next, 0, 0, start);
      this.buffer = next;
    }
    this.size = end;
    return start;
  }
  add(b) {
    const offset = this.space(b.length);
    b.copy(this.buffer, offset);
  }
  u32(v) {
    if (!Number.isSafeInteger(v)) throw Error('Invalid u32');
    const offset = this.space(4);
    this.buffer.writeUInt32LE(v, offset);
  }
  i32(v) {
    if (!Number.isSafeInteger(v)) throw Error('Invalid i32');
    const offset = this.space(4);
    this.buffer.writeInt32LE(v, offset);
  }
  f32(v) {
    if (!Number.isFinite(Math.fround(v))) throw Error('Invalid f32');
    const offset = this.space(4);
    this.buffer.writeFloatLE(v, offset);
  }
  f64(v) {
    if (!Number.isFinite(v)) throw Error('Invalid f64');
    const offset = this.space(8);
    this.buffer.writeDoubleLE(v, offset);
  }
  str(v) {
    if (typeof v !== 'string' || v.includes('\0')) throw Error('Invalid string');
    const b = Buffer.from(v, 'utf8');
    if (b.length > 256) throw Error('String too long');
    this.u32(b.length);
    this.add(b);
  }
  finish() {
    return this.buffer.subarray(0, this.size);
  }
}
mkdirSync(out, {recursive: true});
for (const species of ['warthog', 'hyena', 'buffalo', 'lion', 'rhino']) {
  const bytes = readFileSync(join(root, 'public/content/character-preview', species, 'preview.glb'));
  const asset = await openPhysicsAsset(bytes, decoder),
    {nodes, order, skins} = asset.skeleton;
  if (
    !Array.isArray(order) ||
    order.length < 1 ||
    order.length > 4096 ||
    !Array.isArray(skins) ||
    !skins[0] ||
    skins[0].joints.length < 1 ||
    skins[0].joints.length > 1024 ||
    asset.clips.length < 1 ||
    asset.clips.length > 128
  )
    throw Error('Invalid asset dimensions: ' + species);
  const nodeMap = new Map(order.map((id, i) => [id, i]));
  if (nodeMap.size !== order.length) throw Error('Duplicate node');
  const jointSet = new Set(skins.flatMap((s) => s.joints)),
    bones = order.filter((id) => jointSet.has(id)),
    boneMap = new Map(bones.map((id, i) => [id, i])),
    seenBones = new Set(),
    seenClips = new Set(),
    writer = new Writer();
  writer.add(Buffer.from('WGM2'));
  writer.u32(0);
  writer.u32(order.length);
  writer.u32(skins[0].joints.length);
  writer.u32(asset.clips.length);
  writer.str(species);
  for (let i = 0; i < order.length; i++) {
    const id = order[i],
      n = nodes[id];
    if (!n || !n.local || n.local.length !== 16) throw Error('Invalid node');
    const parent = n.parent < 0 ? -1 : nodeMap.get(n.parent);
    if (parent === undefined || parent >= i) throw Error('Node parent order');
    const isBone = jointSet.has(id);
    if (isBone) {
      if (typeof n.name !== 'string' || !n.name || seenBones.has(n.name) || !n.rest || n.rest.length !== 10)
        throw Error('Invalid bone identity');
      seenBones.add(n.name);
    }
    writer.i32(parent);
    writer.u32(isBone ? 1 : 0);
    writer.str(n.name ?? '');
    for (const v of n.local) writer.f64(v);
    if (isBone) for (const v of n.rest) writer.f64(v);
  }
  const skin = skins[0];
  if (!skin.inverseBindMatrices || skin.inverseBindMatrices.length !== skin.joints.length * 16)
    throw Error('Invalid inverse binds');
  for (let i = 0; i < skin.joints.length; i++) {
    const node = nodeMap.get(skin.joints[i]);
    if (node === undefined) throw Error('Joint outside scene');
    writer.u32(node);
    for (let k = 0; k < 16; k++) writer.f64(skin.inverseBindMatrices[i * 16 + k]);
  }
  for (const clip of asset.clips) {
    if (
      typeof clip.name !== 'string' ||
      !clip.name ||
      seenClips.has(clip.name) ||
      !Array.isArray(clip.tracks)
    )
      throw Error('Invalid clip');
    seenClips.add(clip.name);
    writer.str(clip.name);
    writer.u32(clip.tracks.length);
    for (const track of clip.tracks) {
      const bone = boneMap.get(track.node),
        channel = {translation: 0, rotation: 1, scale: 2}[track.path];
      if (
        bone === undefined ||
        channel === undefined ||
        typeof track.step !== 'boolean' ||
        !track.times?.length ||
        track.values?.length !== track.times.length * (channel === 1 ? 4 : 3)
      )
        throw Error('Invalid track');
      writer.u32(bone);
      writer.u32(channel);
      writer.u32(track.step ? 1 : 0);
      writer.u32(track.times.length);
      let prev = -1;
      for (const t of track.times) {
        if (!Number.isFinite(t) || t < 0 || t <= prev) throw Error('Invalid time');
        writer.f32(t);
        prev = t;
      }
      for (const v of track.values) writer.f32(v);
    }
  }
  const result = writer.finish();
  result.writeUInt32LE(result.length, 4);
  writeFileSync(join(out, species + '.wgm2'), result);
  console.log(species, result.length);
}
