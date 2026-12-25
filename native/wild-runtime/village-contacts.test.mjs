import test from 'node:test';
import assert from 'node:assert/strict';
import {VillageContacts} from './village-contacts.mjs';

test('a dropped crate lands once at the confirmed point; old contacts expire or reset on load', () => {
  const v = new VillageContacts();
  const state = {elapsed:10, workers:[]};
  v.update(state, {}, [{type:'CrateDropped', presentation:{x:4,z:5}}], []);
  v.update(state, {}, [], []);
  assert.deepEqual(v.rows(10), [['drop',4,5,0,.55]]);
  v.update({...state, elapsed:12}, {}, [], []);
  assert.deepEqual(v.rows(12), []);
  v.update(state, {}, Array(100).fill({type:'CrateDropped',presentation:{x:4,z:5}}), []);
  assert.equal(v.rows(10).length, 24);
  v.reset();
  assert.deepEqual(v.rows(10), []);
});

test('carry dust requires uninterrupted movement with the same crate', () => {
  const v = new VillageContacts();
  const w = {id:'w',status:'carrying',crateId:'c',z:0};
  function step(elapsed,x,extra={}) {
    v.update({elapsed,workers:[{...w,x,...extra}]}, {}, [], []);
    return v.rows(elapsed).map(row => row[0]);
  }
  assert.deepEqual(step(0,0), []);
  assert.deepEqual(step(.1,1.3,{gateWaiting:true}), []);
  assert.deepEqual(step(.2,1.3), []);
  assert.deepEqual(step(.3,2.6,{crateId:'other'}), []);
  assert.deepEqual(step(.4,4), []);
  assert.deepEqual(step(.5,5.3), ['step']);
  assert.deepEqual(step(.6,5.3), ['step']);
  assert.deepEqual(step(.8,5.3), ['step']);
  assert.deepEqual(step(.9,5.3), []);
});
