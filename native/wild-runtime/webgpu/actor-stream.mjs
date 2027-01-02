// The restore may also request models about to enter, without poses. The
// simulation never waits for a fetch or for this presenter's WASM instance.
export function actorStream(
    module, refresh, request = fetch, motionBase = new URL('./engine/motion-packs/', import.meta.url)) {
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const cancel = new AbortController(), encoder = new TextEncoder();
  const maxBytes = 96 * 1024 * 1024;
  let latest, active, failure, closed = false, started = false, bytes = 0, models = 0, motionBytes = 0, faceBytes = 0;
  let background;
  const options = () => background ? {signal:background.controller.signal, priority:'low'} : {signal:cancel.signal};
  const installed = new Set(), species = new Set(['buffalo', 'hyena', 'lion', 'rhino', 'warthog']);
  async function motionFile(name, suffix, limit) {
    const response = await request(new URL(name + suffix, motionBase), options());
    if (closed) return null;
    if (!response.ok) throw Error('Motion HTTP ' + response.status + ' ' + name);
    const declared = response.headers.get('Content-Length');
    if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > limit))
      throw Error('Motion file size ' + name);
    let data;
    if (response.body) {
      const reader = response.body.getReader(), chunks = [];
      let size = 0;
      try {
        while (!closed) {
          const {value, done} = await reader.read();
          if (done || closed) break;
          if (value.byteLength > limit - size) {
            await reader.cancel();
            throw Error('Motion file size ' + name);
          }
          chunks.push(value);
          size += value.byteLength;
        }
      } finally {
        reader.releaseLock();
      }
      if (closed) return null;
      data = new Uint8Array(size);
      let at = 0;
      for (const chunk of chunks) {
        data.set(chunk, at);
        at += chunk.byteLength;
      }
    } else
      data = new Uint8Array(await response.arrayBuffer());
    if (closed) return null;
    if (!data.byteLength || data.byteLength > limit ||
        (declared !== null && !response.headers.get('Content-Encoding') &&
         Number(declared) !== data.byteLength))
      throw Error('Motion file size ' + name);
    return data;
  }
  let rise;
  async function loadMotion(id, name) {
    if (!species.has(name) || installed.has(name)) return;
    const motion = await motionFile(name, '.wgm2', 32 * 1024 * 1024);
    if (closed) return;
    const support = await motionFile(name, '.wgs1', 8 * 1024 * 1024);
    if (closed) return;
    const [collider, recovery] = await Promise.all([
      motionFile(name, '.wgc1', 72 + 32 + 4096 * 36),
      motionFile(name, '.recovery.wgs1', 8 * 1024 * 1024)
    ]);
    if (closed) return;
    if (!rise) {
      rise = await Promise.all([motionFile('recovery', '.json', 1024 * 1024),
                                motionFile('recovery', '.bin', 8 * 1024 * 1024)]);
      if (closed) return;
      motionBytes += rise[0].byteLength + rise[1].byteLength;
    }
    const parts = [motion, support, collider, recovery, ...rise];
    const ptr = module._wildReserveMotion(...parts.map(p => p.byteLength));
    if (!ptr) throw Error('Motion allocation ' + name);
    let offset = ptr;
    for (const part of parts) {
      module.HEAPU8.set(part, offset);
      offset += part.byteLength;
    }
    if (!module._wildInstallMotion(id)) throw Error('Cannot install motion ' + name);
    installed.add(name);
    motionBytes += motion.byteLength + support.byteLength + collider.byteLength + recovery.byteLength;
  }
  function submit() {
    if (!latest) return;
    const {state, binary} = latest;
    latest = null;
    const text = JSON.stringify(state);
    const capacity = Math.min(8 * 1024 * 1024, 3 * text.length);
    // A caller may lend a view of this module's own memory. Growth would
    // detach it, so copy only that exceptional case before either reserve.
    const source = binary && binary.buffer === module.HEAPU8.buffer ? binary.slice() : binary;
    const ptr = module._wildPlacementBuffer(capacity);
    if (!ptr) throw Error('Actor staging unavailable');
    const n = source ? source.byteLength : 0;
    const body = n ? module._wildActorBytes(n) : 0;
    if (n && !body) throw Error('Actor bytes staging unavailable');
    const encoded = encoder.encodeInto(text, module.HEAPU8.subarray(ptr, ptr + capacity));
    if (encoded.read !== text.length) throw Error('Invalid actor publication');
    if (n) module.HEAPU8.set(source, body);
    if (!module._wildActors(encoded.written, n)) throw Error('Invalid actor publication');
  }
  async function loadFace(ptr, size) {
    if (!globalThis.crypto?.subtle) throw Error('Guardian SHA-256 unavailable');
    const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', module.HEAPU8.subarray(ptr, ptr + size)));
    if (closed) return;
    if (digest.length !== 32) throw Error('Invalid guardian digest');
    const response = await request(new URL('./actors/guardian.wgf', import.meta.url), {signal: cancel.signal});
    if (closed) return;
    if (!response.ok) throw Error('Guardian face HTTP ' + response.status);
    const declared = response.headers.get('Content-Length'), limit = 16 * 1024 * 1024;
    if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > limit)) throw Error('Guardian face size');
    if (!response.body) throw Error('Guardian face stream unavailable');
    const reader = response.body.getReader(), chunks = [];
    let total = 0;
    try {
      while (!closed) {
        const {value, done} = await reader.read();
        if (done || closed) break;
        if (value.byteLength > limit - total) { await reader.cancel(); throw Error('Guardian face size'); }
        chunks.push(value); total += value.byteLength;
      }
    } finally { reader.releaseLock(); }
    if (closed) return;
    if (!total || (declared !== null && !response.headers.get('Content-Encoding') && Number(declared) !== total)) throw Error('Guardian face size');
    const face = module._wildReserveFace(total);
    if (!face) throw Error('Guardian face allocation');
    module.HEAPU8.set(digest, face);
    let offset = face + 32;
    for (const chunk of chunks) { module.HEAPU8.set(chunk, offset); offset += chunk.byteLength; }
    faceBytes += total;
  }
  async function load(id) {
    const name = module.UTF8ToString(module._wildActorName(id));
    if (!/^[a-zA-Z0-9_-]+$/.test(name)) throw Error('Invalid model id');
    if (species.has(name) && !installed.has(name)) await loadMotion(id, name);
    if (closed) return;
    const response =
        await request(new URL('./actors/' + name + '.wga', import.meta.url), options());
    if (closed) return;
    if (!response.ok) throw Error('Actor HTTP ' + response.status + ' ' + name);
    const len = Number(response.headers.get('Content-Length'));
    if (len > maxBytes) throw Error('Actor file size ' + name);
    let ptr, size = 0;
    // Uncompressed responses can stream directly into the WGA owner. Never
    // retain a WASM typed view across awaits, which may grow the heap.
    if (response.body && !response.headers.get('Content-Encoding') && Number.isSafeInteger(len) &&
        len >= 16) {
      ptr = module._wildReserveActor(len);
      if (!ptr) throw Error('Actor allocation ' + name);
      const reader = response.body.getReader();
      try {
        while (!closed) {
          const {value, done} = await reader.read();
          if (done || closed) break;
          if (value.byteLength > len - size) throw Error('Actor length ' + name);
          module.HEAPU8.set(value, ptr + size);
          size += value.byteLength;
        }
      } finally {
        reader.releaseLock();
      }
      if (closed) return;
      if (size !== len) throw Error('Truncated actor ' + name);
    } else {
      const data = await response.arrayBuffer();
      if (closed) return;
      size = data.byteLength;
      if (size > maxBytes || !(ptr = module._wildReserveActor(size))) throw Error('Actor allocation ' + name);
      module.HEAPU8.set(new Uint8Array(data), ptr);
    }
    if (id === 9 && name === 'guardian') { await loadFace(ptr, size); if (closed) return; }
    submit();
    const status = module._wildInstallActor(id);
    if (!status) throw Error('Cannot install model ' + name);
    if (status !== 2) ++models; // 2 means the latest publication withdrew this model.
    bytes += size;
  }
  function present(requiredOnly = false) {
    if (closed || !started) return;
    if (failure) throw failure;
    submit();
    if (active) {
      // Only one WASM staging buffer. Yield a speculative download to a
      // newly visible character, unless that very model just came on screen.
      if (background) {
        const urgent = module._wildMissingActor();
        if (urgent >= 0 && urgent !== background.id && !module._wildForecastActor(urgent))
          background.controller.abort();
      }
      return;
    }
    const id = module._wildMissingActor();
    if (id < 0) return;
    const forecast = !!module._wildForecastActor?.(id);
    if (forecast && requiredOnly) return;
    if (forecast) background = {id, controller:new AbortController()};
    active = load(id)
                 .catch(error => {
                   if (closed || background?.controller.signal.aborted) return;
                   if (forecast) module._wildDeferActor(id);
                   else failure = error;
                 })
                 .finally(() => {
                   background = active = null;
                   if (!closed) refresh();
                 });
  }
  return {
    start() {
      if (closed || started) throw Error('Invalid actor session');
      started = true;
      refresh();
    },
    publish({actors, emotions, village, fieldFx, immersion, exchange, rests, pauses, elapsed, impactOwners, defense, gesture, tutorial, hiring, hiringReserve, guide, wages, shiftEnds, dayClock, suggestPlanting, center, energy, extra, raid, raidModels, workers, placed, note}, binary, english = false, openingModels) {
      if (!started || closed) return;
      if (!Array.isArray(actors) || !Number.isFinite(elapsed) || elapsed < 0 ||
          (binary !== undefined && !(binary instanceof Uint8Array)) ||
          (binary && binary.byteLength > 4 * 1024 * 1024))
        throw Error('Invalid actor publication');
      // Exit transforms appear in one publication only. Consume them before
      // coalescing, even if the next frame arrives before requestAnimationFrame.
      // Deliver the previous settlement before replacing the pending frame.
      if (latest?.state.hud?.defense?.microReceipt) {
        if (binary?.buffer === module.HEAPU8.buffer) binary = binary.slice();
        submit();
      }
      if (latest?.state.impactOwners?.exits?.length &&
          latest.state.impactOwners.session === impactOwners?.session && elapsed >= latest.state.elapsed &&
          elapsed - latest.state.elapsed < .30) {
        if (binary?.buffer === module.HEAPU8.buffer) binary = binary.slice();
        submit();
      }
      // Only the confirmed message crosses the presentation boundary. Never send profile records.
      const state = {actors, emotions, village, exchange, rests, elapsed, impactOwners,
                     effects: defense?.effects, gesture};
      if (openingModels?.length) state.openingModels = openingModels;
      if (Number.isInteger(raidModels) && raidModels > 0) state.raidModels = raidModels;
      if (fieldFx?.length) state.fieldFx = fieldFx;
      if (immersion) state.immersion = immersion;
      if (placed?.crates?.length) state.crates = placed.crates.map(({id,profile,x,z})=>({id,profile,x,z}));
      if (pauses?.length) state.paused = true;
      if (reduced?.matches) state.reducedMotion = true;
      if (typeof center === 'boolean' && Number.isInteger(energy) && defense) {
        const {effects, ...permissions} = defense;
        state.hud = {center, energy, extra, raid, workers, wages, shiftEnds, dayClock, suggestPlanting, note,
                     plants: placed?.plants?.length ?? 0, defense: permissions};
        // Keep damage visible even while repairs are unavailable or assigned.
        const damaged = placed?.structures?.filter(s => s.hp > 0 && s.hp < s.maxHp);
        if (damaged?.length) state.hud.structures = damaged;
      }
      if (tutorial || hiring) {
        if (guide) {
          const {toolKind, sequence, target} = guide;
          state.guide = {toolKind, sequence, target};
        }
        const key = hiring ? 'hiringNarration' : 'presentation';
        state.tutorial = {[key]: tutorial?.[key] ?? null};
        state.hiring = !!hiring;
        if (hiring && Number.isInteger(hiringReserve)) state.hiringReserve = hiringReserve;
        if (hiring && Array.isArray(wages)) state.wages = wages.slice(0, 2);
        state.english = !!english;
      }
      latest = {state, binary};
    },
    present,
    async settle(onModel) {
      while (!closed) {
        present(true);
        const optional = background && !background.controller.signal.aborted &&
            module._wildForecastActor(background.id);
        if (!active || optional) return {...{models, bytes}, ...(motionBytes ? {motionBytes} : {}), ...(faceBytes ? {faceBytes} : {})};
        await active;
        if (!closed) onModel?.(models);
      }
      return false;
    },
    close() {
      closed = true;
      latest = null;
      background?.controller.abort();
      cancel.abort();
    }
  };
}
