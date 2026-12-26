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
  let fx = -.47, fy = .20, fz = -.86;
  let loading = false, skyReady = false, terrainRequested = false;
  function refresh() {
    if (!closed && width && !pending) pending = requestAnimationFrame(paint);
  }
  function paint() {
    pending = 0;
    if (!module._wildDraw(width, height, day, time, money, english, fx, fy, fz))
      throw Error('HUD draw failed');
    ++submitted;
  }
  return {
    // The test may start or rotate the view before the panoramas arrive.
    // Upload once and request a repaint without requesting a campaign tick.
    async loadSky() {
      if (closed || loading) throw Error('Sky already requested or HUD closed');
      loading = true;
      const size = 2048 * 1024 * 4;
      const base = module._wildReserve(2 * size);
      if (!base) throw Error('Cannot reserve panorama staging');
      const names = ['sky-day.rgba', 'sky-night.rgba'];
      for (let i = 0; i < names.length; ++i) {
        const response = await fetch(new URL(names[i], import.meta.url));
        if (!response.ok) throw Error('Sky HTTP ' + response.status);
        const data = await response.arrayBuffer();
        if (closed) return false;
        if (data.byteLength !== size) throw Error('Invalid panorama size');
        module.HEAPU8.set(new Uint8Array(data), base + i * size);
      }
      if (!module._wildSky()) throw Error('Sky initialization failed');
      skyReady = true;
      refresh();
      return true;
    },
    async loadTerrain({tiles, x, z, biome}) {
      if (closed || !skyReady || terrainRequested || !Number.isInteger(biome) || biome < 0 || biome >= 6 ||
          !(tiles instanceof Float32Array) || !tiles.length || tiles.length % 9606 ||
          tiles.length > 25 * 9606 || !Number.isFinite(x) || !Number.isFinite(z))
        throw Error('Invalid terrain publication or session');
      terrainRequested = true;
      const response = await fetch(new URL('./ground' + biome + '.rgba', import.meta.url));
      if (!response.ok) throw Error('Ground HTTP ' + response.status);
      const data = await response.arrayBuffer();
      if (closed) return false;
      if (data.byteLength !== 4194304) throw Error('Invalid ground texture');
      const base = module._wildReserve(data.byteLength + tiles.byteLength);
      if (!base) throw Error('Terrain upload staging unavailable');
      module.HEAPU8.set(new Uint8Array(data), base);
      module.HEAPU8.set(
          new Uint8Array(tiles.buffer, tiles.byteOffset, tiles.byteLength), base + data.byteLength);
      if (!module._wildTerrain(biome, x, z)) throw Error('Terrain initialization failed');
      refresh();
      return true;
    },
    view(x, y, z) {
      if (closed || !Number.isFinite(Math.hypot(x, y, z)) || Math.hypot(x, z) < 1e-5)
        throw Error('Invalid camera direction');
      fx = x;
      fy = y;
      fz = z;
      refresh();
    },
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
      refresh();
    },
    close() {
      if (closed) return;
      closed = true;
      if (pending) cancelAnimationFrame(pending);
      module._wildClose();
    }
  };
}
