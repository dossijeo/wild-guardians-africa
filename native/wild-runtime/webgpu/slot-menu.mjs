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
export function slotMenu({module, canvas, store, english = false, onError = console.error}) {
  const oldTouch = canvas.style.touchAction, oldTab = canvas.getAttribute('tabindex');
  canvas.style.touchAction = 'none';
  canvas.tabIndex = 0;
  let closed = false, busy = false, frame = 0, resolve, reject;
  const selection = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  function paint() {
    if (!module._wildSlotDraw(canvas.width, canvas.height)) throw Error('Slot menu draw failed');
  }
  function refresh() {
    if (closed || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      try {
        paint();
      } catch (e) {
        finish(null, e);
      }
    });
  }
  function finish(id = null, error) {
    if (closed) return;
    closed = true;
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
  async function update(command) {
    busy = true;
    try {
      let failed = false, rows = [];
      try {
        if (command?.action === 'erase')
          await store.erase(command.id);
        else if (command?.action === 'import') {
          const file = await chooseFile();
          if (!file || closed) return;
          if (file.size > 64 * 1024 * 1024) throw Error('Campaign file too large');
          const text = await file.text();
          if (closed) return;
          const state = JSON.parse(text);
          summary({id: state.slotId, day: state.day, biome: state.biome, culture: state.culture});
          await store.save(text);
        }
      } catch (e) {
        if (!closed) {
          onError(e);
          module._wildSlotError();
          refresh();
        }
        return;
      }
      if (closed) return;
      try {
        for (const row of await store.list()) {
          try {
            rows.push(summary(row));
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
      const ptr = module._wildSlotBuffer(bytes.length);
      if (!ptr) throw Error('Cannot reserve slot summaries');
      module.HEAPU8.set(bytes, ptr);
      if (!module._wildSlots(bytes.length, +english, +failed)) throw Error('Invalid slot summaries');
      paint();
    } finally {
      busy = false;
    }
  }
  const input = menuInput(canvas, (kind, x = 0, y = 0) => {
    if (closed || busy) return;
    try {
      const ptr = module._wildSlotInput(events.indexOf(kind), x, y);
      if (ptr) {
        const command = JSON.parse(module.UTF8ToString(ptr));
        if (command.action === 'load') return finish(command.id);
        if (command.action === 'back') return finish();
        update(command).catch(e => finish(null, e));
      } else
        refresh();
    } catch (error) {
      finish(null, error);
    }
  });
  const blur = () => input.cancel();
  canvas.addEventListener('blur', blur);
  canvas.focus({preventScroll: true});
  const ready = update();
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
