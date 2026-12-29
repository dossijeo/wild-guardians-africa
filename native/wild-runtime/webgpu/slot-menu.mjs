import {freshSite} from './fresh-site.mjs';
import {menuInput} from './menu-input.mjs';
import {biomes, cultures} from './site-ids.mjs';

const events = [
  'move', 'down', 'up', 'cancel', 'Escape', 'Enter', 'Space', 'Tab', 'BackTab', 'Home', 'End', 'ArrowLeft',
  'ArrowRight', 'ArrowUp', 'ArrowDown', 'v'
];

function summary(row) {
  const biome = biomes.indexOf(row.biome), culture = cultures.indexOf(row.culture);
  if (biome < 0 || culture < 0 || typeof row.id !== 'string' || row.id.length !== 36 ||
      !Number.isInteger(row.day))
    throw Error('Unsupported campaign summary');
  return {id: row.id, biome, culture, day: row.day, money: row.money};
}
function chooseFile() {
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = '.json,application/json';
  return new Promise(resolve => {
    picker.oncancel = () => resolve(null);
    picker.onchange = () => resolve(picker.files[0]);
    picker.click();
  });
}
// Use the already loaded sky and HUD atlas before opening a terrain session.
// Only small summaries cross into the native menu. It owns focus, paging and confirmation.
export function slotMenu(options) {
  return openMenu(options, false);
}
export function newCampaignMenu(options) {
  return openMenu(options, true);
}
export function homeMenu(options) {
  return openMenu(options, false, true);
}
function openMenu(
    {
      module,
      canvas,
      store,
      english = false,
      sound = true,
      resume = false,
      onPreferences,
      onStart,
      onError = console.error
    },
    fresh, home = false) {
  const request = new AbortController();
  let activeImage = '', loading = null, selectorOpened = false;
  const oldTouch = canvas.style.touchAction, oldTab = canvas.getAttribute('tabindex');
  canvas.style.touchAction = 'none';
  canvas.tabIndex = 0;
  let closed = false, busy = false, frame = 0, resolve, reject;
  const selection = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  const photos = [], displayed = new Map();
  async function loadPhoto(index, row) {
    const {id} = row;
    try {
      const png = await store.photo(id);
      if (closed || photos[index] !== row || !png || png.type !== 'image/png' || png.size > 256 * 144 * 5)
        return;
      const header = new DataView(await png.slice(0, 24).arrayBuffer());
      if (header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a ||
          header.getUint32(8) !== 13 || header.getUint32(12) !== 0x49484452 ||
          header.getUint32(16) !== 256 || header.getUint32(20) !== 144) return;
      const picture = await createImageBitmap(png);
      try {
        if (closed || photos[index] !== row || picture.width !== 256 || picture.height !== 144 ||
            module.UTF8ToString(module._wildVisibleSlot(index)) !== id) return;
        const image = canvas.ownerDocument.createElement('canvas');
        image.width = 256;
        image.height = 144;
        const ctx = image.getContext('2d');
        ctx.drawImage(picture, 0, 0);
        if (module._wildBindPhoto(index, stage(ctx.getImageData(0, 0, 256, 144).data))) refresh();
      } finally {
        picture.close();
      }
    } catch {
      // Retry a failed read on the next menu interaction, never in a loop.
      if (!closed && photos[index] === row) photos[index] = undefined;
    }
  }
  function paint() {
    if (!fresh && !home && store?.photo && module._wildVisibleSlot) {
      for (let i = 0; i < 4; ++i) {
        const ptr = module._wildVisibleSlot(i);
        const id = ptr ? module.UTF8ToString(ptr) : '';
        const row = displayed.get(id) ?? null;
        if (row === photos[i]) continue;
        photos[i] = row;
        module._wildBindPhoto(i, 0);
        if (row) loadPhoto(i, row);
      }
    }
    if (!module._wildSlotDraw(canvas.width, canvas.height)) throw Error('Slot menu draw failed');
  }
  function refresh() {
    if (closed || frame || loading) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      try {
        if (!loading) paint();
      } catch (e) {
        finish(null, e);
      }
    });
  }
  function finish(id = null, error) {
    if (closed) return;
    closed = true;
    request.abort();
    loading?.abort();
    if (selectorOpened) module._wildSelectorClose();
    canvas.removeEventListener('blur', blur);
    input.close();
    if (frame) cancelAnimationFrame(frame);
    canvas.style.touchAction = oldTouch;
    if (oldTab === null)
      canvas.removeAttribute('tabindex');
    else
      canvas.setAttribute('tabindex', oldTab);
    if (error)
      reject(error);
    else
      resolve(id);
  }
  function stage(bytes) {
    const ptr = module._wildSlotBuffer(bytes.length);
    if (!ptr) throw Error('Cannot reserve menu input');
    module.HEAPU8.set(bytes, ptr);
    return bytes.length;
  }
  async function resource(name, signal) {
    const response = await fetch(new URL(name, import.meta.url), {signal});
    if (!response.ok) throw Error('Menu image unavailable ' + response.status);
    return new Uint8Array(await response.arrayBuffer());
  }
  async function preview(image) {
    if (image === activeImage) return refresh();
    const task = loading = new AbortController();
    try {
      const data = await resource('./' + image + '.rgba', task.signal);
      if (task.signal.aborted) return;
      if (!module._wildPreview(stage(data))) throw Error('Invalid zoom image');
      activeImage = image;
    } catch (e) {
      if (task.signal.aborted) return;
      onError(e);
      module._wildSlotError(0);
    } finally {
      if (loading === task) {
        loading = null;
        refresh();
      }
    }
  }
  async function update(command) {
    busy = true;
    try {
      if (home) {
        if (!module._wildHome(+english, +sound, +resume)) throw Error('Cannot open home menu');
        paint();
        return;
      }
      if (fresh) {
        if (!command) {
          const atlas = await resource('./selector.wgu', request.signal);
          if (closed) return;
          if (!module._wildSelector(stage(atlas), +english)) throw Error('Invalid selector atlas');
          selectorOpened = true;
          paint();
        } else {
          if (command.action !== 'start' && command.action !== 'random')
            throw Error('Invalid campaign action');
          onStart?.();
          const snapshot =
              await freshSite(command.biome, command.culture, command.action === 'start', request.signal);
          if (!closed) finish({snapshot, generateVillage: command.action === 'random'});
        }
        return;
      }
      let failed = false, stale = false, rows = [];
      try {
        if (command?.action === 'erase') {
          const row = displayed.get(command.id);
          stale = !row || !await store.erase(row);
        } else if (command?.action === 'import') {
          const file = await chooseFile();
          if (!file || closed) return;
          if (file.size > 64 * 1024 * 1024) throw Error('Campaign file too large');
          const text = await file.text();
          if (closed) return;
          const state = JSON.parse(text);
          summary({id: state.slotId, day: state.day, biome: state.biome, culture: state.culture});
          await store.importSlot(text, request.signal);
        }
      } catch (e) {
        if (!closed) {
          onError(e);
          module._wildSlotError(0);
          refresh();
        }
        return;
      }
      if (closed) return;
      displayed.clear();
      try {
        for (const row of await store.list()) {
          try {
            rows.push(summary(row));
            displayed.set(row.id, row);
          } catch (e) {
            failed = true;
            onError(e);
          }
        }
      } catch (e) {
        failed = true;
        onError(e);
      }
      if (closed) return;
      const bytes = new TextEncoder().encode(JSON.stringify(rows));
      if (!module._wildSlots(stage(bytes), +english, +failed)) throw Error('Invalid slot summaries');
      if (stale) module._wildSlotError(1);
      paint();
    } finally {
      busy = false;
    }
  }
  const input = menuInput(canvas, (kind, x = 0, y = 0) => {
    if (closed || busy) return;
    if (loading) {
      if (kind !== 'Escape') return;
      loading.abort();
      loading = null;
    }
    try {
      const ptr = module._wildSlotInput(events.indexOf(kind), x, y, canvas.width, canvas.height);
      if (ptr) {
        const command = JSON.parse(module.UTF8ToString(ptr));
        if (home) {
          if (command.action === 'preferences') {
            onPreferences?.(command.english, command.sound);
            return refresh();
          }
          return finish(command.action);
        }
        if (command.action === 'zoom') return void preview(command.image).catch(e => finish(null, e));
        if (command.action === 'load') return finish(command.id);
        if (command.action === 'back') return finish();
        update(command).catch(e => {
          if (closed) return;
          if (!fresh) return finish(null, e);
          onError(e);
          module._wildSlotError(0);
          refresh();
        });
      } else
        refresh();
    } catch (error) {
      finish(null, error);
    }
  });
  const blur = () => input.cancel();
  canvas.addEventListener('blur', blur);
  canvas.focus({preventScroll: true});
  const ready = update().catch(e => {
    if (!closed) throw e;
  });
  ready.catch(error => finish(null, error));
  return {
    ready,
    selection,
    resize(w, h) {
      if (closed || !Number.isInteger(w) || !Number.isInteger(h) || w < 128 || h < 64 || w > 8192 || h > 8192)
        return;
      input.cancel();
      canvas.width = w;
      canvas.height = h;
      if (!busy) refresh();
    },
    close: () => finish()
  };
}
