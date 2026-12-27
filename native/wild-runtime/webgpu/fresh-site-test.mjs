import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const build = pathToFileURL(path.resolve(process.env.WILD_GRAPHICS_DIR) + path.sep);
const {freshSite} = await import(new URL('fresh-site.mjs', build));
const {biomes, cultures} = await import(new URL('site-ids.mjs', build));
let calls = 0;
globalThis.fetch = async (url, {signal} = {}) => {
  calls++;
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  return {
    ok: true, json: async () => JSON.parse(await fs.readFile(fileURLToPath(url), 'utf8'))
  }
};
test('all 60 real sites and initial state', async () => {
  for (let v = 0; v < 2; v++)
    for (let b = 0; b < 6; b++)
      for (let c = 0; c < 5; c++) {
        const src = JSON.parse(await fs.readFile(new URL(`./site-${v}-${b}-${c}.json`, build), 'utf8'));
        const value = JSON.parse(await freshSite(b, c, !!v));
        assert.equal(value.biome, biomes[b]);
        assert.equal(value.culture, cultures[c]);
        assert.match(value.slotId, /^[0-9a-f-]{36}$/);
        assert(Number.isSafeInteger(value.savedAt));
        if (v) {
          assert.equal(value.seed, src.seed);
          assert.equal(value.rng, src.rng)
        } else {
          assert.equal(value.seed, String(value.savedAt));
          assert.equal(value.rng, (value.savedAt >>> 0) || 918271)
        }
        delete value.slotId;
        delete value.savedAt;
        delete src.slotId;
        delete src.savedAt;
        if (!v) {
          delete value.seed;
          delete value.rng;
          delete src.seed;
          delete src.rng
        }
        assert.deepEqual(value, src)
      }
  assert.equal(calls, 60)
});
test('invalid inputs, wrong identity, HTTP and abort', async () => {
  await assert.rejects(freshSite(-1, 0, false), /selection/);
  await assert.rejects(freshSite(0, 0, 1), /selection/);
  const old = fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () =>
        ({saveVersion: 1, elapsed: 0, day: 1, initialPreparation: true, biome: 'wrong', culture: cultures[0]})
  });
  await assert.rejects(freshSite(0, 0, false), /fresh site/);
  globalThis.fetch = async () => ({ok: false, status: 404});
  await assert.rejects(freshSite(0, 0, true), /404/);
  globalThis.fetch = old;
  let c = new AbortController();
  c.abort();
  await assert.rejects(freshSite(0, 0, true, c.signal), e => e.name === 'AbortError')
});
