import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import path from 'node:path';
import {openActorModel} from './actor-model.mjs';
import {createActorView} from './actor-view.mjs';

// Real WGA files and the same pose configuration used by the host are required.
export function checkView(dir, config) {
  assert.ok(path.isAbsolute(dir), 'absolute world/actors directory required');
  const workerId = Object.keys(config.workers).find((id) => existsSync(path.join(dir, id + '.wga')));
  const species = Object.keys(config.animals).find((id) => existsSync(path.join(dir, id + '.wga')));
  assert.ok(workerId && species, 'real worker and beast models required');
  const worker = openActorModel(readFileSync(path.join(dir, workerId + '.wga')));
  const beast = openActorModel(readFileSync(path.join(dir, species + '.wga')));
  assert.equal(worker.id, workerId);
  assert.equal(beast.id, species);
  assert.ok(worker.clips.has('Walk_Skip') && beast.clips.has('Running'));
  const view = createActorView(config);
  view.install(worker);
  view.install(beast);
  const a = {
    id: 'qa-worker-a',
    profile: workerId,
    status: 'walking',
    x: 3,
    z: 4,
    heading: 0.25,
    walkPhase: 0,
  };
  const b = {
    id: 'qa-worker-b',
    profile: workerId,
    status: 'arriving',
    x: 7,
    z: 8,
    heading: 0.75,
    walkPhase: 0.35,
  };
  const animal = {id: 'qa-beast', species, status: 'entering', x: 11, z: 12, heading: 1, motionPhase: 0.2};
  const state = {elapsed: 1, tasks: [], workers: [a, b], raid: {animals: [animal]}};
  const before = JSON.stringify(state);
  const result = view.frame(state, {});
  assert.deepEqual(result.pending, []);
  assert.equal(result.draws.length, 3);
  const draw = (id) => result.draws.find((d) => d.id === id);
  const wa = draw(a.id),
    wb = draw(b.id),
    ba = draw(animal.id);
  assert.ok(wa && wb && ba);
  assert.equal(wa.model, worker);
  assert.equal(wb.model, worker);
  assert.equal(ba.model, beast);
  assert.equal(wa.clip, worker.clips.get('Walk_Skip'));
  assert.equal(wb.clip, wa.clip);
  assert.equal(ba.clip, beast.clips.get('Running'));
  assert.equal(wa.x, a.x);
  assert.equal(wa.z, a.z);
  assert.equal(wa.yaw, a.heading);
  assert.equal(ba.x, animal.x);
  assert.equal(ba.z, animal.z);
  assert.equal(ba.yaw, animal.heading);
  assert.ok(wa.palette instanceof Float32Array && wb.palette instanceof Float32Array);
  assert.notEqual(wa.palette, wb.palette, 'workers cannot share mutable palette');
  assert.ok(
    wa.palette.some((v, i) => Math.abs(v - wb.palette[i]) > 1e-6),
    'real walking phases must differ',
  );
  assert.equal(wa.tool, null);
  assert.equal(wb.tool, null);
  assert.equal(JSON.stringify(state), before, 'frame must not mutate state');
  const home = {
    ...state,
    workers: [
      {...a, status: 'home'},
      {...b, status: 'gone'},
    ],
    raid: {animals: []},
  };
  const gone = view.frame(home, {});
  assert.equal(gone.draws.length, 0);
  assert.equal(gone.pending.length, 0);
  const arrived = view.frame(state, {});
  assert.equal(arrived.draws.length, 3, 'returning actors are drawn again');
  view.release(workerId);
  const absent = view.frame(state, {});
  assert.ok(!absent.draws.some((d) => d.id === a.id || d.id === b.id));
  for (const id of [a.id, b.id])
    assert.ok(absent.pending.some((p) => p.actorId === id && p.reason === 'model'));
  assert.ok(absent.draws.some((d) => d.id === animal.id));
  view.install(worker);
  assert.equal(view.frame(state, {}).draws.length, 3);
  // Active impact with no registered rig must remain pending, never animate a substitute.
  const reply = {physicsPoses: [{active: true, actorId: animal.id}]},
    replyBefore = JSON.stringify(reply);
  const blocked = view.frame(state, reply);
  assert.ok(blocked.pending.some((p) => p.actorId === animal.id && p.species === species));
  assert.ok(!blocked.draws.some((d) => d.id === animal.id), 'missing physical rig cannot fall back');
  assert.equal(blocked.draws.filter((d) => d.id === a.id || d.id === b.id).length, 2);
  assert.equal(JSON.stringify(state), before);
  assert.equal(JSON.stringify(reply), replyBefore);
  return {worker: workerId, species, draws: result.draws.length, pendingPhysical: true};
}
