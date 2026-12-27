import {test} from 'node:test';
import assert from 'node:assert/strict';
import {musicAudio} from './music-audio.mjs';

const tick = () => new Promise(resolve => setImmediate(resolve));
const packet = (sequence, facts = []) => ({
  music: {sequence, starting: sequence === 1, facts}, day: 1, nights: 0, time: 285, raid: false, result: null
});
const raid = {cue: 4, path: 'A/WG_03_incursores.opus', gain: .56, urgent: true, replace: 'game_attack_alert'};
const dawn = {cue: 9, path: 'A/WG_08_tranquilo.opus', gain: .708};
function harness(overrides = {}) {
  const commands = [], requests = [], starts = [], stops = [], inputs = [];
  let response;
  const module = {
    HEAPU8: new Uint8Array(4096), _wildPlacementBuffer: () => 1,
    _wildMusicCue(size, current, now, paused) {
      inputs.push([size ? JSON.parse(new TextDecoder().decode(this.HEAPU8.slice(1, size + 1))) : null,
                   current, paused]);
      response = commands.shift();
      return response ? 1 : 0;
    },
    UTF8ToString: () => JSON.stringify(response)
  };
  const ctx = {
    currentTime: 0, state: 'running',
    createGain: () => ({
      gain: {setValueAtTime() {}, linearRampToValueAtTime(value, end) { this.fade = end; }},
      connect() {}, disconnect() {}
    }),
    createBufferSource: () => ({
      connect(gain) { this.gain = gain; }, disconnect() { this.detached = true; },
      stop() { stops.push(this); },
      start(when, offset) { starts.push({source: this, offset}); }
    }),
    async decodeAudioData() { return {numberOfChannels: 2, length: 48000, duration: 1}; }
  };
  const audio = musicAudio(module, ctx, {
    async load(url, {signal}) {
      requests.push({url, signal});
      return {ok: true, headers: new Map(), arrayBuffer: async () => new ArrayBuffer(16)};
    },
    warn() {},
    ...overrides
  });
  return {commands, requests, starts, stops, ctx, inputs, audio};
}
test('only an immediately audible warning can replace the effect', async () => {
  const {commands, requests, starts, ctx, inputs, audio} = harness();
  commands.push({prime: [raid.path]}, raid, raid, raid);
  audio.accept(packet(1));
  audio.pause(false);
  audio.accept(packet(2));
  assert.equal(inputs.length, 1);
  assert.equal(audio.accept(packet(3, [['RaidSpawned']])), undefined);
  await tick();
  assert.equal(starts.length, 0);
  assert.equal(requests.length, 1);
  ctx.state = 'suspended';
  assert.equal(audio.accept(packet(4, [['RaidSpawned']])), undefined);
  ctx.state = 'running';
  assert.equal(audio.accept(packet(5, [['RaidSpawned']])), raid.replace);
  assert.equal(starts.length, 1);
  audio.clear();
  assert.equal(starts[0].source.onended, null);
});
test('cold phrase respects pause and continues from its own audio clock', async () => {
  const {commands, starts, stops, ctx, inputs, audio} = harness();
  commands.push(null, dawn);
  audio.accept(packet(1));
  audio.accept(packet(2, [['Dawn']]));
  await tick();
  assert.equal(starts.length, 0);
  audio.pause(false);
  ctx.currentTime = .25;
  audio.pause(true);
  ctx.currentTime = 100;
  audio.pause(false);
  audio.pause(false);
  assert.deepEqual(starts.map(s => s.offset), [0, .25]);
  assert.equal(stops.length, 1);
  starts[1].source.onended();
  assert.equal(inputs.at(-1)[0], null);
  audio.clear();
});
test('only one short tail survives replacement, none survives pause', async () => {
  const {commands, starts, ctx, audio} = harness();
  commands.push(null, dawn, dawn, dawn);
  audio.accept(packet(1));
  audio.pause(false);
  for (let i = 2; i < 5; ++i) {
    ctx.currentTime = i;
    audio.accept(packet(i, [['Dawn']]));
    await tick();
  }
  assert.equal(starts[0].source.detached, true);
  assert.equal(starts[1].source.gain.gain.fade, 4.08);
  assert.equal(starts[2].source.gain.gain.value, dawn.gain * .55);
  audio.pause(true);
  assert.ok(starts.every(s => s.source.detached));
  audio.clear();
});
test('a late decode never bleeds into a restored session', async () => {
  const {commands, requests, starts, ctx, audio} = harness();
  let resolve;
  ctx.decodeAudioData = () => new Promise(r => { resolve = r; });
  commands.push(null, dawn);
  audio.accept(packet(1));
  audio.pause(false);
  audio.accept(packet(2, [['Dawn']]));
  await tick();
  audio.clear();
  audio.accept(packet(1));
  audio.pause(false);
  resolve({duration: 1});
  await tick();
  assert.equal(requests[0].signal.aborted, true);
  assert.equal(starts.length, 0);
});
test('failed prime or source start preserves the fallback', async () => {
  for (const failFetch of [true, false]) {
    const {commands, ctx, audio} = harness(failFetch ? {load: async () => { throw Error('missing'); }} : {});
    ctx.createBufferSource = () => ({connect() {}, disconnect() {}, start() { throw Error('failed'); }});
    commands.push({prime: [raid.path]}, raid);
    audio.accept(packet(1));
    audio.pause(false);
    await tick();
    assert.equal(audio.accept(packet(2, [['RaidSpawned']])), undefined);
    audio.clear();
  }
});
