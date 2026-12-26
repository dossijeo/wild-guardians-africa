import assert from 'node:assert/strict';
import {recordSolver} from './record-solver.mjs';
const events = [], tile = new Float32Array(2401), results = new Float64Array([2, 4, 5, 6]);
const s = recordSolver(
    {
      create: () => 99,
      tile: () => tile,
      clearBoxes: () => 1,
      box: () => 1,
      start: () => true,
      group: () => results,
      retains: () => 1,
      strike: () => true,
      reset: () => true,
      release: () => true
    },
    e => events.push(e));
const h = s.create('lion');
s.tile(h, -1, 2)[8] = 4;
s.clearBoxes(h);
tile[8] = 99;
const row = {
  id: 'animal-1',
  nested: {x: 1}
};
s.start(h, row, 1, 2);
row.nested.x = 7;
s.group([{handle: h}], 1, 2);
results[1] = 100;
s.retains(h, .2);
s.strike(h, row, 0, 2);
s.reset(h);
s.release(h);
assert.equal(events[1][4][8], 4);
assert.equal(events[3][2].nested.x, 1);
assert.equal(events[4][3][1], 4);
assert.deepEqual(
    events.map(x => x[0]),
    ['create', 'tile', 'clearBoxes', 'start', 'group', 'retains', 'strike', 'reset', 'release']);
assert.throws(() => s.reset(h));
console.log('recorder immutable event order PASS');
