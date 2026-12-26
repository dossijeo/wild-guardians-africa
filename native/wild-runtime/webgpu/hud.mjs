// The presenter accepts confirmed scalar state. It owns no simulation clock.
export async function createHud(module, bgra, url = new URL('./hud.wgu', import.meta.url)) {
  const request = await fetch(url);
  if (!request.ok) throw Error('HUD atlas HTTP ' + request.status);
  const bytes = new Uint8Array(await request.arrayBuffer());
  const ptr = module._wildReserve(bytes.length);
  if (!ptr) throw Error('Invalid HUD atlas size or duplicate session');
  module.HEAPU8.set(bytes, ptr);
  if (!module._wildOpen(bgra)) throw Error('HUD initialization failed');
  let closed = false, pending = 0, submitted = 0;
  let day, time, money, width, height, english;
  function paint() {
    pending = 0;
    if (!module._wildDraw(width, height, day, time, money, english)) throw Error('HUD draw failed');
    ++submitted;
  }
  return {
    get submitted() {
      return submitted;
    },
    publish(state, w, h, en = false) {
      if (closed) throw Error('HUD closed');
      if (!Number.isInteger(state.day) || state.day < 1 || state.day > 2147483647 ||
          !Number.isFinite(state.time) || !Number.isFinite(state.money) ||
          Math.abs(state.money) > 2147483647 || !Number.isInteger(w) || w < 128 || w > 8192 ||
          !Number.isInteger(h) || h < 64 || h > 8192)
        throw Error('Invalid HUD view');
      // Keep only the latest state. Never queue command buffers or retain pose payloads here.
      day = state.day;
      time = state.time;
      money = Math.trunc(state.money);
      width = w;
      height = h;
      english = !!en;
      if (!pending) pending = requestAnimationFrame(paint);
    },
    close() {
      if (closed) return;
      closed = true;
      if (pending) cancelAnimationFrame(pending);
      module._wildClose();
    }
  };
}
