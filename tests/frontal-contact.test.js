import test from 'node:test';
import assert from 'node:assert/strict';
import * as Game from '../src/simulation/game.js';
import { updateWorkerEncounters } from '../src/simulation/encounters.js';
import { observeTaskChanges } from '../src/simulation/tasks.js';
import { LOCOMOTION } from '../src/simulation/locomotion-calibration.js';
const nav = { walkable: () => true };
function fixture(z = 1) {
  const state = Game.newGame({ seed: 712, slotId: 'frontal' });
  state.pauses = []; state.rng = 1;
  state.people = [{id:'person-1', profile:'olderMale', recoveryUntil:0}];
  const path = [{x: 2, z: 3}];
  const worker = {id:'worker-1', personId:'person-1', profile:'olderMale', x:0, z,
    hits:0, status:'fleeing', incapacitated:false, path, heading:0.7};
  const animal = {id:'animal-1', species:'warthog', x:0, z:0, radius:.45,
    heading:0, hitsRemaining:4, status:'walking'};
  state.workers=[worker]; state.raid={id:'raid',animals:[animal],encounters:[],reservations:{}};
  return {state, worker, animal, path};
}
test('frontal ranged hit preserves path, causes one damage and no fall or duplicate', () => {
  const {state,worker,animal,path}=fixture(); const changes=[];
  const stop=observeTaskChanges(state,e=>changes.push(e));
  updateWorkerEncounters(state,nav);
  assert.equal(worker.hits,1); assert.equal(animal.hitsRemaining,3);
  assert.equal(worker.path,path); assert.equal(worker.fallRemaining,undefined);
  assert.equal(state.events.at(-1).collision,false);
  assert.equal(changes.filter(e=>e.type==='worker').length,0);
  for(let i=0;i<20;i++) updateWorkerEncounters(state,nav);
  assert.equal(worker.hits,1); assert.equal(animal.hitsRemaining,3);
  assert.equal(state.events.filter(e=>e.type==='WorkerHit').length,1); stop();
});
test('second eligible hit after separation incapacitates exactly once', () => {
  const {state,worker,animal}=fixture(); updateWorkerEncounters(state,nav);
  worker.z=5; updateWorkerEncounters(state,nav); worker.z=1; state.rng=1;
  updateWorkerEncounters(state,nav);
  assert.equal(worker.hits,2); assert.equal(worker.incapacitated,true);
  assert.equal(worker.status,'incapacitated'); assert.equal(worker.path,null);
  assert.equal(animal.hitsRemaining,2);
  assert.equal(state.events.filter(e=>e.type==='WorkerIncapacitated').length,1);
  for(let i=0;i<20;i++) updateWorkerEncounters(state,nav);
  assert.equal(animal.hitsRemaining,2);
});
test('physical overlap still pushes, interrupts path, falls and notifies', () => {
  const {state,worker,animal}=fixture(.1); const changes=[];
  const stop=observeTaskChanges(state,e=>changes.push(e));
  updateWorkerEncounters(state,nav); stop();
  assert.equal(worker.hits,1); assert.equal(animal.hitsRemaining,3);
  assert.equal(worker.path,null);
  assert.equal(worker.fallRemaining,LOCOMOTION.sources.find(s=>s.profile===worker.profile).fallSeconds);
  const event=state.events.at(-1); assert.equal(event.collision,true);
  assert.ok(event.pushed>=1.5 && event.pushed<=2);
  assert.ok(changes.some(e=>e.type==='worker'&&e.worker.x===worker.x&&e.worker.z===worker.z));
});
