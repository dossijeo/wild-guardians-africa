'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {summarize} = require('./raid-cost-summary.cjs');

const line = i => '152: RAID_COST seq=' + i + ' elapsed=' + (10 + i/10) +
  ' rows=6 updates=2 steps=3 phase=rolling exit=0 decode_ns=10 update_ns=' + i*1000 +
  ' publish_ns=25 acquire_ns=65';

test('nearest rank across observations, groups and peak identity', () => {
  const samples = Array.from({length:20}, (_,i) => line(i+1));
  samples[19] = samples[19].replace('152: ', '').replace('rolling exit=0', 'empty exit=1');
  const {general, groups} = summarize('CTest output\n' + samples.join('\r\n'));
  assert.equal(general.totalSteps, 60);
  assert.equal(general.totalUpdates, 40);
  assert.equal(groups.rolling.samples, 19);
  assert.equal(groups.exit.samples, 1);
  assert.deepEqual(general.stages.total, {median:10.1,p95:19.1,max:20.1,peakSequence:20});
});

test('reject incomplete, duplicated or invalid samples', () => {
  for (const log of ['', line(1)+'\n'+line(1),line(2)+'\n'+line(1),
                     line(1).replace('updates=2','updates=0'),line(1)+' seq=2',
                     line(1).replace('decode_ns=10',''),line(1).replace('acquire_ns=65','acquire_ns=-1')])
    assert.throws(() => summarize(log));
});
