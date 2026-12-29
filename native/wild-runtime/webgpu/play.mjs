import {opening} from './opening.mjs';
import {createHud} from './hud.mjs';
import {homeMenu, newCampaignMenu, slotMenu} from './slot-menu.mjs';
import {campaignSession} from './campaign-session.mjs';
import {campaignStore} from './campaign-store.mjs';

const canvas = document.querySelector('#wild'), status = document.querySelector('output');
const prefs = 'wild.play.preferences';
let english = navigator.language.startsWith('en'), sound = true;
try {
  const saved = JSON.parse(localStorage.getItem(prefs));
  if (typeof saved?.english === 'boolean') english = saved.english;
  if (typeof saved?.sound === 'boolean') sound = saved.sound;
} catch {
}
function preferences(en, voice) {
  english = en;
  sound = voice;
  document.documentElement.lang = en ? 'en' : 'es';
  try {
    localStorage.setItem(prefs, JSON.stringify({english, sound}));
  } catch {
  }
}
const tr = (es, en) => english ? en : es;
function announce(view, text = '') {
  canvas.dataset.view = view;
  status.hidden = !text;
  status.textContent = text;
}
function viewport() {
  const scale = Math.min(1, 8192 / Math.max(innerWidth, innerHeight));
  return [Math.max(128, Math.round(innerWidth * scale)), Math.max(64, Math.round(innerHeight * scale))];
}

async function play() {
  document.documentElement.lang = english ? 'en' : 'es';
  announce('loading', tr('Preparando…', 'Getting ready…'));
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw Error(tr('Se necesita WebGPU.', 'WebGPU is required.'));
  const requiredFeatures = adapter.features.has('texture-compression-bc') ? ['texture-compression-bc'] : [];
  const device = await adapter.requestDevice({requiredFeatures});
  const module = await createWildGpu({preinitializedWebGPUDevice: device});
  const bgra = navigator.gpu.getPreferredCanvasFormat() === 'bgra8unorm';
  const store = campaignStore({native: true, module});
  let active = null, hud = null, stopped = false, frame = 0, resume = false;
  const controller = new AbortController(), signal = controller.signal;
  const resize = () => {
    if (!active || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const [w, h] = viewport();
      if (!active || (canvas.width === w && canvas.height === h)) return;
      canvas.width = w;
      canvas.height = h;
      active.resize(w, h);
    });
  };
  let movie;
  function loading() {
    announce('loading', tr('Preparando el mundo…', 'Preparing the world…'));
  }
  function onStart() {
    announce('movie');
    movie = opening({english, sound, signal, waiting: loading});
  }
  function cancelMovie() {
    movie?.close();
    movie = null;
  }
  function closeView() {
    active?.close();
    active = null;
    hud?.close();
    hud = null;
    module._wildClose();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }
  function stop(error) {
    if (stopped) return;
    stopped = true;
    controller.abort();
    cancelMovie();
    closeView();
    store.close();
    device.destroy();
    if (error) failure(error);
  }
  device.lost.then(info => stop(Error(info.message || 'WebGPU device lost')));
  device.addEventListener('uncapturederror', event => stop(event.error), {signal});
  window.addEventListener('resize', resize, {signal});
  window.addEventListener('pagehide', event => {
    if (!event.persisted) stop();
  }, {signal});

  async function select(menu, view, message) {
    active = menu;
    // Loading and selection can both reject when setup fails.
    const [, result] = await Promise.all([
      menu.ready.then(() => {
        if (!stopped) announce(view, message);
      }),
      menu.selection
    ]);
    if (active === menu) active = null;
    return result;
  }

  async function choose(message) {
    const res = await fetch(new URL('./home.wgu', import.meta.url), {signal});
    if (!res.ok) throw Error('Home atlas HTTP ' + res.status);
    const pixels = new Uint8Array(await res.arrayBuffer());
    if (stopped) return;
    const ptr = module._wildReserve(pixels.length);
    if (!ptr) throw Error('Home atlas allocation failed');
    module.HEAPU8.set(pixels, ptr);
    if (!module._wildFront(+bgra)) throw Error('Home initialization failed');
    [canvas.width, canvas.height] = viewport();
    for (;;) {
      const common = {module, canvas, english, sound, store, resume, onPreferences: preferences};
      // A rejected save belongs back in the slot selector. Consume the
      // message once so Back still exits the selector on the next iteration.
      const slotError = resume && message ? message : '';
      const action = slotError ? 'continue' : await select(homeMenu(common), 'home', message);
      if (!action || stopped) return;
      resume = action === 'continue';
      message = '';
      announce('loading', tr('Preparando…', 'Getting ready…'));
      const result = await select(
          (resume ? slotMenu : newCampaignMenu)({
            ...common,
            english,
            sound,
            onStart,
            onError(error) {
              if (movie) {
                cancelMovie();
                announce('new');
              }
              console.warn(error);
            }
          }),
          resume ? 'continue' : 'new', slotError);
      if (stopped) return;
      if (result) return resume ? {slotId: result} : result;
    }
  }

  async function run(choice) {
    if (!movie) loading();
    hud = await createHud(module, bgra);
    if (stopped) {
      closeView();
      return;
    }
    if (sound) void hud.enableGuide();
    if (!await hud.loadSky() || stopped) return;
    [canvas.width, canvas.height] = viewport();
    if (!movie) canvas.focus({preventScroll: true});
    let back, failed;
    const exit = new Promise((resolve, reject) => {
      back = resolve;
      failed = reject;
    });
    signal.addEventListener('abort', back, {once: true});
    try {
      async function enterWorld(state) {
        await movie.finished;
        if (stopped) return;
        announce('reveal');
        await hud.reveal(state, canvas, matchMedia('(prefers-reduced-motion: reduce)').matches, movie.fade);
        cancelMovie();
        if (!stopped) canvas.focus({preventScroll: true});
      }
      active = campaignSession({
        module,
        canvas,
        hud,
        store,
        english,
        sound,
        chapter: async options => (await import('./campaign-cinematic.mjs')).playCinematic(options),
        back,
        onError: failed,
        enterWorld: movie ? enterWorld : undefined,
        ...choice
      });
      const ready = active.ready.then(() => {
        if (!stopped) announce('game');
      });
      await Promise.race([ready, exit]);
      await exit;
    } finally {
      signal.removeEventListener('abort', back);
    }
  }

  let message = '';
  try {
    while (!stopped) {
      const choice = await choose(message);
      if (!choice || stopped) break;
      closeView();
      message = '';
      try {
        await run(choice);
      } catch (error) {
        if (!stopped) {
          console.error(error);
          message = tr('No se pudo continuar la partida.', 'Could not open the campaign.');
        }
      } finally {
        cancelMovie();
        closeView();
      }
    }
  } finally {
    stop();
  }
}
function failure(error) {
  console.error(error);
  announce(
      'error', tr('No se pudo iniciar el juego. ', 'Could not start the game. ') + (error.message || error));
}
play().catch(failure);
