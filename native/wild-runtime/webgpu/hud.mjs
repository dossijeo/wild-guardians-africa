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
  let loading = false, skyReady = false, terrainRequested = false, terrainIndex = -1, propsRequested = false;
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
    async loadTerrain({tiles, x, z, biome, waterData, seed}) {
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
      if (!(waterData instanceof Float32Array) || waterData.length > 4 * 1024 * 1024 ||
          !Number.isInteger(seed))
        throw Error('Invalid water data');
      const maps = [];
      if (waterData.length) {
        for (const [name, bytes] of [
                 ['water-slope', 262144], ['environment-day', 131072], ['environment-night', 131072]]) {
          const response = await fetch(new URL('./' + name + '.rgba', import.meta.url));
          if (!response.ok) throw Error('Water HTTP ' + response.status);
          const pixels = await response.arrayBuffer();
          if (closed) return false;
          if (pixels.byteLength !== bytes) throw Error('Invalid ' + name);
          maps.push(new Uint8Array(pixels));
        }
      }
      const base = module._wildReserve(
          data.byteLength + tiles.byteLength + waterData.byteLength + maps.reduce((n, m) => n + m.length, 0));
      if (!base) throw Error('Terrain upload staging unavailable');
      module.HEAPU8.set(new Uint8Array(data), base);
      module.HEAPU8.set(
          new Uint8Array(tiles.buffer, tiles.byteOffset, tiles.byteLength), base + data.byteLength);
      let offset = base + data.byteLength + tiles.byteLength;
      for (const image of maps) {
        module.HEAPU8.set(image, offset);
        offset += image.length;
      }
      module.HEAPU8.set(new Uint8Array(waterData.buffer, waterData.byteOffset, waterData.byteLength), offset);
      if (!module._wildTerrain(biome, x, z, seed, waterData.length))
        throw Error('Terrain initialization failed');
      terrainIndex = biome;
      refresh();
      return true;
    },
    async loadProps({biome, props}) {
      if (closed || terrainIndex < 0 || terrainIndex !== biome || propsRequested ||
          !(props instanceof Float32Array) || props.length % 7 || props.length > 65536 * 7)
        throw Error('Invalid object publication or session');
      propsRequested = true;
      if (!props.length) return true;
      const response = await fetch(new URL('./props' + biome + '.wgl', import.meta.url));
      if (!response.ok) throw Error('Objects HTTP ' + response.status);
      const n = Number(response.headers.get('Content-Length'));
      const limit = 48 * 1024 * 1024 - props.byteLength;
      if (n > limit) throw Error('Oversized object package');
      const data = await response.arrayBuffer();
      if (closed) return false;
      if (!data.byteLength || data.byteLength > limit) throw Error('Invalid object package');
      const base = module._wildReserve(data.byteLength + props.byteLength);
      if (!base) throw Error('Cannot reserve object staging');
      module.HEAPU8.set(new Uint8Array(props.buffer, props.byteOffset, props.byteLength), base);
      module.HEAPU8.set(new Uint8Array(data), base + props.byteLength);
      if (!module._wildProps(biome, props.length / 7)) throw Error('Object initialization failed');
      refresh();
      return true;
    },
    async loadPlacement({villages}, {structures, plants}) {
      if (closed || !propsRequested || !Array.isArray(villages) || !Array.isArray(structures) ||
          !Array.isArray(plants)) throw Error('Invalid settlement publication');
      const payload = new TextEncoder().encode(JSON.stringify({villages, structures, plants}));
      const base = module._wildReserve(payload.length);
      if (!base) throw Error('Placement staging unavailable');
      module.HEAPU8.set(payload, base);
      const count = module._wildPlace();
      if (count < 0) throw Error('Invalid placement');
      let pages = 0, bytes = 0;
      // Fetch one atlas at a time. A closed view never writes into a new session.
      for (let id; (id = module._wildPage()) >= 0;) {
        const response = await fetch(new URL('./placed' + id + '.wgl', import.meta.url));
        if (!response.ok) throw Error('Placement HTTP ' + response.status);
        if (Number(response.headers.get('Content-Length')) > 48 * 1024 * 1024)
          throw Error('Oversized placement page');
        const data = await response.arrayBuffer();
        if (closed) return false;
        const ptr = module._wildReserve(data.byteLength);
        if (!ptr) throw Error('Placement page staging unavailable');
        module.HEAPU8.set(new Uint8Array(data), ptr);
        if (!module._wildLoadPage(id)) throw Error('Invalid placement page ' + id);
        bytes += data.byteLength;
        ++pages;
        refresh();
      }
      return {count, pages, bytes};
    },
    lightScene() {
      if (closed || !module._wildShadows()) throw Error('Sun pass initialization failed');
      refresh();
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
