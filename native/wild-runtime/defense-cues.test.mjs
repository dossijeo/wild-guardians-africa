import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defenseCues} from './defense-cues.mjs';

test('confirmed worker impacts preserve order and coalesce repeated sounds within a reply', () => {
  const state = {structures:[]};
  const hit = {id:'1', type:'WorkerHit'};
  const fall = {id:'2', type:'WorkerIncapacitated'};
  assert.deepEqual(defenseCues([hit,hit,fall],state), ['npc_hit','npc_fall']);
  assert.deepEqual(defenseCues([hit],state), ['npc_hit']);
  assert.deepEqual(defenseCues([fall],state), ['npc_fall']);
  assert.deepEqual(defenseCues([{type:'WorkerRecovered'},{}],state), []);
  assert.deepEqual(defenseCues([],state), []);
});

test('raid, wall and crop sounds still share one ordered list', () => {
  const state = {structures:[{id:'gate',kind:'wall',material:'empalizada'}]};
  const events = [{type:'RaidSpawned'}, {type:'StructureHit',targetId:'gate'},
                  {type:'WorkerHit'}, {type:'CropPlaced'}, {type:'RaidEnded'}];
  assert.deepEqual(defenseCues(events,state),
    ['game_attack_alert','wall_hit_wood','npc_hit','ui_buy','game_attack_over']);
});
