import assert from 'node:assert/strict';
import {createWasmSolver} from './wasm-solver.mjs';
let calls = 0;
const m = {
  HEAPU8: new Uint8Array(4096),
  _wg_input: () => 128,
  _wg_start: (h, n, s, t) => {
    calls++;
    return n > 0 && s <= t
  },
  _wg_strike: () => 1,
  _wg_group_input: () => 32,
  _wg_step_group: (count) => {
    const prior = m.HEAPU8;
    m.HEAPU8 = new Uint8Array(8192);
    m.HEAPU8.set(prior);
    const v = new DataView(m.HEAPU8.buffer);
    for (let i = 0; i < count; i++) {
      v.setFloat64(512 + i * 32, 2, true);
      v.setFloat64(520 + i * 32, i + 10, true);
      v.setFloat64(528 + i * 32, 3, true);
      v.setFloat64(536 + i * 32, 4, true);
    }
    return 512;
  },
  _wg_pair_stats: () => 1024
};
const s = createWasmSolver(m);
assert(s.start(1, {id: 'animal-1'}, 1, 2));
assert.equal(calls, 1);
assert(s.strike(1, {x: 1}, 0, 2));
const r = s.group([{handle: 7}, {handle: 8}], 2, 2);
assert.deepEqual(Array.from(r.slice(0, 8)), [2, 10, 3, 4, 2, 11, 3, 4]);
assert.equal(new DataView(m.HEAPU8.buffer).getUint32(32, true), 7);
assert.throws(() => s.group([{handle: 0}], 1, 2));
assert.throws(() => s.group([], 129, 1));
assert.throws(() => s.start(1, {}, 3, 2));
m._wg_step_group = () => 0;
assert.throws(() => s.group([{handle: 1}], 1, 2));
assert.throws(() => s.start(1, {text: 'x'.repeat(8192)}, 1, 2), RangeError);
m._wg_input = () => 8191;
assert.throws(() => s.start(1, {large: true}, 1, 2));
console.log('solver growth/batches/rejection PASS');
