import {buildMudWorkerResult, mudResultBuffers} from './mud-worker-result.js';
import {createMangroveBankDerivation} from '../../src/rendering/mangrove-bank-derivation.js';
import {createSpatialWorld} from '../../src/world/wild-engine/spatial-world.js';
import wasmUrl from '../../src/world/wild-engine/spatial-savanna.wasm?url';

let bankSampler;
async function getSampler() {
  bankSampler ??= (async () => {
    const response = await fetch(wasmUrl);
    if (!response.ok) throw Error(`Terrain WASM ${response.status}`);
    const module = await WebAssembly.compile(await response.arrayBuffer());
    return createMangroveBankDerivation(createSpatialWorld(module));
  })();
  return bankSampler;
}

self.onmessage = async ({data: {id, input, sentAt}}) => {
  try {
    const start = performance.now();
    const sampler = input.terrainState ? await getSampler() : null;
    const bank = sampler?.(input.terrainState,input.cx,input.cz);
    const waterBed = input.waterPositions ? sampler.waterBed(input.terrainState,input.cx,input.cz,input.waterPositions) : null;
    const result = buildMudWorkerResult(input);
    const buffers = mudResultBuffers(result);
    if (bank) buffers.push(bank.buffer);
    if (waterBed) buffers.push(waterBed.bytes.buffer);
    self.postMessage({id, result, bank, waterBed, elapsed: performance.now() - start, sentAt}, buffers);
  } catch (error) {
    self.postMessage({id, error: String(error.stack ?? error)});
  }
};
