import {biomes, cultures} from './site-ids.mjs';
export async function freshSite(biome, culture, village, signal) {
  if (!Number.isInteger(biome) || biome < 0 || biome >= biomes.length || !Number.isInteger(culture) ||
      culture < 0 || culture >= cultures.length || typeof village !== 'boolean')
    throw TypeError('Invalid site selection');
  const response =
      await fetch(new URL(`./site-${village ? 1 : 0}-${biome}-${culture}.json`, import.meta.url), {signal});
  if (!response.ok) throw Error('Site unavailable: ' + response.status);
  const state = await response.json();
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (!state || typeof state !== 'object' || Array.isArray(state) || state.saveVersion !== 1 ||
      state.elapsed !== 0 || state.day !== 1 || state.initialPreparation !== true ||
      state.workerNativeAuthorityCheckpoint || state.biome !== biomes[biome] ||
      state.culture !== cultures[culture])
    throw Error('Invalid fresh site');
  const now = Date.now();
  state.slotId = crypto.randomUUID();
  state.savedAt = now;
  if (!village) {
    state.seed = String(now);
    state.rng = (now >>> 0) || 918271;
  }
  return JSON.stringify(state);
}
