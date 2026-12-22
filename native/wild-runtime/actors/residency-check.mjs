import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createActorView, createActorResidency, openActorModel} from './index.mjs';

export async function checkResidency(dir, config) {
  const calls = [],
    freed = [];
  const turn = () => new Promise((resolve) => setImmediate(resolve));
  const view = createActorView(config);
  const owner = createActorResidency(
    view,
    (id, {signal}) =>
      new Promise((resolve, reject) => {
        calls.push({id, signal, resolve, reject});
      }),
  );
  const worker = openActorModel(readFileSync(join(dir, 'youngMale.wga')));
  const animal = openActorModel(readFileSync(join(dir, 'lion.wga')));
  const packet = (model, key) => ({model, dispose: () => freed.push(key)});
  const state = {
    tasks: [],
    elapsed: 0.1,
    workers: [{id: 'one', profile: worker.id, status: 'walking', x: 0, z: 0}],
    raid: {
      animals: [
        {id: 'two', species: animal.id, status: 'entering', x: 8, z: 0},
        {id: 'three', species: animal.id, status: 'entering', x: 9, z: 0},
      ],
    },
  };
  for (let i = 0; i < 3; i++) {
    const result = owner.frame(state);
    assert.equal(result.draws.length, 0);
    assert.equal(result.pending.length, 3);
    assert(result.pending.every((p) => p.status === 'loading'));
  }
  await turn();
  assert.deepEqual(
    calls.map((c) => c.id),
    [worker.id, animal.id],
  );
  calls[0].resolve(packet(worker, 'worker'));
  await turn();
  const first = owner.frame(state).draws[0].palette.slice();
  state.elapsed += 0.3;
  const active = owner.frame(state);
  assert.equal(active.draws.length, 1);
  assert.notDeepEqual(first, active.draws[0].palette);
  assert.equal(active.pending.length, 2);
  assert(owner.release(animal.id));
  assert(calls[1].signal.aborted);
  owner.frame(state);
  await turn();
  calls[2].reject(Error('interrupted read'));
  await turn();
  assert(owner.frame(state).pending.every((p) => p.status === 'failed' && p.error === 'interrupted read'));
  await turn();
  assert.equal(calls.length, 3);
  assert(owner.retry(animal.id));
  assert(!owner.retry(animal.id));
  await turn();
  state.raid.animals[0].x = 16;
  state.raid.animals[1].status = 'gone';
  calls[3].resolve(packet(animal, 'current'));
  await turn();
  const ready = owner.frame(state);
  assert.equal(ready.draws.length, 2);
  assert.equal(ready.draws[1].x, 16);
  calls[1].resolve(packet(animal, 'late'));
  await turn();
  assert.deepEqual(freed, ['late']);
  assert.equal(owner.frame(state).draws.length, 2);
  owner.release(animal.id);
  owner.frame(state);
  await turn();
  owner.dispose();
  owner.dispose();
  assert(calls[4].signal.aborted);
  calls[4].resolve(packet(animal, 'after close'));
  await turn();
  assert.deepEqual(freed, ['late', 'current', 'worker', 'after close']);
  assert.throws(() => owner.frame(state));
  assert.equal(view.frame(state).draws.length, 0);
  return {requests: calls.length, released: freed.length};
}
