import {test} from 'node:test';
import assert from 'node:assert/strict';
import {eventAudio} from './event-audio.mjs';

const flush = () => new Promise(resolve => setTimeout(resolve, 0));
function setup(decode) {
  const ids = new Map([['a',1], ['b',1], ['c',1], ['d',1], ['e',1], ['injury',3]]);
  const started = [], stopped = [], loaded = [], errors = [];
  let time = 0;
  const context = Object.assign(new EventTarget(), {
    state: 'running',
    decodeAudioData: decode ?? (async data => ({id:data.id, length:128, numberOfChannels:1})),
    createBufferSource() {
      return {connect() {}, disconnect() {}, start() {started.push(this.buffer.id);},
              stop() {stopped.push(this.buffer.id);}};
    }
  });
  const sink = eventAudio(context, ids, {
    now: () => time, warn: (...args) => errors.push(args),
    async load(url) {
      const id = url.pathname.split('/').pop().split('.')[0];
      loaded.push(id);
      return {ok:true, headers:new Headers(), arrayBuffer: async () => ({byteLength:128, id})};
    }
  });
  return {sink, context, started, stopped, loaded, errors, step: ms => time += ms};
}

test('allowlist, cooldown, urgent replacement, suspension and cache', async () => {
  const {sink, context, started, stopped, loaded, step} = setup();
  sink.accept(['../missing','a','a','b','c','d','e','injury']);
  await flush();
  assert.deepEqual(loaded, ['a','b','c','d','e','injury']);
  assert.deepEqual(started, ['a','b','c','d','injury']);
  assert.deepEqual(stopped, ['a']);
  context.state = 'suspended';
  context.dispatchEvent(new Event('statechange'));
  assert.equal(stopped.length, 5);
  sink.accept(['b']);
  context.state = 'running';
  sink.accept(['a']);
  step(179);
  sink.accept(['a']);
  step(1);
  sink.accept(['a']);
  assert.deepEqual(started.slice(5), ['a','a']);
  assert.equal(loaded.length, 6);
  sink.close();
  sink.close();
  step(300);
  sink.accept(['d']);
  assert.equal(started.length,7);
});
test('stale decode warms cache without late playback; teardown cancels a second decode', async () => {
  let complete;
  const {sink, started, step, loaded} = setup(data => new Promise(resolve => {
    complete = () => resolve({id:data.id, length:10, numberOfChannels:1});
  }));
  sink.accept(['a']);
  await flush();
  step(501);
  complete();
  await flush();
  assert.deepEqual(started, []);
  sink.accept(['a','b']);
  await flush();
  sink.close();
  complete();
  await flush();
  assert.deepEqual(started, ['a']);
  assert.deepEqual(loaded, ['a','b']);
});
test('decode failures stay local; decoded cache evicts least recent clips', async () => {
  const {sink, errors, loaded, started} = setup(async data => {
    if (data.id === 'a') throw Error('bad sound');
    return {id:data.id, length:1024*1024, numberOfChannels:2};
  });
  for (const id of ['a','b','c','b','d','c']) {
    sink.accept([id]);
    await flush();
    sink.clear();
  }
  assert.equal(errors.length,1);
  assert.deepEqual(loaded, ['a','b','c','d','c']);
  assert.deepEqual(started, ['b','c','b','d','c']);
  sink.close();
});

test('microevent gain is shared only by authored clips and cleared at shutdown', async () => {
  const starts = [], detached = [];
  const context = Object.assign(new EventTarget(), {
    state:'running', destination:{gain:{value:1}},
    decodeAudioData:async data => ({id:data.id, length:128, numberOfChannels:1}),
    createGain() {return {gain:{}, connect() {}, disconnect(){detached.push(this.gain.value);}};},
    createBufferSource() {return {
      connect(out) {this.out=out;}, disconnect() {}, stop() {},
      start() {starts.push([this.buffer.id,this.out.gain.value]);}
    };}
  });
  const sink=eventAudio(context,new Map([['farm_seeds_drop',1],['eco_gain',1],['ui_buy',1]]),{
    gains:new Map([['farm_seeds_drop',.35],['eco_gain',.35]]),
    async load(url) {
      const id=url.pathname.split('/').pop().split('.')[0];
      return {ok:true,headers:new Headers(),arrayBuffer:async()=>({byteLength:128,id})};
    }
  });
  sink.accept(['farm_seeds_drop','eco_gain','ui_buy']);
  await flush();
  assert.deepEqual(starts,[['farm_seeds_drop',.35],['eco_gain',.35],['ui_buy',1]]);
  sink.close();
  assert.deepEqual(detached,[.35]);
});
