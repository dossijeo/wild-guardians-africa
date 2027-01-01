import rules from '../../../../native/wild-runtime/lab-rules.json' with {type:'json'};
import { BufferAttribute, Raycaster, Vector3, Box3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createWebGpuCenterDestructionTemplate } from '../../../rendering/webgpu-center-destruction.js';
const english = Object.fromEntries(rules.houses.map(([id,,name])=>[id,name]));
const threshold = rules.houseCollapseDamage,
  collapseSeconds = rules.houseCollapseSeconds,
  clamp = (x) => Math.max(0, Math.min(1, x));
function releaseSource(root) {
  const geo = new Set(),
    mats = new Set(),
    maps = new Set(),
    images = new Set();
  root?.traverse((o) => {
    if (o.geometry) geo.add(o.geometry);
    for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
      mats.add(m);
      for (const v of Object.values(m))
        if (v?.isTexture) {
          maps.add(v);
          if (v.image?.close) images.add(v.image);
        }
    }
  });
  for (const g of geo) g.dispose();
  for (const m of mats) m.dispose();
  for (const t of maps) t.dispose();
  for (const i of images) i.close();
}
export async function createLab({
  scene,
  camera,
  orbit,
  renderer,
  assetUrl,
  signal,
  refresh = () => {},
  say = (es) => es,
  notify = () => {},
  home = () => {},
  quality = () => {},
  shadows = () => {},
  fullscreen = () => {}
}) {
  if (!scene?.isScene || !camera?.isCamera || !renderer?.library || typeof assetUrl !== 'function')
    throw TypeError('Invalid destruction host');
  // This is the same optimized source used to bake the world's progressive meshes.
  const response = await fetch(assetUrl('/content/destruction.json'), { signal });
  if (!response.ok) throw Error('Building catalogue HTTP ' + response.status);
  const { buildings } = await response.json();
  const controller = new AbortController(),
    abort = () => {
      controller.abort();
      dispose();
    };
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) controller.abort();
  let lastShown = -1,
    closed = false,
    loading = false,
    generation = 0,
    model = null,
    item = null,
    template = null,
    editor = null,
    originalNormals = null,
    repairNormals = null,
    initialSites = null,
    initialFxSites = null,
    active = 0,
    damage = 0,
    playing = false,
    collapsing = false,
    collapseAt = 0,
    collapseSpeed = 1,
    collapseFrom = threshold,
    duration = 24,
    time = 0,
    smoke = true,
    debris = true,
    embers = true,
    interior = true,
    repair = false,
    density = 0.65,
    clickDamage = true,
    auto = false,
    shadow = renderer.shadowMap?.enabled ?? true,
    level = 'medium',
    pattern = 0;
  const oldAuto = orbit?.autoRotate;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const changed = () => {
    if (!closed) refresh();
  };
  const text = (es, en) => say(es, en);
  const stop = () => {
    playing = false;
  };
  function releaseEditor() {
    originalNormals = repairNormals = null;
    editor = null;
  }
  function setupEditor(nextEditor) {
    editor = nextEditor;
    initialSites = structuredClone(editor.kernel.hitSites);
    initialFxSites = structuredClone(editor.effects.hitSites);
    const geom = editor.body.geometry;
    originalNormals = geom.getAttribute('normal');
    repairNormals = new BufferAttribute(editor.kernel.repairNormals, 3);
    applyEditor();
  }
  function applyEditor() {
    if (!editor) return;
    editor.effects.configure(level);
    editor.effects.setOptions({ smoke, debris, embers, density });
    editor.interior.value = interior ? 0.31 : 1;
    const normal = repair ? repairNormals : originalNormals;
    if (editor.body.geometry.getAttribute('normal') !== normal) {
      editor.body.geometry.setAttribute('normal', normal);
      editor.body.material.needsUpdate = true;
    }
  }
  function releaseModel() {
    releaseEditor();
    if (item) {
      scene.remove(item.group);
      item.dispose();
      item = null;
    }
    template?.dispose();
    template = null;
    releaseSource(model?.scene);
    model = null;
  }
  function entity() {
    return {
      status: damage >= 0.9998 ? 'ruined' : collapsing ? 'collapsing' : 'intact',
      hp: 100 * (1 - damage),
      maxHp: 100,
      collapseRemaining: collapsing ? collapseSeconds * (1 - (damage - threshold) / (1 - threshold)) : 0
    };
  }
  function sync() {
    if (item) {
      item.update(entity(), time);
      item.prepare(camera);
    }
  }
  function reset() {
    damage = 0;
    playing = false;
    collapsing = false;
    collapseAt = 0;
    collapseSpeed = 1;
    if (editor) {
      for (let i = 0; i < initialSites.length; i++) {
        editor.kernel.hitSites[i] = structuredClone(initialSites[i]);
        editor.effects.hitSites[i] = structuredClone(initialFxSites[i]);
      }
      editor.kernel.setDamage(0);
      editor.invalidate();
    }
    sync();
    changed();
  }
  function startCollapse() {
    if (damage >= 0.9998 || collapsing) return;
    damage = Math.max(damage, threshold);
    collapseFrom = damage;
    collapseAt = 0;
    collapseSpeed = 1;
    collapsing = true;
    playing = false;
    sync();
    changed();
  }
  function setDamage(v) {
    if (collapsing) return;
    playing = false;
    damage = Math.min(threshold, clamp(v));
    if (damage >= threshold) startCollapse();
    else {
      sync();
      changed();
    }
  }
  function frame() {
    if (!item) return;
    item.group.updateMatrixWorld(true);
    const box = new Box3().setFromObject(editor.body),
      center = box.getCenter(new Vector3()),
      size = box.getSize(new Vector3()),
      radius = Math.max(8, size.x, size.y, size.z);
    home([center.x + radius * 1.35, center.y + radius * 0.9, center.z + radius * 1.65], [center.x, center.y, center.z]);
  }
  async function select(index) {
    if (loading || collapsing || closed) return;
    loading = true;
    changed();
    const ticket = ++generation;
    let gltf,
      nextTemplate,
      nextItem,
      nextEditor = {};
    try {
      if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      const b = buildings[index],
        url = assetUrl(b.url),
        response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const bytes = await response.arrayBuffer();
      if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      gltf = await loader.parseAsync(
        bytes,
        new URL('.', new URL(url, globalThis.location?.href ?? 'http://localhost/')).href
      );
      if (closed || ticket !== generation || controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      nextTemplate = createWebGpuCenterDestructionTemplate({
        gltf,
        building: { ...b, seed: b.seed + pattern * 9719 },
        renderer
      });
      nextItem = nextTemplate.instantiate(null, nextEditor);
      if (closed || controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      releaseModel();
      model = gltf;
      template = nextTemplate;
      item = nextItem;
      gltf = nextTemplate = nextItem = null;
      active = index;
      scene.add(item.group);
      setupEditor(nextEditor);
      reset();
      frame();
    } catch (e) {
      nextItem?.dispose();
      nextTemplate?.dispose();
      releaseSource(gltf?.scene);
      if (e.name !== 'AbortError' && !closed)
        notify(text('No se pudo cargar el edificio', 'Could not load building') + ': ' + e.message);
      if ((!model || editor === nextEditor) && !closed) throw e;
    } finally {
      loading = false;
      changed();
    }
  }
  function hit(point, normal) {
    if (!item || damage >= 0.9998) return;
    if (collapsing) {
      editor.effects.burst(point, normal);
      collapseSpeed = Math.min(2.2, collapseSpeed + 0.35);
      return;
    }
    stop();
    const sites = editor.kernel.hitSites;
    let nearest = null,
      dist = Infinity;
    for (const site of sites) {
      const d = Math.hypot(...point.map((v, i) => v - site.p[i]));
      if (d < Math.max(0.8, (site.radius ?? 0) * 0.85) && d < dist && (site.radius ?? 0) > 0.02) {
        nearest = site;
        dist = d;
      }
    }
    let slot;
    if (nearest) {
      slot = sites.indexOf(nearest);
      nearest.maxRadius = Math.min(3.8, nearest.maxRadius + 0.28);
      nearest.birth = Math.min(nearest.birth, damage - 0.03);
    } else {
      slot = sites.findIndex((site) => (site.radius ?? 0) < 0.02);
      if (slot < 0) slot = sites.reduce((m, site, i) => ((site.radius ?? 0) < (sites[m].radius ?? 0) ? i : m), 0);
      sites[slot] = {
        p: [...point],
        n: [...normal],
        birth: damage - 0.025,
        maxRadius: 2.5,
        manual: true,
        minRadius: 0.45,
        emission: 0,
        lastRadius: 0
      };
    }
    editor.effects.hitSites[slot] = structuredClone(sites[slot]);
    editor.effects.burst(point, normal);
    editor.invalidate();
    setDamage(damage + 0.075);
  }
  function tap(raycaster) {
    if (!clickDamage || !item || !raycaster) return;
    item.group.updateMatrixWorld(true);
    const hitResult = raycaster.intersectObject(editor.body, false)[0];
    if (hitResult) {
      const point = item.group.worldToLocal(hitResult.point.clone()).toArray(),
        normal = hitResult.face?.normal?.toArray() ?? [0, 1, 0];
      hit(point, normal);
    }
  }
  function randomHit() {
    if (!item) return;
    const ray = new Raycaster(),
      target = new Vector3();
    item.group.getWorldPosition(target);
    target.y += 2;
    ray.set(camera.position, new Vector3().subVectors(target, camera.position).normalize());
    const found = ray.intersectObject(editor.body, false)[0];
    if (found) {
      const p = item.group.worldToLocal(found.point.clone()).toArray();
      hit(p, found.face?.normal?.toArray() ?? [0, 1, 0]);
    } else notify(text('Gira la cámara y pulsa el edificio', 'Turn the camera and tap the building'));
  }
  function newPattern() {
    if (!model || loading || collapsing) return;
    const next = createWebGpuCenterDestructionTemplate({
        gltf: model,
        building: { ...buildings[active], seed: buildings[active].seed + ++pattern * 9719 },
        renderer
      }),
      nextEditor = {},
      replacement = next.instantiate(null, nextEditor);
    releaseEditor();
    scene.remove(item.group);
    item.dispose();
    template.dispose();
    template = next;
    item = replacement;
    scene.add(item.group);
    setupEditor(nextEditor);
    reset();
  }
  function pages() {
    const t = text,
      blocked = loading || collapsing;
    return [
      {
        id: 'destruction',
        label: t('Destrucción', 'Destruction'),
        items: [
          {
            id: 'damage',
            label: t('Daño', 'Damage'),
            detail: Math.round(damage * 100) + '%',
            value: damage,
            disabled: blocked,
            action: () => {},
            adjust: setDamage
          },
          {
            id: 'play',
            label: playing ? t('Pausar', 'Pause') : t('Reproducir', 'Play'),
            disabled: loading || collapsing || damage >= 1,
            primary: true,
            action: () => {
              playing = !playing;
              changed();
            }
          },
          { id: 'hit', label: t('Añadir impacto', 'Add impact'), disabled: loading || damage >= 1, action: randomHit },
          {
            id: 'collapse',
            label: t('Derrumbar', 'Collapse'),
            disabled: loading || collapsing || damage >= 1,
            danger: true,
            action: startCollapse
          },
          { id: 'reset', label: t('Reconstruir', 'Rebuild'), disabled: loading, action: reset },
          {
            id: 'duration',
            label: t('Duración', 'Duration'),
            detail: Math.round(duration) + ' s',
            value: (duration - 8) / 52,
            disabled: blocked,
            action: () => {},
            adjust: (v) => {
              duration = 8 + 52 * clamp(v);
              changed();
            }
          }
        ]
      },
      {
        id: 'buildings',
        label: t('Edificios', 'Buildings'),
        items: buildings.map((b, i) => ({
          id: 'building-' + b.culture,
          label: t(b.name, english[b.culture]),
          detail: i === active ? t('Actual', 'Current') : undefined,
          disabled: blocked || i === active,
          action: () => select(i)
        }))
      },
      {
        id: 'effects',
        label: t('Efectos', 'Effects'),
        items: [
          {
            id: 'smoke',
            label: t('Humo', 'Smoke'),
            detail: smoke ? t('Sí', 'On') : t('No', 'Off'),
            action: () => {
              smoke = !smoke;
              applyEditor();
              changed();
            }
          },
          {
            id: 'debris',
            label: t('Fragmentos', 'Debris'),
            detail: debris ? t('Sí', 'On') : t('No', 'Off'),
            action: () => {
              debris = !debris;
              applyEditor();
              changed();
            }
          },
          {
            id: 'tap',
            label: t('Pulsar para dañar', 'Tap to damage'),
            detail: clickDamage ? t('Sí', 'On') : t('No', 'Off'),
            action: () => {
              clickDamage = !clickDamage;
              changed();
            }
          },
          {
            id: 'shadows',
            label: t('Sombras', 'Shadows'),
            detail: shadow ? t('Sí', 'On') : t('No', 'Off'),
            action: () => {
              shadow = !shadow;
              shadows(shadow);
              changed();
            }
          },
          {
            id: 'orbit',
            label: t('Órbita automática', 'Auto orbit'),
            detail: auto ? t('Sí', 'On') : t('No', 'Off'),
            action: () => {
              auto = !auto;
              if (orbit) orbit.autoRotate = auto;
              changed();
            }
          },
          { id: 'fullscreen', label: t('Pantalla completa', 'Fullscreen'), action: fullscreen }
        ]
      },
      {
        id: 'pattern',
        label: t('Distribución', 'Pattern'),
        items: [
          { id: 'new-pattern', label: t('Nueva distribución', 'New pattern'), disabled: blocked, action: newPattern },
          {
            id: 'smoke-density',
            label: t('Densidad de humo', 'Smoke density'),
            detail: Math.round(density * 100) + '%',
            value: (density - 0.1) / 0.9,
            action: () => {},
            adjust: (v) => {
              density = 0.1 + 0.9 * clamp(v);
              applyEditor();
              changed();
            }
          }
        ]
      },
      {
        id: 'options',
        label: t('Ajustes', 'Settings'),
        items: [
          ...['low', 'medium', 'high'].map((q) => ({
            id: 'quality-' + q,
            label: t(
              { low: 'Baja', medium: 'Media', high: 'Alta' }[q],
              { low: 'Low', medium: 'Medium', high: 'High' }[q]
            ),
            detail: q === level ? '✓' : undefined,
            action: () => {
              level = q;
              quality(q);
              applyEditor();
              changed();
            }
          })),
          {
            id: 'interior',
            label: t('Interior oscuro', 'Dark interior'),
            detail: interior ? t('Sí', 'On') : t('No', 'Off'),
            action: () => {
              interior = !interior;
              applyEditor();
              changed();
            }
          },
          {
            id: 'wall-repair',
            label: t('Corrección de paredes', 'Wall normal repair'),
            detail: repair ? t('Sí', 'On') : t('No', 'Off'),
            action: () => {
              repair = !repair;
              applyEditor();
              changed();
            }
          },
          {
            id: 'embers',
            label: t('Brasas', 'Embers'),
            detail: embers ? t('Sí', 'On') : t('No', 'Off'),
            action: () => {
              embers = !embers;
              applyEditor();
              changed();
            }
          }
        ]
      }
    ];
  }
  function update(dt, elapsed) {
    if (closed) return;
    if (!Number.isFinite(dt) || dt < 0) return;
    time = Number.isFinite(elapsed) ? elapsed : time + dt;
    if (collapsing) {
      collapseAt = Math.min(collapseSeconds, collapseAt + dt * collapseSpeed);
      damage = collapseFrom + ((1 - collapseFrom) * collapseAt) / collapseSeconds;
      if (collapseAt === collapseSeconds) {
        damage = 1;
        collapsing = false;
        changed();
      }
    } else if (playing) {
      damage = Math.min(threshold, damage + (dt * threshold) / Math.max(0.1, duration - collapseSeconds));
      if (damage >= threshold) startCollapse();
    }
    sync();
    const shown = Math.floor(damage * 100);
    if (shown !== lastShown) {
      lastShown = shown;
      changed();
    }
  }
  function key(event) {
    if (event?.code === 'KeyR') {
      reset();
      return true;
    }
    if (event?.code === 'Space' && !collapsing && damage < 1) {
      playing = !playing;
      changed();
      return true;
    }
    return false;
  }
  function dispose() {
    if (closed) return;
    closed = true;
    generation++;
    controller.abort();
    signal?.removeEventListener('abort', abort);
    if (orbit) orbit.autoRotate = oldAuto;
    releaseModel();
  }
  try {
    await select(0);
    if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    return { pages, update, tap, key, dispose };
  } catch (e) {
    dispose();
    throw e;
  }
}
