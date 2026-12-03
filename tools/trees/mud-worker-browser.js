import {mudPatchGeometry} from '../../src/rendering/mud-patches.js';
import {mudSnapshotField} from './mud-worker-input.js';
import {createMangroveBankDerivation} from '../../src/rendering/mangrove-bank-derivation.js';
import {createSpatialWorld} from '../../src/world/wild-engine/spatial-world.js';
import wasmUrl from '../../src/world/wild-engine/spatial-savanna.wasm?url';

let bankSampler;
async function deriveBank(input) {
  bankSampler ??= (async () => {
    const response = await fetch(wasmUrl);
    if (!response.ok) throw Error(`Terrain WASM ${response.status}`);
    const module = await WebAssembly.compile(await response.arrayBuffer());
    return createMangroveBankDerivation(createSpatialWorld(module));
  })();
  const derive = await bankSampler;
  return derive(input.terrainState, input.cx, input.cz);
}

self.onmessage = async ({data: {id, input, sentAt}}) => {
  let geometry;
  try {
    const start = performance.now();
    const bank = input.terrainState ? await deriveBank(input) : null;
    geometry = mudPatchGeometry(mudSnapshotField(input), input.cx, input.cz, input.scale);
    const result = geometry ? {
      position: geometry.attributes.position.array,
      normal: geometry.attributes.normal.array,
      uv: geometry.attributes.uv.array,
      userData: geometry.userData
    } : null;
    const buffers = result ? [result.position.buffer, result.normal.buffer, result.uv.buffer] : [];
    if (bank) buffers.push(bank.buffer);
    self.postMessage({id, result, bank, elapsed: performance.now() - start, sentAt}, buffers);
  } catch (error) {
    self.postMessage({id, error: String(error.stack ?? error)});
  } finally {
    geometry?.dispose();
  }
};
