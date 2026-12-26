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
  return chunk => {
    if (!initial || Math.abs(chunk.cx - cx) > 2 || Math.abs(chunk.cz - cz) > 2) return;
    const key = chunk.cx + ',' + chunk.cz;
    if (chunk.removed)
      initial.chunks.delete(key);
    else
      initial.chunks.set(key, chunk);
  };
}
function terrainSnapshot({x, z, biome, chunks}) {
  const grid = 49 * 49;
  const tiles = new Float32Array(chunks.size * (2 + grid * 4));
  let p = 0;
  for (const {cx, cz, terrain} of chunks.values()) {
    const {positions, colors} = terrain;
    if (positions.length !== 3 * grid || colors.length !== 3 * grid) throw Error('Invalid terrain chunk');
    tiles[p++] = cx;
    tiles[p++] = cz;
    for (let i = 1; i < positions.length; i += 3) tiles[p++] = positions[i];
    tiles.set(colors, p);
    p += colors.length;
  }
  return {x, z, biome, tiles};
}
const session = openCampaign({
  observeInitialTerrain,
  randomUUID: () => crypto.randomUUID(),
  async loadSpatial() {
    const response = await request(new URL('./spatial-savanna.wasm', self.location.href));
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
    self.postMessage({id, frame, ground, terrainError}, ground ? [frame, ground.tiles.buffer] : [frame]);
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
