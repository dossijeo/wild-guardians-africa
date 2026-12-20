import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Scene, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { createLab } from '../src/ui/wild-ui/labs/walls.js';
import { labPanel } from '../src/ui/wild-ui/labs/panel.js';
import { viewport, hit, controls } from '../src/ui/wild-ui/controls.js';
import { bridgeGrowth } from '../src/ui/wild-ui/labs/crops.js';
import { BoxGeometry, Group, Mesh } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { createWebGpuCenterDestructionTemplate } from '../src/rendering/webgpu-center-destruction.js';
test('real Bastión assets, controls, collapse, save/load, atlas and cleanup', async () => {
  const originalFetch = globalThis.fetch,
    originalBitmap = globalThis.createImageBitmap;
  let closed = 0,
    exported = null,
    imported = null,
    lateConfirm = false,
    finishConfirm,
    homes = 0;
  globalThis.fetch = async (p) => {
    try {
      return new Response(await readFile('public' + p), { status: 200 });
    } catch {
      return new Response('', { status: 404 });
    }
  };
  globalThis.createImageBitmap = async () => ({
    width: 1024,
    height: 1024,
    close() {
      closed++;
    }
  });
  const scene = new Scene(),
    camera = new PerspectiveCamera(38),
    orbit = { target: new Vector3() },
    notifications = [],
    controller = new AbortController();
  let lab;
  try {
    lab = await createLab({
      scene,
      camera,
      orbit,
      assetUrl: (x) => x,
      signal: controller.signal,
      refresh() {},
      say: (es, en) => es,
      notify: (s) => notifications.push(s),
      home(eye, target) {
        homes++;
        camera.position.fromArray(eye);
        orbit.target.fromArray(target);
      },
      saveJSON: (_name, value) => {
        exported = value;
      },
      loadJSON: async () => imported,
      confirm: () =>
        lateConfirm
          ? new Promise((r) => {
              finishConfirm = r;
            })
          : Promise.resolve(true),
      shadows() {}
    });
    const all = lab.pages();
    assert(all.length >= 5);
    assert(all.every((p) => p.items.length <= 6));
    const ids = all.flatMap((p) => p.items.map((x) => x.id));
    assert.equal(new Set(ids).size, ids.length);
    assert(all.flatMap((p) => p.items).every((x) => typeof x.action === 'function'));
    const find = (id) =>
      lab
        .pages()
        .flatMap((p) => p.items)
        .find((x) => x.id === id);
    find('export').action();
    assert.equal(exported.format, 'bastion.scene');
    assert(exported.pieces.length > 0);
    assert(exported.pieces.some((p) => p.kind === 'gate'));
    await find('clear').action();
    find('export').action();
    assert.equal(exported.pieces.length, 0);
    imported = {
      format: 'bastion.scene',
      version: 4,
      settings: { hp: { adobe: 300 }, impact: 100 },
      camera: { theta: 0.4, elev: 0.8, size: 12, x: 2, z: 3 },
      pieces: [{ id: 7, material: 'adobe', kind: 'wall', x: 0, z: 0, angle: 0, scaleX: 1, health: 1 }]
    };
    await find('import').action();
    find('export').action();
    assert(Math.abs(exported.camera.theta - 0.4) < 1e-8);
    assert(Math.abs(exported.camera.size - 12) < 1e-8);
    assert.equal(exported.camera.x, 2);
    assert.equal(exported.camera.z, 3);
    imported = {
      format: 'bastion.scene',
      version: 4,
      pieces: [{ id: 4, material: 'unknown', kind: 'wall', x: 0, z: 0, angle: 0, scaleX: 1, health: 1 }]
    };
    await find('import').action();
    find('export').action();
    assert.equal(exported.pieces[0].id, 7, 'invalid import preserves the existing scene');
    assert(notifications.length > 0);
    const pieceMesh = () => {
      let m;
      scene.traverse((o) => {
        if (o.userData.wallId === 7) m = o;
      });
      return m;
    };
    assert(pieceMesh());
    find('inspect').action();
    lab.tap({ intersectObjects: () => [{ object: pieceMesh() }] });
    find('health').adjust(0.75);
    lab.update(3, 3);
    let morphMesh;
    scene.traverse((o) => {
      if (o.userData.wallId === 7 && o.geometry.morphAttributes.position?.length && o.material.polygonOffset !== true)
        morphMesh = o;
    });
    assert(morphMesh);
    const manifest = JSON.parse(await readFile('public/library/walls/bastion-assets.json', 'utf8')),
      raw = manifest.pieces.adobe_intacto,
      bridge = raw.morph.adobe_danado;
    const floats = async (ref) => {
      const b = await readFile('public' + ref.url);
      return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    };
    const ints = async (ref) => {
      const b = await readFile('public' + ref.url);
      return new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    };
    const source = await floats(raw.p),
      target = await floats(bridge.p),
      indices = await ints(raw.i),
      regions = await ints(raw.faceRegions),
      vi = indices[0],
      root = raw.regions[regions[0]].root,
      peer = bridge.peers[regions[0]],
      v = morphMesh.morphTargetInfluences;
    const smooth = (x) => {
        x = Math.max(0, Math.min(1, x));
        return x * x * x * (x * (x * 6 - 15) + 10);
      },
      t = smooth(0.5),
      weight = Math.sqrt(Math.max(0, 1 - smooth((t - 0.5) * 2)));
    for (let c = 0; c < 3; c++) {
      const actual =
          morphMesh.geometry.attributes.position.array[c] +
          morphMesh.geometry.morphAttributes.position.reduce((sum, a, i) => sum + a.array[c] * v[i], 0),
        expected =
          root[c] +
          (peer[c] - root[c]) * t +
          (source[vi * 3 + c] + (target[vi * 3 + c] - source[vi * 3 + c]) * t - (root[c] + (peer[c] - root[c]) * t)) *
            weight;
      assert(Math.abs(actual - expected) < 1e-4);
    }
    find('health').adjust(0);
    assert(find('inspect-repair').disabled, 'collapse cannot be interrupted by repair');
    find('export').action();
    assert(exported.pieces[0].collapse, 'collapse is persisted');
    imported = {
      format: 'bastion.scene',
      version: 4,
      settings: { hp: { adobe: 300 }, impact: 100 },
      pieces: [{ id: 7, material: 'adobe', kind: 'wall', x: 0, z: 0, angle: 0, scaleX: 1, health: 1 }]
    };
    await find('import').action();
    find('hit').action();
    for (let i = 0; i < 3; i++) {
      lab.tap({ intersectObjects: () => [{ object: pieceMesh() }] });
      lab.update(0.2, 0);
    }
    find('export').action();
    assert(exported.pieces[0].collapse);
    assert.equal(exported.pieces[0].health, 0); // third hit starts its timed collapse
    lab.update(2, 2);
    find('export').action();
    assert.equal(exported.pieces[0].health, 0);
    assert.equal(exported.pieces[0].collapse, undefined);
    find('repair').action();
    lab.tap({ intersectObjects: () => [{ object: pieceMesh() }] });
    find('export').action();
    assert.equal(exported.pieces[0].health, 1);
    find('undo').action();
    find('export').action();
    assert.equal(exported.pieces[0].health, 0);
    find('atlas').action();
    let atlas = 0,
      atlasMesh;
    scene.traverse((o) => {
      if (String(o.userData.wallId).startsWith('atlas-')) {
        atlas++;
        atlasMesh = o;
      }
    });
    assert.equal(atlas, 20);
    const noticeCount = notifications.length;
    lab.tap({ intersectObjects: () => [{ object: atlasMesh }] });
    assert.equal(notifications.length, noticeCount + 1);
    find('draw').action();
    await find('clear').action();
    const ray = (x, z) => new Raycaster(new Vector3(x, 10, z), new Vector3(0, -1, 0));
    assert(lab.dragStart(ray(-4, 0)));
    lab.dragMove(ray(4, 0));
    lab.dragEnd(ray(4, 0));
    find('export').action();
    assert(exported.pieces.length >= 3);
    await find('clear').action();
    find('setting-smooth').action();
    assert(lab.dragStart(ray(-4, -4)));
    for (const [x, z] of [
      [4, -4],
      [4, 4],
      [-4, 4],
      [-4, -4]
    ])
      lab.dragMove(ray(x, z));
    lab.dragEnd(ray(-4, -4));
    find('export').action();
    assert(
      exported.pieces.some((p) => p.kind === 'gate'),
      'closed stroke creates a gate'
    );
    lateConfirm = true;
    const pending = find('demo').action(),
      beforeHomes = homes;
    controller.abort();
    finishConfirm(true);
    await pending;
    assert.equal(homes, beforeHomes, 'late confirmation cannot touch the next scene');
    assert.equal(scene.children.length, 0);
    assert.equal(closed, 1);
    lab.dispose();
    assert.equal(closed, 1);
  } finally {
    lab?.dispose();
    globalThis.fetch = originalFetch;
    globalThis.createImageBitmap = originalBitmap;
  }
});

test('failed or cancelled loading releases the host scene', async () => {
  const originalFetch = globalThis.fetch,
    originalBitmap = globalThis.createImageBitmap;
  try {
    const scene = new Scene(),
      camera = new PerspectiveCamera();
    globalThis.fetch = async () => new Response('', { status: 404 });
    await assert.rejects(createLab({ scene, camera, assetUrl: (x) => x }), /asset 404/);
    assert.equal(scene.children.length, 0);
    const controller = new AbortController(),
      second = new Scene();
    let binarySeen = false;
    globalThis.fetch = async (p) => {
      if (p.endsWith('.bin') && !binarySeen) {
        binarySeen = true;
        controller.abort();
      }
      try {
        return new Response(await readFile('public' + p), { status: 200 });
      } catch {
        return new Response('', { status: 404 });
      }
    };
    globalThis.createImageBitmap = async () => {
      throw Error('must not decode after cancellation');
    };
    await assert.rejects(createLab({ scene: second, camera, assetUrl: (x) => x, signal: controller.signal }));
    assert.equal(second.children.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.createImageBitmap = originalBitmap;
  }
});

test('Lab controls stay reachable in landscape and portrait, including a safe default for destructive actions', () => {
  const pages = Array.from({ length: 7 }, (_, i) => ({
    id: String(i),
    label: 'Page ' + i,
    items: Array.from({ length: 6 }, (_, j) => ({ id: 'i' + j, action() {} }))
  }));
  const actions = new Proxy({}, { get: () => () => {} });
  for (const [w, h] of [
    [640, 320],
    [1280, 800],
    [1024, 768],
    [390, 680],
    [393, 851],
    [768, 1024]
  ]) {
    const view = viewport(w, h);
    for (const mode of [{}, { chooser: true }, { question: 'Clear?' }, { hidden: true }]) {
      const { items } = labPanel(view, { say: (s) => s, pages, actions, pageId: '0', ...mode });
      const buttons = items.filter((item) => item.action);
      for (const item of buttons) {
        const { x, y, w, h } = item;
        assert(x >= 0 && y >= 0 && x + w <= view.width + 0.01 && y + h <= view.height + 0.01, item.id);
        assert.equal(hit(items, x + w / 2, y + h / 2), item);
        for (const peer of buttons)
          if (item !== peer)
            assert(
              x + w <= peer.x || peer.x + peer.w <= x || y + h <= peer.y || peer.y + peer.h <= y,
              item.id + ' vs ' + peer.id
            );
      }
      if (mode.question) {
        const input = controls({ change() {}, back() {} });
        input.set(items);
        assert.equal(input.state().focus, 'lab-cancel');
      }
    }
  }
});

test('Crop preview never rewinds growth across a stage or changes the harvest deadline', () => {
  for (const seconds of [60, 150, 3600])
    for (const morph of [0, 0.8, 2, 8]) {
      let last = 0;
      for (let i = 0; i <= 1000; i++) {
        const age = bridgeGrowth(i / 1000, seconds, 120, morph);
        assert(age >= last && age <= 120);
        last = age;
      }
      assert.equal(last, 120);
    }
});

test('Destruction lab controls modify the live emitter and leave the normal instance independent', () => {
  const scene = new Group(),
    source = new Mesh(new BoxGeometry(4, 3, 4), new MeshStandardNodeMaterial());
  scene.add(source);
  const template = createWebGpuCenterDestructionTemplate({
    gltf: { scene },
    building: { seed: 123 },
    renderer: { library: {} }
  });
  const editor = {},
    lab = template.instantiate(null, editor),
    normal = template.instantiate();
  try {
    const { effects, body, interior } = editor;
    assert.equal(lab.group.children[0], body);
    assert.notEqual(body.material, normal.group.children[0].material);
    assert.equal(interior.value, 0.31);
    const burst = () => effects.burst([0, 2, 0], [0, 1, 0]);
    effects.setOptions({ smoke: false, debris: false, embers: false, density: 0.65 });
    burst();
    assert.equal(effects.smoke.length + effects.debris.length, 0);
    effects.setOptions({ smoke: true, debris: true, embers: true, density: 0.65 });
    burst();
    assert(effects.smoke.some((p) => p.kind === 2) && effects.debris.length);
    lab.update({ status: 'ruined', hp: 0, maxHp: 100 });
    assert.equal(body.visible, false);
    assert.equal(normal.group.children[0].visible, true);
  } finally {
    template.dispose();
    source.geometry.dispose();
    source.material.dispose();
  }
});
