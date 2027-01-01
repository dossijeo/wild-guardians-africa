import {decodeEffect} from './event-audio.mjs';

// WASM owns task identity, marker admission and the camera-relative gain.
// Each group has a unique lifetime. A cancelled decode may warm the cache
// but cannot play into a replacement group.
export function fieldAudio(module, context, clips, {load = fetch, destination = context.destination, now = () => performance.now(), warn = console.warn} = {}) {
  const groups = new Map(), pending = new Map(), cache = new Map(), encoder = new TextEncoder();
  const limit = 8 * 1024 * 1024;
  let closed = false, paused = false, blocked = false, bytes = 0;

  function stop(id) {
    const group = groups.get(id);
    if (!group) return;
    groups.delete(id);
    for (const [source, gain] of group) {
      source.onended = null;
      try { source.stop(); } catch {}
      source.disconnect();
      gain.disconnect();
    }
  }
  function silence() {
    for (const id of groups.keys()) stop(id);
    for (const job of pending.values()) job.controller.abort();
    pending.clear();
  }
  async function prepare(index, job) {
    const timer = setTimeout(() => job.controller.abort(), 3000);
    try {
      const clip = await decodeEffect(context, load, clips[index], job.controller.signal);
      if (!clip || job.controller.signal.aborted) return;
      const size = clip.length * clip.numberOfChannels * 4;
      if (size <= limit) {
        while (bytes + size > limit) {
          const key = cache.keys().next().value;
          bytes -= cache.get(key).size;
          cache.delete(key);
        }
        cache.set(index, {clip, size});
        bytes += size;
      }
      return clip;
    } catch (error) {
      if (!job.controller.signal.aborted) warn('Field audio unavailable', clips[index], error);
    } finally {
      clearTimeout(timer);
      if (pending.get(index) === job) pending.delete(index);
    }
  }
  async function play(id, index, level) {
    let group = groups.get(id);
    if (!group) groups.set(id, group = new Map());
    const time = now();
    const hit = cache.get(index);
    let clip;
    if (hit) {
      cache.delete(index);
      cache.set(index, hit);
      clip = hit.clip;
    } else {
      let job = pending.get(index);
      if (!job) {
        job = {controller: new AbortController()};
        pending.set(index, job);
        job.ready = prepare(index, job);
      }
      clip = await job.ready;
    }
    if (!clip || groups.get(id) !== group || paused || closed || context.state !== 'running') return;
    // The can follows the whole action. Brief contacts expire as in the SDL mixer.
    if (index !== 0 && now() - time >= 250) return;
    const source = context.createBufferSource(), gain = context.createGain();
    gain.gain.value = level;
    source.buffer = clip;
    source.connect(gain);
    gain.connect(destination);
    source.onended = () => {
      group.delete(source);
      source.disconnect();
      gain.disconnect();
    };
    try {
      source.start();
      group.set(source, gain);
    } catch (error) {
      source.disconnect();
      gain.disconnect();
      throw error;
    }
  }
  function update(action, data) {
    try {
      if (data) {
        const input = module._wildPlacementBuffer(data.length);
        if (!input) throw Error('Field event staging');
        module.HEAPU8.set(data, input);
      }
      const offset = module._wildFieldAudio(action, data?.length ?? 0);
      if (!offset) throw Error('Invalid field event batch');
      // Consume immediately, before any subsequent call can grow the heap.
      const out = new DataView(module.HEAPU8.buffer, offset);
      const count = out.getUint32(0, true);
      for (let i = 0, pos = 4; i < count; ++i, pos += 12) {
        const id = out.getUint32(pos, true), index = out.getInt32(pos + 4, true);
        if (index < 0) stop(id);
        else if (!paused) void play(id, index, out.getFloat32(pos + 8, true)).catch(error => warn('Field voice', error));
      }
    } catch (error) {
      silence();
      warn('Field audio unavailable', error);
    }
  }
  function sync() {
    const next = blocked || !!globalThis.document?.hidden || context.state !== 'running';
    if (closed || paused === next) return;
    paused = next;
    if (paused) silence();
    update(paused ? 1 : 2);
  }
  function clear() {
    silence();
    update(3);
    blocked = paused = false;
  }
  context.addEventListener('statechange', sync);
  globalThis.document?.addEventListener('visibilitychange', sync);
  return {
    accept(state) {
      if (closed) return;
      const {waterAudio, sowAudio, harvestAudio} = state;
      if (!waterAudio?.length && !sowAudio?.length && !harvestAudio?.length) return;
      sync();
      update(0, encoder.encode(JSON.stringify([waterAudio, sowAudio, harvestAudio])));
    },
    pause(value) {
      blocked = value;
      sync();
    },
    clear,
    close() {
      if (closed) return;
      closed = true;
      globalThis.document?.removeEventListener('visibilitychange', sync);
      context.removeEventListener('statechange', sync);
      clear();
      cache.clear();
      bytes = 0;
    }
  };
}
