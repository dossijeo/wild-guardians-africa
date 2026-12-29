'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {audit, peImports} = require('./audit-embedded.cjs');
function pe(importName) {
  const b = Buffer.alloc(1024);
  b.writeUInt16LE(0x5a4d, 0);
  b.writeUInt32LE(128, 0x3c);
  b.writeUInt32LE(0x4550, 128);
  b.writeUInt16LE(0x8664, 132);
  b.writeUInt16LE(1, 134);
  b.writeUInt16LE(240, 148);
  const o = 152;
  b.writeUInt16LE(0x20b, o);
  b.writeUInt32LE(16, o + 108);
  const sec = o + 240;
  b.writeUInt32LE(512, sec + 8);
  b.writeUInt32LE(0x1000, sec + 12);
  b.writeUInt32LE(512, sec + 16);
  b.writeUInt32LE(512, sec + 20);
  if (importName) {
    b.writeUInt32LE(0x1000, o + 120);
    b.writeUInt32LE(40, o + 124);
    b.writeUInt32LE(0x1040, 512 + 12);
    b.write(importName + '\0', 576, 'ascii');
  }
  return b;
}
const {test} = require('node:test');
test('C++ SDL package is self contained and selects the native host only', async t => {
  const {runtimeAssets} = require('./preflight-embedded.cjs');
  const {stageNative, stageRelease} = require('./stage-native.cjs');
  const {readMember} = require('../resources/stage.cjs');
  const root = fs.mkdtempSync(path.join(process.env.WG_BETA_TMP || require('node:os').tmpdir(), 'wild-cpp-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const assets = path.join(root, 'art'), app = path.join(root, 'app.exe'), out = path.join(root, 'out');
  fs.mkdirSync(assets);
  const put = (name, data = name) => fs.writeFileSync(path.join(assets, name), data);
  for (const name of runtimeAssets) {
    if (path.extname(name)) put(name);
    else fs.mkdirSync(path.join(assets, name));
  }
  for (const name of require('./web-resources.cjs').resources) put('motion-packs/' + name);
  put('SDL3.dll', pe());
  put('world/biome0.wgl');
  put('ambient/sound.opus');
  put('licenses/meshoptimizer.txt');
  put('licenses/node.txt');
  put('mini_racer.dll');
  put('wild-native.exe');
  put('engine.js');
  const check = () => stageNative(app, assets, out);
  for (const [dll, reason] of [['mini_racer.dll', /script host/], ['node.dll', /Node import/],
                               ['SDL3.dll', /NativeSession executable/]]) {
    fs.writeFileSync(app, pe(dll));
    assert.throws(check, reason);
  }
  const exe = pe('SDL3.dll');
  exe.write('Wild Engine NativeSession WGP1\0', 800);
  fs.writeFileSync(app, exe);
  put('world/legacy.wasm');
  assert.throws(check, /runtime input/);
  fs.unlinkSync(path.join(assets, 'world/legacy.wasm'));
  assert.throws(() => stageNative(app, assets, path.join(assets, 'inside')), /inside runtime/);
  assert(stageNative(app, assets, '--preflight').files > 22);
  fs.mkdirSync(path.join(assets, 'world', 'actors'));
  const broken = 'world/actors/youngMale.wga';
  put(broken, 'WGA1');
  for (const dest of ['--preflight', out]) {
    await assert.rejects(stageRelease(app, assets, dest), /WGA1: truncated header/);
    assert(!fs.existsSync(out));
  }
  fs.unlinkSync(path.join(assets, broken));
  assert(!fs.existsSync(out));
  assert.equal(check().authority, 'NativeSession');
  assert.throws(check, /EEXIST/);
  assert(readMember(path.join(out, 'world/biome0.wrs'), 'biome0.wgl').equals(Buffer.from('world/biome0.wgl')));
  assert.equal(readMember(path.join(out, 'world/actors/lion.wrs'), 'lion.wgm2').toString(), 'motion-packs/lion.wgm2');
  assert.deepEqual(fs.readdirSync(path.join(out, 'private-profile')), []);
  for (const name of ['engine', 'mini_racer.dll', 'wild-native.exe', 'engine.js', 'licenses/node.txt'])
    assert(!fs.existsSync(path.join(out, name)));
  for (const name of ['wild-campaign-app.exe', 'licenses/meshoptimizer.txt', 'ambient/audio.wrs', 'validation-stage.json'])
    assert(fs.existsSync(path.join(out, name)));
});
test('Audit embedded dependency inventory, imports and omitted files', t => {
  const temp =
      fs.mkdtempSync(path.join(process.env.WG_BETA_TMP || require('node:os').tmpdir(), 'wild-audit-'));
  t.after(() => fs.rmSync(temp, {recursive: true, force: true}));
  const app = path.join(temp, 'app'), pkg = path.join(temp, 'package'), system = path.join(temp, 'system');
  fs.mkdirSync(app);
  fs.mkdirSync(pkg);
  fs.mkdirSync(system);
  function put(root, rel, data) {
    const f = path.join(root, ...rel.split('/'));
    fs.mkdirSync(path.dirname(f), {recursive: true});
    fs.writeFileSync(f, data);
  }

  const dll = pe();
  put(app, 'mini_racer.dll', dll);
  put(app, 'wild-campaign-app.exe', pe('mini_racer.dll'));
  put(pkg, 'mini_racer-0.14.1.data/purelib/py_mini_racer/mini_racer.dll', dll);
  put(pkg, 'mini_racer-0.14.1.dist-info/METADATA', 'Version: 0.14.1\n');
  for (const f
           of ['engine/icudtl.dat', 'engine/wild-rules.js', 'engine/wild-embedded.js',
               'engine/wild-campaign-physics.js', 'engine/wild-campaign-physics.wasm',
               'engine/spatial-savanna.wasm', 'engine/spatial-simd.wasm', 'engine/content/destruction.json',
               'engine/content/worker-center-templates.json', 'licenses/mini-racer.txt',
               'motion-packs/recovery.bin', 'motion-packs/recovery.json'])
    put(app, f, 'x');
  for (const a of ['warthog', 'hyena', 'lion', 'rhino', 'buffalo'])
    for (const s of ['wgm2', 'wgs1', 'wgc1', 'recovery.wgs1']) put(app, `motion-packs/${a}.${s}`, 'x');
  let r = audit(app, pkg, system);
  assert(r.ok, JSON.stringify(r.errors));
  assert.equal(r.pe.find(p => p.path.endsWith('.exe')).imports[0].source, 'package');
  for (const f of ['world/three.module.js', 'engine/legacy.cjs', 'tutorial/extra.mjs',
                   'media/addon.node', 'opening/helper.dll', 'world/helper.exe']) {
    put(app, f, 'unexpected');
    const result = audit(app, pkg, system);
    assert(!result.ok && result.errors.some(x => x.includes('unexpected executable or script: ' + f)));
    fs.unlinkSync(path.join(app, ...f.split('/')));
  }
  assert(audit(app, pkg, system).ok);
  put(app, 'engine/node.exe', pe());
  r = audit(app, pkg, system);
  assert(!r.ok && r.errors.some(x => x.includes('Node')));
  fs.unlinkSync(path.join(app, 'engine/node.exe'));
  put(app, 'wild-campaign-app.exe', pe('missing.dll'));
  r = audit(app, pkg, system);
  assert(!r.ok && r.errors.some(x => x.includes('unresolved')));
  put(system, 'missing.dll', 'x');
  // Resolving every DLL is insufficient if the executable is the comparison host.
  r = audit(app, pkg, system);
  assert(!r.ok && r.errors.some(x => x.includes('missing MiniRacer import')));
  assert(!r.errors.some(x => x.includes('unresolved')));
  put(app, 'wild-campaign-app.exe', pe('MINI_RACER.DLL'));
  assert(audit(app, pkg, system).ok);
  put(app, 'wild-campaign-app.exe', pe('node.dll'));
  put(system, 'node.dll', 'x');
  assert(audit(app, pkg, system).errors.some(x => x.includes('Node')));
  put(app, 'wild-campaign-app.exe', pe('mini_racer.dll'));
  put(app, 'mini_racer.dll', pe('missing.dll'));
  assert(audit(app, pkg, system).errors.some(x => x.includes('differs')));
  put(app, 'mini_racer.dll', dll);
  fs.unlinkSync(path.join(app, 'motion-packs/lion.wgm2'));
  assert(!audit(app, pkg, system).ok);
  assert.throws(() => peImports(Buffer.from('not a PE')));
});
test('Delay-loaded DLLs and incomplete import tables', () => {
  const bad = pe();
  bad.writeUInt32LE(17, 152 + 108);
  assert.throws(() => peImports(bad), /truncated PE data directories/);
  const b = pe();
  const opt = 152;
  b.writeUInt32LE(0x1000, opt + 112 + 13 * 8);
  b.writeUInt32LE(64, opt + 116 + 13 * 8);
  b.writeUInt32LE(1, 512);
  b.writeUInt32LE(0x1040, 516);
  b.write('delayed.dll\0', 576, 'ascii');
  assert.deepEqual(peImports(b), {imports: [], delayImports: ['delayed.dll']});
  b.writeUInt32LE(32, opt + 116 + 13 * 8);
  assert.throws(() => peImports(b), /unterminated/);
});

test('Check only selected files before staging an embedded campaign', t => {
  const {checkAssets, checkBinary, runtimeAssets} = require('./preflight-embedded.cjs');
  const root =
      fs.mkdtempSync(path.join(process.env.WG_BETA_TMP || require('node:os').tmpdir(), 'wild-inputs-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const put = (name, data) => fs.writeFileSync(path.join(root, name), data);
  for (const name of runtimeAssets) {
    if (path.extname(name))
      put(name, name === 'SDL3.dll' ? pe() : 'asset');
    else
      fs.mkdirSync(path.join(root, name));
  }
  put('licenses/node.txt', 'not shipped');
  put('node.exe', pe());
  assert.equal(checkAssets(root).files, 4);
  for (const name
           of ['world/Node.EXE', 'media/libnode.dll', 'motion-packs/legacy.cjs', 'tutorial/three.module.js',
               'opening/helper.dll']) {
    put(name, 'unexpected');
    assert.throws(() => checkAssets(root), /Unexpected executable/);
    fs.unlinkSync(path.join(root, name));
  }
  put('SDL3.dll', pe('node.dll'));
  assert.throws(() => checkAssets(root), /Unexpected Node import/);
  put('application.exe', pe('mini_racer.dll'));
  const {preflight} = require('./preflight-embedded.cjs');
  const app = path.join(root, 'application.exe');
  checkBinary(app);
  put('application.exe', pe('SDL3.dll'));
  assert.throws(() => preflight(app), /missing MiniRacer import/);
  put('application.exe', pe('LIBNODE.DLL'));
  assert.throws(() => checkBinary(path.join(root, 'application.exe')), /Unexpected Node import/);
});
