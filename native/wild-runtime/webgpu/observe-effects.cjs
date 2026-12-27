// Browser test only. Track a real response through decoding and a running source.
// The WeakMap doesn't keep fetch buffers or audio clips alive.
module.exports = function observeEffects() {
  const names = new WeakMap(), played = window.playedEffects = [];
  const bytes = Response.prototype.arrayBuffer;
  Response.prototype.arrayBuffer = async function(...args) {
    const data = await bytes.apply(this, args);
    const match = /\/effects\/([a-z_]+)\.wav$/.exec(this.url);
    if (match) names.set(data, match[1]);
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
    if (names.has(this.buffer) && this.context.state === 'running') played.push(names.get(this.buffer));
  };
};
