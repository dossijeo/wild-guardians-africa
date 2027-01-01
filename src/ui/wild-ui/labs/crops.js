import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { uniform } from 'three/tsl';
import { createWebGpuCropRoster } from '../../../rendering/webgpu-crop-roster.js';
import { loadCropBridges } from '../../../rendering/crop-library.js';
import { cropSpec } from '../../../simulation/rules.js';

const crops = [
  ['maiz', 'Maíz', 'Maize', 90],
  ['algodon', 'Algodón', 'Cotton', 120],
  ['girasol', 'Girasol', 'Sunflower', 80],
  ['platano', 'Plátano', 'Banana', 150],
  ['sorgo', 'Sorgo', 'Sorghum', 85],
  ['mijo', 'Mijo', 'Millet', 70],
  ['yuca', 'Yuca', 'Cassava', 130],
  ['batata', 'Batata', 'Sweet potato', 100]
];
const marks = [0.065, 0.27, 0.53, 0.78, 1],
  cycles = [0, 60, 120, 600, 1800, 3600],
  morphs = [0, 0.8, 2, 4, 8],
  speeds = [1, 2, 5, 10, 25],
  storeKey = 'bioma.cultivos.lab.v3-local';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Reparameterize the production two-second bridge to the requested laboratory
// duration. The same baked bridge and TSL material remain in use.
export function bridgeGrowth(fraction, duration, gameDuration, morph) {
  const g = clamp(fraction, 0, 1);
  if (g < marks[0] || g >= 1) return g * gameDuration;
  let stage = 0;
  while (stage < 3 && g >= marks[stage + 1]) stage++;
  const span = marks[stage + 1] - marks[stage],
    local = (g - marks[stage]) / span;
  const requested = morph ? Math.min(0.34, morph / (span * duration)) : 0.34;
  const native = Math.min(0.34, 2 / (span * gameDuration));
  const a = 0.81 - requested / 2,
    b = 0.81 + requested / 2,
    A = 0.81 - native / 2,
    B = 0.81 + native / 2;
  const mapped =
    local < a
      ? (local * A) / a
      : local > b
        ? B + ((local - b) * (1 - B)) / (1 - b)
        : A + ((local - a) * (B - A)) / (b - a);
  return (marks[stage] + mapped * span) * gameDuration;
}

export async function createLab({
  grain = null,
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
}) {
  signal.throwIfAborted();
  const local = new AbortController(),
    ownedBridges = new Set(),
    images = new Set(),
    root = new THREE.Group();
  scene.add(root);
  const field = new THREE.Mesh(
    new THREE.BoxGeometry(13, 0.16, 10),
    new THREE.MeshStandardMaterial({ map: grain, color: 0x845431, roughness: 1 })
  );
  field.position.y = -0.09;
  field.receiveShadow = true;
  root.add(field);
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.48, 0.53, 40),
    new THREE.MeshBasicMaterial({ color: 0xf7de91, side: THREE.DoubleSide })
  );
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = 0.01;
  marker.visible = false;
  root.add(marker);
  const ripe = new THREE.InstancedMesh(
    new THREE.RingGeometry(0.43, 0.48, 32),
    new THREE.MeshBasicMaterial({ color: 0x9fe187, side: THREE.DoubleSide }),
    240
  );
  ripe.count = 0;
  root.add(ripe);
  const transform = new THREE.Object3D();
  const grid = new THREE.GridHelper(12.5, 10, 0x927752, 0x927752);
  grid.scale.z = 0.8;
  grid.position.y = 0.012;
  root.add(grid);
  const state = { plants: [], elapsed: 0 },
    lab = {
      plants: [],
      crop: 0,
      selected: null,
      nextId: 1,
      clock: 0,
      harvested: 0,
      speed: 1,
      paused: false,
      cycleSeconds: 0,
      morphSeconds: 2,
      snap: false,
      labels: true,
      autoSave: true,
      view: 'farm',
      mode: 'plant',
      quality: 'high'
    };
  let closed = false,
    saveAge = 0,
    dirty = false,
    roster,
    wind = true;
  const windClock = uniform(0);
  const language = (es, en) => say(es, en),
    name = (i) => language(crops[i][1], crops[i][2]);
  const onAbort = () => dispose();
  signal.addEventListener('abort', onAbort, { once: true });
  function disposeTree(rootNode) {
    rootNode?.traverse((o) => {
      if (!o.isMesh) return;
      if (o.geometry) ownedBridges.add(o.geometry);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m) continue;
        ownedBridges.add(m);
        for (const v of Object.values(m))
          if (v?.isTexture) {
            ownedBridges.add(v);
            if (typeof v.source?.data?.close === 'function') images.add(v.source.data);
          }
      }
    });
  }
  async function glb(url, abortSignal) {
    const response = await fetch(assetUrl(url), { signal: abortSignal });
    if (!response.ok) throw Error('GLB ' + response.status);
    const data = await response.arrayBuffer();
    abortSignal.throwIfAborted();
    const result = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '');
    if (abortSignal.aborted || closed) {
      disposeTree(result.scene);
      for (const x of ownedBridges) x.dispose();
      for (const x of images) x.close();
      ownedBridges.clear();
      images.clear();
      throw new DOMException('Cancelled', 'AbortError');
    }
    return result;
  }
  function tell(es, en) {
    notify(language(es, en));
  }
  function paint(page) {
    if (!closed) refresh(page);
  }
  const duration = (i) => lab.cycleSeconds || crops[i][3];
  function visualPlant(p) {
    const species = crops[p.crop][0],
      gameDuration = cropSpec(species).growth_seconds;
    return {
      id: String(p.id),
      species,
      x: p.x,
      z: p.z,
      rotation: p.rotation,
      alive: true,
      growth: (assetUrl.labGrowth ?? bridgeGrowth)(p.growth, duration(p.crop), gameDuration, lab.morphSeconds)
    };
  }
  function sync() {
    if (closed || !roster) return;
    state.elapsed = lab.clock;
    state.plants =
      lab.view === 'catalog'
        ? marks.map((g, i) =>
            visualPlant({ id: 'catalog' + i, crop: lab.crop, x: (i - 2) * 1.85, z: 0, growth: g, rotation: 0 })
          )
        : lab.plants.map(visualPlant);
    roster.sync();
    const p = lab.plants.find((x) => x.id === lab.selected);
    marker.visible = lab.view === 'farm' && !!p;
    if (p) marker.position.set(p.x, 0.01, p.z);
    let n = 0;
    if (lab.labels && lab.view === 'farm')
      for (const crop of lab.plants)
        if (crop.growth >= 1) {
          transform.position.set(crop.x, 0.015, crop.z);
          transform.rotation.set(-Math.PI / 2, 0, 0);
          transform.updateMatrix();
          ripe.setMatrixAt(n++, transform.matrix);
        }
    ripe.count = n;
    ripe.instanceMatrix.needsUpdate = true;
  }
  function changed(page) {
    dirty = true;
    sync();
    paint(page);
  }
  function serialize() {
    return {
      format: 'BIOMA_CULTIVOS',
      version: 1,
      savedAt: new Date().toISOString(),
      clock: lab.clock,
      harvested: lab.harvested,
      nextId: lab.nextId,
      selectedCrop: lab.crop,
      speed: lab.speed,
      paused: lab.paused,
      settings: {
        snap: lab.snap,
        labels: lab.labels,
        autoSave: lab.autoSave,
        cycleSeconds: lab.cycleSeconds,
        morphSeconds: lab.morphSeconds
      },
      plants: lab.plants.map((p) => ({ ...p }))
    };
  }
  function restore(data) {
    if (
      data?.format !== 'BIOMA_CULTIVOS' ||
      data.version !== 1 ||
      !Array.isArray(data.plants) ||
      data.plants.length > 240
    )
      throw Error('Invalid plot');
    const ids = new Set(),
      plants = data.plants.map((p, i) => {
        if (
          !Number.isInteger(p.crop) ||
          p.crop < 0 ||
          p.crop >= 8 ||
          ![p.x, p.z, p.growth].every(Number.isFinite) ||
          Math.abs(p.x) > 6.4 ||
          Math.abs(p.z) > 4.9 ||
          p.growth < 0 ||
          p.growth > 1
        )
          throw Error('Invalid plant');
        let id = Number.isSafeInteger(p.id) && p.id > 0 && p.id < 1e12 ? p.id : i + 1;
        while (ids.has(id)) id++;
        ids.add(id);
        return {
          id,
          crop: p.crop,
          x: p.x,
          z: p.z,
          growth: p.growth,
          rotation: Number.isFinite(p.rotation) ? p.rotation : 0,
          seed: Number.isFinite(p.seed) ? p.seed : i * 7
        };
      });
    lab.plants = plants;
    lab.nextId = Math.max(0, ...ids) + 1;
    lab.clock = Number.isFinite(data.clock) && data.clock >= 0 ? Math.min(data.clock, 1e10) : 0;
    lab.harvested = Number.isSafeInteger(data.harvested) && data.harvested >= 0 ? data.harvested : 0;
    lab.crop = Number.isInteger(data.selectedCrop) ? clamp(data.selectedCrop, 0, 7) : 0;
    lab.speed = speeds.includes(data.speed) ? data.speed : 1;
    lab.paused = !!data.paused;
    const s = data.settings ?? {};
    lab.snap = !!s.snap;
    lab.labels = s.labels !== false;
    lab.autoSave = s.autoSave !== false;
    lab.cycleSeconds = cycles.includes(s.cycleSeconds) ? s.cycleSeconds : 0;
    lab.morphSeconds = morphs.includes(s.morphSeconds) ? s.morphSeconds : 2;
    lab.selected = null;
    lab.view = 'farm';
    changed();
  }
  function autosave() {
    if (!lab.autoSave || !dirty) return;
    try {
      globalThis.localStorage?.setItem(storeKey, JSON.stringify(serialize()));
      dirty = false;
    } catch {}
  }
  function canPlant(x, z) {
    return (
      Math.abs(x) < 6.3 && Math.abs(z) < 4.75 && lab.plants.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 >= 1.02 ** 2)
    );
  }
  function plant(x, z, crop = lab.crop, growth = 0) {
    if (lab.plants.length >= 240 || !canPlant(x, z)) return false;
    const p = { id: lab.nextId++, crop, x, z, growth, rotation: 0, seed: Math.random() * 80 };
    lab.plants.push(p);
    lab.selected = p.id;
    return true;
  }
  function harvest(all = false) {
    const selected = lab.plants.find((p) => p.id === lab.selected),
      targets = all ? lab.plants.filter((p) => p.growth >= 1) : selected?.growth >= 1 ? [selected] : [];
    if (!targets.length) {
      tell('No hay cultivos listos.', 'No crops are ready.');
      return;
    }
    const ids = new Set(targets.map((p) => p.id));
    lab.plants = lab.plants.filter((p) => !ids.has(p.id));
    lab.harvested += ids.size;
    if (ids.has(lab.selected)) lab.selected = null;
    changed();
    tell('Cultivo recolectado.', 'Crop harvested.');
  }
  function demo() {
    if (lab.view !== 'farm') home([11, 14, 19], [0, 0.4, 0]);
    lab.view = 'farm';
    for (let i = 0; i < 8; i++) {
      let placed = false;
      for (let z = -3.5; z <= 3.5 && !placed; z += 1.4)
        for (let x = -5.4; x <= 5.4 && !placed; x += 1.4)
          placed = plant(x, z, i, [0.04, 0.12, 0.2, 0.08, 0.34, 0.26, 0.16, 0.1][i]);
    }
    changed();
  }
  function view() {
    lab.view = lab.view === 'farm' ? 'catalog' : 'farm';
    lab.selected = null;
    home(lab.view === 'farm' ? [11, 14, 19] : [3, 5, 12], [0, 0.4, 0]);
    changed();
  }
  function toggle(key) {
    lab[key] = !lab[key];
    changed();
  }
  function cycle(key, values) {
    lab[key] = values[(values.indexOf(lab[key]) + 1) % values.length];
    changed();
  }
  const item = (id, label, action, extra = {}) => ({ id, label, action, ...extra });
  function pages() {
    const p = lab.plants.find((x) => x.id === lab.selected),
      on = (v) => (v ? language('Sí', 'On') : language('No', 'Off'));
    return [
      {
        id: 'plot',
        label: language('Parcela', 'Plot'),
        items: [
          item(
            'view',
            lab.view === 'farm' ? language('Ver etapas', 'View stages') : language('Ver parcela', 'View plot'),
            view
          ),
          item(
            'mode',
            language('Modo', 'Mode') +
              ': ' +
              (lab.mode === 'plant' ? language('Plantar', 'Plant') : language('Seleccionar', 'Select')),
            () => {
              lab.mode = lab.mode === 'plant' ? 'select' : 'plant';
              paint();
            }
          ),
          item('demo', language('Añadir muestra', 'Add samples'), demo),
          item('harvest-all', language('Recolectar todo', 'Harvest all'), () => harvest(true)),
          item('pause', lab.paused ? language('Reanudar', 'Resume') : language('Pausar', 'Pause'), () =>
            toggle('paused')
          ),
          item('speed', '×' + lab.speed, () => cycle('speed', speeds))
        ]
      },
      ...[0, 1].map((page) => ({
        id: 'crops-' + page,
        label: language('Cultivos', 'Crops') + ' ' + (page + 1),
        items: crops.slice(page * 4, page * 4 + 4).map((c, i) => {
          const index = page * 4 + i;
          return item(
            'crop-' + c[0],
            name(index),
            () => {
              lab.crop = index;
              changed();
            },
            { primary: lab.crop === index, detail: duration(index) + ' s' }
          );
        })
      })),
      {
        id: 'selected',
        label: language('Selección', 'Selection'),
        items: p
          ? [
              item('selected-name', name(p.crop) + ' · ' + Math.floor(p.growth * 100) + '%', () => {}, {
                detail: language('Seleccionado', 'Selected')
              }),
              item('growth', language('Crecimiento', 'Growth'), () => {}, {
                value: p.growth,
                adjust: (v) => {
                  p.growth = clamp(v, 0, 1);
                  changed();
                }
              }),
              item('harvest', language('Recolectar', 'Harvest'), () => harvest(), { disabled: p.growth < 1 }),
              item('deselect', language('Deseleccionar', 'Deselect'), () => {
                lab.selected = null;
                changed();
              })
            ]
          : [item('none', language('Toca un cultivo', 'Tap a crop'), () => {})]
      },
      {
        id: 'growth-settings',
        label: language('Crecimiento', 'Growth'),
        items: [
          item(
            'cycle',
            language('Ciclo', 'Cycle') +
              ': ' +
              (lab.cycleSeconds ? lab.cycleSeconds + ' s' : language('Original', 'Original')),
            () => cycle('cycleSeconds', cycles)
          ),
          item(
            'morph',
            language('Transición', 'Transition') +
              ': ' +
              (lab.morphSeconds ? lab.morphSeconds + ' s' : language('Completa', 'Full')),
            () => cycle('morphSeconds', morphs)
          ),
          item('snap', language('Cuadrícula', 'Snap') + ': ' + on(lab.snap), () => toggle('snap')),
          item('labels', language('Avisos', 'Labels') + ': ' + on(lab.labels), () => toggle('labels')),
          item('autosave', language('Autoguardado', 'Autosave') + ': ' + on(lab.autoSave), () => {
            toggle('autoSave');
            if (lab.autoSave) autosave();
          })
        ]
      },
      {
        id: 'files',
        label: language('Parcela y ajustes', 'Plot and settings'),
        items: [
          item('save', language('Guardar JSON', 'Save JSON'), () => saveJSON('Bioma_Cultivos_Parcela.json', serialize())),
          item('load', language('Cargar JSON', 'Load JSON'), async () => {
            try {
              const data = await loadJSON();
              if (closed || data === null) return;
              restore(data);
              tell('Parcela recuperada.', 'Plot restored.');
            } catch {
              tell('No se pudo cargar la parcela.', 'Could not load plot.');
            }
          }),
          item(
            'clear',
            language('Vaciar parcela', 'Clear plot'),
            async () => {
              if (!lab.plants.length) return;
              if ((await confirm(language('¿Vaciar la parcela?', 'Clear the plot?'))) && !closed) {
                lab.plants = [];
                lab.selected = null;
                changed();
              }
            },
            { danger: true }
          ),
          item('quality', language('Calidad', 'Quality') + ': ' + lab.quality, () => {
            cycle('quality', ['low', 'medium', 'high']);
            quality(lab.quality);
            shadows(lab.quality !== 'low');
          }),
          item('fullscreen', language('Pantalla completa', 'Fullscreen'), () => fullscreen())
        ]
      },
      {
        id: 'display',
        label: language('Vista', 'Display'),
        items: [
          item('grid', language('Rejilla', 'Grid') + ': ' + on(grid.visible), () => {
            grid.visible = !grid.visible;
            paint();
          }),
          item('wind', language('Viento', 'Wind') + ': ' + on(wind), () => {
            wind = !wind;
            paint();
          }),
          item(
            'clear-local',
            language('Borrar guardado local', 'Clear local save'),
            async () => {
              if (!(await confirm(language('¿Borrar el guardado local?', 'Delete local save?'))) || closed) return;
              try {
                globalThis.localStorage?.removeItem(storeKey);
                lab.autoSave = false;
                dirty = false;
                paint();
                tell('Guardado local borrado.', 'Local save deleted.');
              } catch {
                tell('No se pudo borrar el guardado.', 'Could not delete the save.');
              }
            },
            { danger: true }
          )
        ]
      }
    ];
  }
  function tap(raycaster) {
    if (closed || lab.view !== 'farm') return;
    let best = null,
      distance = Infinity;
    const point = new THREE.Vector3();
    for (const b of roster.pickBounds()) {
      const box = new THREE.Box3(
        new THREE.Vector3(b.x - b.radius, b.y, b.z - b.radius),
        new THREE.Vector3(b.x + b.radius, b.y + b.height, b.z + b.radius)
      );
      if (raycaster.ray.intersectBox(box, point)) {
        const d = point.distanceToSquared(raycaster.ray.origin);
        if (d < distance) {
          distance = d;
          best = b;
        }
      }
    }
    if (best) {
      lab.selected = Number(best.id);
      changed('selected');
      return;
    }
    if (lab.mode !== 'plant') {
      lab.selected = null;
      changed();
      return;
    }
    const ground = raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), point);
    if (!ground) return;
    const x = lab.snap ? Math.round(point.x / 1.25) * 1.25 : point.x,
      z = lab.snap ? Math.round(point.z) : point.z;
    if (plant(x, z)) changed();
    else tell('Espacio ocupado o parcela llena.', 'Space occupied or plot full.');
  }
  function key(event) {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'Space') {
      toggle('paused');
      event.preventDefault?.();
    } else if (event.key?.toLowerCase() === 'h') harvest();
    else if (/^[1-8]$/.test(event.key)) {
      lab.crop = Number(event.key) - 1;
      changed();
    } else if (event.key === 'Escape' && lab.selected !== null) {
      lab.selected = null;
      changed();
    }
  }
  function update(dt) {
    if (closed) return;
    if (wind && Number.isFinite(dt) && dt > 0) windClock.value += Math.min(1, dt);
    if (lab.view === 'farm' && !lab.paused && Number.isFinite(dt) && dt > 0) {
      const step = Math.min(1, dt) * lab.speed,
        p = lab.plants.find((x) => x.id === lab.selected),
        before = p ? Math.floor(p.growth * 100) : -1;
      lab.clock += step;
      for (const p of lab.plants) p.growth = Math.min(1, p.growth + step / duration(p.crop));
      if (lab.plants.length) {
        dirty = true;
        sync();
        if (p && Math.floor(p.growth * 100) !== before) paint();
      }
    }
    saveAge += Math.max(0, Math.min(1, dt || 0));
    if (saveAge >= 2.5) {
      saveAge = 0;
      autosave();
    }
  }
  function dispose() {
    if (closed) return;
    autosave();
    closed = true;
    local.abort();
    signal.removeEventListener('abort', onAbort);
    roster?.dispose();
    for (const x of ownedBridges) x.dispose();
    for (const x of images) x.close();
    ownedBridges.clear();
    images.clear();
  }
  try {
    const bridgeLoader = async (abortSignal) => {
      const response = await fetch(assetUrl('/content/crop-bridges.json'), { signal: abortSignal });
      if (!response.ok) throw Error('Bridge catalogue unavailable');
      return loadCropBridges(await response.json(), async (url) => {
        const value = await glb(url, abortSignal);
        disposeTree(value.scene);
        return value;
      });
    };
    const pack = assetUrl.cropPages?.();
    roster = createWebGpuCropRoster({
      scene,
      state,
      renderer,
      sampleGroundHeight: () => 0,
      confirmedClock: { node: windClock },
      catalogueURL: assetUrl('/content/models.json'),
      loadCropModel: (descriptor, abortSignal) => pack ? pack.stages(abortSignal) : glb(descriptor.url, abortSignal),
      loadBridgeData: pack ? pack.bridges : bridgeLoader,
      onError: () => tell('No se pudo cargar un cultivo.', 'Could not load a crop.')
    });
    signal.throwIfAborted();
    await roster.prepare();
    signal.throwIfAborted();
    if (closed) throw new DOMException('Cancelled', 'AbortError');
    try {
      const old = globalThis.localStorage?.getItem(storeKey);
      if (old) restore(JSON.parse(old));
    } catch {}
    home([11, 14, 19], [0, 0.4, 0]);
    sync();
    return {
      pages,
      update,
      tap,
      key,
      dispose,
      hint: () =>
        lab.view === 'catalog'
          ? name(lab.crop) + '  ·  ' + language('5 etapas', '5 stages')
          : !lab.plants.length
            ? language('Toca la parcela para plantar ', 'Tap the plot to plant ') + name(lab.crop).toLowerCase()
            : null
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
