import {opening} from './opening.mjs';
import {createHud} from './hud.mjs';
import {homeMenu, newCampaignMenu, slotMenu} from './slot-menu.mjs';
import {campaignSession} from './campaign-session.mjs';
import {campaignStore} from './campaign-store.mjs';

const canvas = document.querySelector('#wild'), status = document.querySelector('output');
const prefs = 'wild.play.preferences';
let english = navigator.language.startsWith('en'), sound = true, fieldRate = 2, fieldHold = false;
let stored = {};
const fieldOpen = document.querySelector('#field-open'), fieldDialog = document.querySelector('#field-settings');
try {
  const saved = JSON.parse(localStorage.getItem(prefs));
  if (typeof saved?.english === 'boolean') english = saved.english;
  if (typeof saved?.sound === 'boolean') sound = saved.sound;
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) stored = saved;
  if (Number.isInteger(saved?.fieldRate) && saved.fieldRate >= 0 && saved.fieldRate <= 3) fieldRate = saved.fieldRate;
  if (typeof saved?.fieldHold === 'boolean') fieldHold = saved.fieldHold;
} catch {
}
// Migrate the former CSS-pixel economy choice to its closest world scale.
// The UI always uses the physical output density, even at 50% world size.
if (!Number.isInteger(stored.worldMode) || stored.worldMode < 0 || stored.worldMode > 3)
  stored.worldMode = stored.economy ? ((window.devicePixelRatio || 1) >= 1.6 ? 3 : 2) : 1;
delete stored.economy;
function preferences(en, voice) {
  english = en;
  sound = voice;
  document.documentElement.lang = en ? 'en' : 'es';
  localizeFields();
  try {
    localStorage.setItem(prefs, JSON.stringify({...stored, english, sound, fieldRate, fieldHold}));
  } catch {
  }
}
const tr = (es, en) => english ? en : es;
function localizeFields() {
  fieldOpen.textContent = tr('Ajustes', 'Settings');
  const label = (id, es, en) => { fieldDialog.querySelector('#field-' + id).textContent = tr(es, en); };
  label('title', 'Microeventos', 'Field events');
  label('help', 'Participar es opcional. Mantener pulsado da el mismo premio que hacer el gesto.',
        'Taking part is optional. Pressing and holding gives the same reward as using a gesture.');
  label('frequency', 'Frecuencia', 'Frequency');
  label('mode', 'Controles', 'Controls');
  label('cancel', 'Cancelar', 'Cancel');
  label('save', 'Guardar', 'Save');
  const {rate, hold} = fieldDialog.querySelector('form').elements;
  tr(['Desactivados','Baja','Normal','Alta'], ['Off','Low','Normal','High']).forEach((text, i) => {
    rate.options[i].textContent = text;
  });
  hold.options[0].textContent = tr('Gestos', 'Gestures');
  hold.options[1].textContent = tr('Mantener pulsado', 'Press and hold');
}

function fieldSettings(signal) {
  const form = fieldDialog.querySelector('form');
  const {rate, hold} = form.elements;
  function show() {
    if (canvas.dataset.view !== 'home' || fieldDialog.open) return;
    rate.value = String(fieldRate);
    hold.value = String(+fieldHold);
    fieldDialog.showModal();
  }
  localizeFields();
  fieldOpen.addEventListener('click', show, {signal});
  canvas.addEventListener('keydown', e => {
    if (canvas.dataset.view !== 'home' || e.repeat || e.key !== 'F2') return;
    e.preventDefault();
    show();
  }, {signal});
  fieldDialog.querySelector('#field-cancel').addEventListener('click', () => fieldDialog.close(), {signal});
  fieldDialog.addEventListener('close', () => {
    if (canvas.dataset.view === 'home') canvas.focus({preventScroll: true});
  }, {signal});
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (!fieldDialog.open || canvas.dataset.view !== 'home' || !/^[0-3]$/.test(rate.value) ||
        !/^[01]$/.test(hold.value)) return;
    fieldRate = Number(rate.value);
    fieldHold = hold.value === '1';
    preferences(english, sound);
    fieldDialog.close();
  }, {signal});
  window.addEventListener('wild-field-hold', () => {
    if (fieldHold) return;
    fieldHold = true;
    preferences(english, sound);
  }, {signal});
  signal.addEventListener('abort', () => fieldDialog.close(), {once: true});
}

function announce(view, text = '') {
  canvas.dataset.view = view;
  status.hidden = !text;
  status.textContent = text;
}
function viewport() {
  const scale = Math.min(window.devicePixelRatio || 1, 8192 / Math.max(innerWidth, innerHeight),
                         Math.sqrt(8294400 / Math.max(1, innerWidth * innerHeight)));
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
  fieldSettings(signal);
  // Only the packed web build supplies the scoped compressed-asset reader.
  const preload = document.documentElement.hasAttribute('data-sanctuary') ? fetch.preload : null;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) preload?.pause();
    else if (canvas.dataset.view === 'home' || (movie && garden)) preload?.start();
  }, {signal});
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
  let movie, garden, cancelled, cancelRun, gardenTime, worldReady, progress;
  function cancelGarden() {
    cancelled = true;
    cancelMovie();
    active?.close();
    cancelRun?.();
  }
  function loading() {
    // When the movie covered the entire load, go directly to the camera reveal.
    if (movie && worldReady) return;
    if (movie) preload?.start();
    announce('loading', tr('Preparando el mundo…', 'Preparing the world…'));
    if (document.documentElement.hasAttribute('data-sanctuary')) {
      const current = garden = import('./sanctuary.js').then(api => {
        if (stopped || garden !== current) return;
        announce('garden');
        return api.garden({module,device,english,sound,cancel:cancelGarden,viewport,clock:()=>gardenTime,progress:()=>progress});
      }).catch(e => console.warn('Garden unavailable', e));
    }
  }
  function onStart() {
    preload?.pause();
    announce('movie');
    movie = opening({english, sound, signal, waiting: loading, preload});
  }
  function cancelMovie() {
    garden?.then(g => g?.close());
    garden = null;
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
    preload?.clear();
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

  async function home(common, message) {
    if (document.documentElement.hasAttribute('data-sanctuary')) {
      try {
        const {sanctuary} = await import('./sanctuary.js');
        return await sanctuary({
          module, signal, store, english, settings: {sound, fieldRate, fieldHold, worldMode: stored.worldMode},
          fields: () => fieldOpen.click(),
          save(en, options) {
            stored.worldMode = options.worldMode;
            fieldRate = options.fieldRate;
            fieldHold = options.fieldHold;
            preferences(en, options.sound);
          },
          ready: () => { announce('home', message); preload?.start(); }
        });
      } catch (error) {
        if (signal.aborted) return;
        console.warn('Sanctuary unavailable', error);
      }
    }
    return select(homeMenu(common), 'home', message);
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
      const action = slotError ? 'continue' : await home(common, message);
      if (!action || stopped) return;
      [canvas.width, canvas.height] = viewport();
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
      if (cancelled) return {};
      if (result && !movie) preload?.pause();
      if (result) return resume ? {slotId: result} : result;
      // Retire the last selector frame before the sanctuary mounts again.
      announce('loading', tr('Preparando…', 'Getting ready…'));
    }
  }

  async function run(choice) {
    if (cancelled) return;
    if (!movie) loading();
    hud = await createHud(module, bgra);
    if (stopped || cancelled) {
      closeView();
      return;
    }
    const setOptions = ({worldMode, sound: effects, music}) => {
      stored.worldMode = worldMode;
      stored.playMusic = music;
      preferences(english, effects);
      module._wildPlayOptions(worldMode, +effects, +music);
      hud.mix(effects, music);
      if (effects || music) void hud.enableGuide();
    };
    const playMusic = stored.playMusic ?? sound;
    hud.mix(sound, playMusic);
    if (sound || playMusic) void hud.enableGuide();
    progress = .06;
    if (!await hud.loadSky() || stopped || cancelled) return;
    progress = .10;
    module._wildFieldSettings(fieldRate, +fieldHold);
    [canvas.width, canvas.height] = viewport();
    if (!movie) canvas.focus({preventScroll: true});
    let back, failed;
    const exit = new Promise((resolve, reject) => {
      cancelRun = back = resolve;
      failed = reject;
    });
    signal.addEventListener('abort', back, {once: true});
    try {
      async function enterWorld(state) {
        worldReady = true;
        preload?.pause();
        await movie.finished;
        await (await garden)?.finish();
        if (stopped || cancelled) return;
        announce('reveal');
        await hud.reveal(state, canvas, matchMedia('(prefers-reduced-motion: reduce)').matches, movie.fade);
        cancelMovie();
        if (!stopped) canvas.focus({preventScroll: true});
      }
      active = campaignSession({
        onLoad: value => { progress = Math.max(progress, value); },
        onGardenTime: state => { gardenTime = state; },
        beforeResume: async () => (await garden)?.finish(),
        firstSubmitted: () => device.queue.onSubmittedWorkDone(),
        module,
        canvas,
        setOptions,
        hud,
        store,
        english,
        sound,
        chapter: async options => (await import('./campaign-cinematic.mjs')).playCinematic({...options,sound}),
        back,
        onError: failed,
        enterWorld: movie ? enterWorld : undefined,
        ...choice
      });
      const ready = active.ready.then(() => {
        if (!stopped && !cancelled) {
          module._wildPlayOptions(stored.worldMode, +sound, +playMusic);
          preload?.clear();
          announce('game');
        }
      });
      await Promise.race([ready, exit]);
      await exit;
    } finally {
      cancelRun = null;
      signal.removeEventListener('abort', back);
    }
  }

  let message = '';
  try {
    while (!stopped) {
      cancelled = worldReady = false;
      progress = 0;
      gardenTime = {day:1,time:0};
      const choice = await choose(message);
      if (!choice || stopped) break;
      closeView();
      message = '';
      try {
        module._wildSetWorldMode(stored.worldMode);
        await run(choice);
      } catch (error) {
        if (!stopped && !cancelled) {
          console.error(error);
          message = tr('No se pudo continuar la partida.', 'Could not open the campaign.');
        }
      } finally {
        preload?.clear();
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
