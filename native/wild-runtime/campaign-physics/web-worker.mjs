import {openCampaign} from '../live-engine.mjs';
import selector from 'game/public/content/selector.json';
import {encodeFrame} from './frames.mjs';

// One dedicated worker per campaign. Commands are accepted serially, never
// driven by animation frames or by the presence of a GPU device.
const resources = new Set(['/content/destruction.json', '/content/worker-center-templates.json']);
const request = self.fetch.bind(self);
self.fetch = (input, options) =>
    request(resources.has(input) ? new URL('.' + input, self.location.href) : input, options);
// An optional one-shot publication for the WebGPU bring-up. Never transfer
// buffers owned by the spatial session or wait for a renderer acknowledgement.
let initial = null;
function observeInitialTerrain(state) {
  if (!initial) return null;
  const focus = state.structures.find(s => s.kind === 'center' && s.status === 'intact') ?? state.villages[0];
  const {x, z} = focus;
  Object.assign(initial, {x, z, biome: selector.biomes.findIndex(b => b.id === state.biome)});
  const cx = Math.round(x / 48), cz = Math.round(z / 48);
  initial.villages = state.villages.map(v => ({
    x: v.x, z: v.z,
    buildings: v.buildings.map(({key, x, z, yaw, radius}) => ({key, x, z, yaw, radius}))
  }));
  initial.seed = Number(state.seed) >>> 0;
  return (chunk, elapsed, field) => {
    if (!initial || Math.abs(chunk.cx - cx) > 2 || Math.abs(chunk.cz - cz) > 2) return;
    if (field) initial.field = field;
    const key = chunk.cx + ',' + chunk.cz;
    if (chunk.removed)
      initial.chunks.delete(key);
    else
      initial.chunks.set(key, chunk);
  };
}
function terrainSnapshot({x, z, biome, chunks, seed, field, villages}) {
  const grid = 49 * 49;
  const tiles = new Float32Array(chunks.size * (2 + grid * 4));
  // Copy the same coverage, wear and moisture samples as the desktop reader.
  // Never transfer a buffer owned by the spatial session.
  const maskBytes = 35 * 35 * 4, masks = new Uint8Array(chunks.size * maskBytes);
  let p = 0, m = 0;
  for (const {cx, cz, terrain, groundMask} of chunks.values()) {
    if (!(groundMask instanceof Uint8Array) || groundMask.length !== maskBytes) throw Error('Invalid terrain mask');
    masks.set(groundMask, m);
    m += maskBytes;
    const {positions, colors} = terrain;
    if (positions.length !== 3 * grid || colors.length !== 3 * grid) throw Error('Invalid terrain chunk');
    tiles[p++] = cx;
    tiles[p++] = cz;
    for (let i = 1; i < positions.length; i += 3) tiles[p++] = positions[i];
    tiles.set(colors, p);
    p += colors.length;
  }
  // Packed only for wet chunks, in tile order. Water vertices are local
  // to the spatial payload. Sample shore at half-metre spacing.
  let words = 0;
  for (const {water} of chunks.values()) {
    if (water.length % 9) throw Error('Incomplete water triangle');
    if (water.length) words += 2 + water.length + 97 * 97;
  }
  if (words > 4 * 1024 * 1024) throw Error('Water snapshot exceeds staging limit');
  const waterData = new Float32Array(words);
  const sample = biome === 2 ? field?.wetland : field?.shore;
  let at = 0, id = 0;
  for (const {cx, cz, water} of chunks.values()) {
    if (water.length) {
      waterData[at++] = id;
      waterData[at++] = water.length;
      waterData.set(water, at);
      at += water.length;
      for (let j = 0; j <= 96; j++)
        for (let i = 0; i <= 96; i++) waterData[at++] = sample(cx * 48 - 24 + i * .5, cz * 48 - 24 + j * .5);
    }
    ++id;
  }
  let count = 0;
  for (const {instances} of chunks.values())
    for (const group of instances) count += group.length;
  if (count > 65536) throw Error('Too many resident objects');
  const props = new Float32Array(count * 7);
  let pos = 0;
  for (const {instances} of chunks.values()) {
    for (const group of instances) {
      for (const item of group) {
        props[pos++] = item.x;
        props[pos++] = item.y;
        props[pos++] = item.z;
        props[pos++] = item.scale;
        props[pos++] = item.yaw;
        props[pos++] = item.radius;
        props[pos++] = item.slot;
      }
    }
  }
  return {x, z, biome, tiles, masks, waterData, seed, props, villages};
}
const session = openCampaign({
  observeInitialTerrain,
  randomUUID: () => crypto.randomUUID(),
  async loadSpatial() {
    // Minimal () -> v128 function returning i8x16.splat(0).
    const simd = WebAssembly.validate(Uint8Array.of(
      0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,8,1,6,0,65,0,253,15,11));
    const file = simd ? './spatial-simd.wasm' : './spatial-savanna.wasm';
    const response = await request(new URL(file, self.location.href));
    if (!response.ok) throw Error('Spatial module unavailable (' + response.status + ')');
    return WebAssembly.compile(await response.arrayBuffer());
  },
});
let running = false, closed = false;
self.onmessage = async ({data}) => {
  if (closed) return;
  if (running) {
    self.postMessage({id: data?.id, error: 'Campaign command pending'});
    return;
  }
  running = true;
  try {
    if (!Number.isSafeInteger(data?.id) || data.id < 1 || typeof data.command?.action !== 'string')
      throw Error('Invalid campaign request');
    const {id, command} = data;
    if (command.action === 'close') {
      closed = true;
      await session.close();
      self.postMessage({id, closed: true});
      self.close();
      return;
    }
    const input = command.action === 'start' ?
        {...command, nativeAnimals: 1, traceImpact: 1, impactMetadataOnly: 1} :
        command;
    if (data.initialTerrain === true && command.action === 'start') initial = {chunks: new Map()};
    const frame = encodeFrame(await session.submit(input));
    let ground, terrainError;
    if (initial) {
      try {
        ground = terrainSnapshot(initial);
      } catch (error) {
        terrainError = String(error.message);
      }
    }
    self.postMessage(
        {id, frame, ground, terrainError},
        ground ? [frame, ground.tiles.buffer, ground.masks.buffer, ground.waterData.buffer, ground.props.buffer] : [frame]);
  } catch (error) {
    self.postMessage({id: data?.id, error: String(error?.message ?? error).slice(0, 512)});
    if (!closed) await session.close();
    closed = true;
    self.close();
  } finally {
    initial = null;
    running = false;
  }
};
