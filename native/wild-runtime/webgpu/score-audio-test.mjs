import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scoreAudio} from './score-audio.mjs';

const turn = () => new Promise(resolve => setImmediate(resolve));
const intent = {pack: 0, scene: 0, gain: .55, blocked: false};
function setup() {
  const starts = [], cursors = [], gains = [], warnings = [], requests = [];
  const ctx = {
    currentTime: 0, sampleRate: 48000, destination: {},
    async decodeAudioData() { return {numberOfChannels: 2, sampleRate: 48000, length: 288000}; },
    createGain() {
      const gain = {cancelScheduledValues() {}, setValueAtTime() {},
                    linearRampToValueAtTime(v,t) { this.target = [v,t]; }};
      gains.push(gain);
      return {gain, connect() {}, disconnect() {}};
    },
    createBufferSource() {
      return {connect() {}, disconnect() {}, stop() { this.stopped = true; },
              start(...args) { starts.push({voice: this,args}); }};
    }
  };
  const module = {
    HEAPU8: new Uint8Array(8), _wildPlacementBuffer: () => 1,
    _wildScoreSlice(size, pack, at) { cursors.push([size,pack,at]); return 1; },
    UTF8ToString() {
      const rows = [0,1].map(id => ({
        id, startByte:1, endByte:5, bytes:10, decodedSamples:288000, firstSample:0,
        offset:0, levels:[.2,.3,.4]
      }));
      return JSON.stringify({frames:288000, decks:[{window:0,rows}]});
    }
  };
  async function load(url, opts) {
    requests.push(opts);
    if (!opts.headers) return new Response('123');
    return new Response(new Uint8Array(4), {status:206, headers:{'Content-Range':'bytes 1-4/10'}});
  }
  const score = scoreAudio(module, ctx, {load,warn: (...args)=>warnings.push(args)});
  return {score, ctx, starts, cursors, gains, warnings, requests};
}
test('scene gains, attenuation, pause cursor and new bank without restarting the campaign', async () => {
  const {score,ctx,starts,cursors,gains,warnings,requests} = setup();
  try {
    score.update(intent);
    assert.equal(requests.length,0);
    score.pause(false);
    await turn();
    assert.deepEqual(starts.map(s=>s.args), [[.035,0,6],[.035,0,6]]);
    score.update({...intent, scene:2});
    assert.equal(gains[1].target[0],.4);
    score.duck(.5);
    assert.equal(gains[0].target[0],.275);
    ctx.currentTime = 1.035;
    score.pause(true);
    assert.ok(starts.every(s=>s.voice.stopped));
    score.pause(false);
    await turn();
    score.update({...intent,pack:1,blocked:true});
    assert.equal(cursors.length,2);
    score.update({...intent,pack:1});
    await turn();
    assert.deepEqual(cursors,[[3,0,0],[0,0,48000],[0,1,0]]);
    assert.deepEqual(warnings,[]);
  } finally { score.clear(); }
});
test('close while loading drops the previous session', async () => {
  const {score,starts,requests,warnings} = setup();
  score.update(intent);
  score.pause(false);
  score.clear();
  await turn();
  assert.ok(requests[0].signal.aborted);
  assert.deepEqual(starts,[]);
  assert.deepEqual(warnings,[]);
});
