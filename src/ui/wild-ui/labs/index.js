import { studio, terrain } from './studio.js';
import { DirectionalLight, HemisphereLight, PerspectiveCamera, Raycaster, Scene, Vector2 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createSurface } from '../surface.js';
import { labPanel } from './panel.js';

const labs = {
  crops: { name: ['Cultivos', 'Crops'], load: () => import('./crops.js') },
  walls: { name: ['Bastión', 'Bastion'], load: () => import('./walls.js') },
  destruction: { name: ['Destrucción', 'Destruction'], load: () => import('./destruction.js') }
};

// Native file dialogs are the only browser controls used by the editors.
function download(filename, blob) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
function saveJSON(filename, value) {
  download(filename, new Blob([JSON.stringify(value)], { type: 'application/json' }));
}
async function loadJSON() {
  const file = await new Promise((resolve) => {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = '.json,application/json';
    picker.onchange = () => resolve(picker.files[0]);
    picker.oncancel = () => resolve(null);
    picker.click();
  });
  return file ? JSON.parse(await file.text()) : null;
}
function release(root) {
  const resources = new Set();
  root.traverse((o) => {
    if (o.geometry) resources.add(o.geometry);
    if (o.isInstancedMesh) resources.add(o);
    if (o.material)
      for (const m of [o.material].flat()) {
        resources.add(m);
        for (const v of Object.values(m)) if (v?.isTexture) resources.add(v);
      }
  });
  for (const resource of resources) resource.dispose();
  root.clear();
}

export function openLaboratory({ key, landscape, renderer, assetUrl, language, style, onClose }) {
  const controller = new AbortController(),
    { signal } = controller,
    canvas = renderer.domElement;
  const say = (es, en) => (language.getLanguage() === 'es' ? es : en);
  const scene = new Scene(),
    camera = new PerspectiveCamera(38, 1, 0.03, 500);
  const backdrop = studio(scene, landscape);
  const grain = key === 'walls' ? null : terrain(scene, key === 'crops' ? 9.4 : 8.5, key === 'crops' ? -0.18 : -0.04);
  const sun = new DirectionalLight(0xfff0d7, 2.8);
  sun.position.set(-11, 18, 16);
  Object.assign(sun.shadow.camera, { left: -19, right: 19, bottom: -19, top: 19, near: 1, far: 65 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = 0.026;
  scene.add(new HemisphereLight(0xfff7e9, 0xc3a17d, 1.44), sun);
  const previousShadows = renderer.shadowMap.enabled,
    previousRatio = renderer.getPixelRatio();
  const orbit = new OrbitControls(camera, canvas);
  orbit.maxPolarAngle = Math.PI * 0.49;
  orbit.minDistance = 1;
  orbit.maxDistance = 86;
  function home(eye, target) {
    camera.position.fromArray(eye);
    orbit.target.fromArray(target);
    orbit.update();
    orbit.saveState();
  }
  home([10, 12, 16], [0, 0, 0]);
  let surface,
    lab,
    pageId,
    question,
    resolveQuestion,
    message,
    timer,
    frame,
    last = 0,
    elapsed = 0;
  let panelBox;
  let chooser = false,
    hidden = false,
    failed = false,
    press,
    drawing = false;
  function refresh(id) {
    if (id) {
      pageId = id;
      chooser = hidden = false;
    }
    surface?.refresh(
      id
        ? lab
            ?.pages()
            .find((p) => p.id === id)
            ?.items.find((b) => !b.disabled)?.id
        : undefined,
      !!id
    );
  }
  function notify(text) {
    if (signal.aborted) return;
    message = text;
    refresh();
    clearTimeout(timer);
    timer = setTimeout(() => {
      message = null;
      refresh();
    }, 2400);
  }
  function answer(ok) {
    const done = resolveQuestion;
    question = resolveQuestion = null;
    surface.refresh(null, true);
    done(ok);
  }
  function confirm(text) {
    return new Promise((resolve) => {
      question = text;
      resolveQuestion = resolve;
      surface.refresh('lab-cancel', true);
    });
  }
  function exit(main = false) {
    dispose();
    onClose(main);
  }
  function back() {
    if (question) answer(false);
    else if (chooser) {
      chooser = false;
      refresh();
    } else exit();
  }
  const actions = {
    back,
    home: () => exit(true),
    capture() {
      renderer.render(scene, camera);
      canvas.toBlob((blob) => {
        if (blob) download('Wild-Guardians-' + key + '.png', blob);
      });
    },
    answer,
    center: () => {
      orbit.reset();
      refresh();
    },
    show: refresh,
    choose() {
      chooser = true;
      surface.refresh('tab-' + pageId, true);
    },
    tools() {
      hidden = !hidden;
      refresh();
    },
    language() {
      language.setLanguage(say('en', 'es'));
      refresh();
    }
  };
  function layout(view) {
    const pages = lab?.pages() ?? [];
    pageId ??= pages[0]?.id;
    const status = failed
      ? say('Error al abrir el laboratorio', 'Unable to open the lab')
      : !lab
        ? say('Preparando modelos…', 'Preparing models…')
        : null;
    const { items, right, bottom } = labPanel(view, {
      say,
      title: say(...labs[key].name),
      pages,
      pageId,
      actions,
      chooser,
      hidden,
      status,
      message: message ?? lab?.hint?.(),
      question
    });
    orbit.enabled = !question && !chooser;
    if (right !== undefined) {
      const { width: w, height: h } = view;
      panelBox = { right, bottom };
      camera.zoom = Math.min(1, (w - right) / (h * 1.14), (h - bottom) / h);
      camera.setViewOffset(w, h, right / 2, (bottom - 52) / 2, w, h);
    }
    return items;
  }
  const ray = new Raycaster(),
    pointer = new Vector2();
  function gesture(type, x, y, event) {
    if (!lab || question || chooser) return true;
    if (
      type === 'down' &&
      !hidden &&
      (x > surface.view.width - panelBox.right || y > surface.view.height - panelBox.bottom)
    )
      return true;
    if (type === 'down' && (!event.isPrimary || event.button !== 0)) {
      press = null;
      return false;
    }
    if (type !== 'down' && !press) return;
    const { width, height } = surface.view;
    pointer.set((x / width) * 2 - 1, 1 - (y / height) * 2);
    camera.updateMatrixWorld();
    ray.setFromCamera(pointer, camera);
    if (type === 'down') {
      press = { x, y, id: event.pointerId };
      drawing = !!lab.dragStart?.(ray);
      return drawing;
    }
    if (press.id !== event.pointerId) return;
    if (type === 'move') {
      if (drawing) lab.dragMove(ray);
      else if (Math.hypot(x - press.x, y - press.y) > 5) press = null;
      return;
    }
    if (drawing) {
      if (type === 'up') lab.dragEnd(ray);
      else lab.dragCancel();
    } else if (type === 'up') lab.tap?.(ray);
    press = null;
    drawing = false;
  }
  function shortcut(e) {
    if (!lab || question || chooser || e.ctrlKey || e.altKey || e.metaKey || e.key === 'Escape') return false;
    if (e.code === 'KeyF') {
      fullscreen();
      return true;
    }
    return lab.key?.(e) || e.defaultPrevented;
  }
  function shadows(enabled) {
    sun.castShadow = renderer.shadowMap.enabled = enabled;
  }
  function quality(level) {
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, { low: 1, medium: 1.5, high: 2 }[level] ?? 1.5));
    surface.resize();
  }
  function fullscreen() {
    const result = document.fullscreenElement ? document.exitFullscreen?.() : canvas.requestFullscreen?.();
    result?.catch(() => notify(say('Pantalla completa no disponible', 'Fullscreen unavailable')));
  }
  function tick(now) {
    if (signal.aborted) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    if (lab && !question && !chooser) {
      elapsed += dt;
      orbit.update(dt);
      lab.update?.(dt, elapsed);
    }
    surface.render(elapsed, !!lab);
    frame = requestAnimationFrame(tick);
  }
  function dispose() {
    if (signal.aborted) return;
    controller.abort();
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    resolveQuestion?.(false);
    lab?.dispose();
    orbit.dispose();
    surface.dispose();
    sun.dispose();
    release(scene);
    backdrop.dispose();
    renderer.shadowMap.enabled = previousShadows;
    if (renderer.getPixelRatio() !== previousRatio) renderer.setPixelRatio(previousRatio);
    canvas.style.touchAction = 'none';
    if (document.fullscreenElement === canvas) document.exitFullscreen().catch(() => {});
  }
  shadows(style.quality !== 'low');
  surface = createSurface(renderer, {
    style,
    layout,
    back,
    draw: () => renderer.render(scene, camera),
    key: shortcut,
    gesture
  });
  tick(performance.now());
  void labs[key]
    .load()
    .then(({ createLab }) => {
      signal.throwIfAborted();
      return createLab({
        grain,
        scene,
        camera,
        orbit,
        renderer,
        assetUrl,
        signal,
        refresh,
        say,
        notify,
        saveJSON,
        loadJSON,
        confirm,
        home,
        quality,
        shadows,
        fullscreen
      });
    })
    .then((instance) => {
      if (signal.aborted) {
        instance.dispose();
        release(scene);
        return;
      }
      lab = instance;
      refresh(lab.pages()[0].id);
    })
    .catch((error) => {
      if (!signal.aborted) {
        failed = true;
        console.error(error);
        refresh();
      }
    });
  return { dispose };
}
