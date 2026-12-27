// Browser test only. Track a real response through decoding and a running source.
// The WeakMap doesn't keep fetch buffers or audio clips alive.
module.exports = function observeEffects() {
  const names = new WeakMap(), played = window.playedEffects = [];
  const music = window.playedMusic = [], score = window.playedScore = [];
  const ranges = window.scoreRanges = [];
  const request = window.fetch;
  window.fetch = async (...args) => {
    const response = await request(...args);
    const match = /\/score\/([ab]\/s\d)\.mp3$/.exec(response.url);
    if (match) ranges.push([match[1], response.status, response.headers.get('Content-Range')]);
    return response;
  };
  const bytes = Response.prototype.arrayBuffer;
  Response.prototype.arrayBuffer = async function(...args) {
    const data = await bytes.apply(this, args);
    const match = /\/effects\/([a-z_]+)\.opus$/.exec(this.url);
    if (match) names.set(data, match[1]);
    const phrase = /\/music\/([AB]\/WG_\d\d_[a-z]+)\.wav$/.exec(this.url);
    if (phrase) names.set(data, phrase[1]);
    return data;
  };
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = async function(data, ...args) {
    const clip = await decode.call(this, data, ...args);
    if (names.has(data)) names.set(clip, names.get(data));
    return clip;
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function(...args) {
    start.apply(this, args);
    // Each scheduled stem has an explicit slice length and a shared future start.
    if (args.length === 3 && args[0] > 0 && this.buffer?.numberOfChannels === 2 &&
        this.context.state === 'running') score.push(args);
    const id = names.get(this.buffer);
    if (id && this.context.state === 'running') (id.includes('/') ? music : played).push(id);
  };
};
