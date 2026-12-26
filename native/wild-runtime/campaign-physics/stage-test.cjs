const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process'),
      assert = require('node:assert/strict');
const stage = path.join(__dirname, 'stage-host.cjs');
const [root, wasm, packs, file] = process.argv.slice(2).map(p => path.resolve(p));
if (!file) throw Error('usage: stage-test.cjs <web-root> <wasm-build> <packs> <raid-motion.json>');
const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'wild-stage-'));
try {
  const out = path.join(tmp, 'salida á prueba');
  function call(w, o) {
    return cp.spawnSync(process.execPath, [stage, root, w, o], {encoding: 'utf8', timeout: 90000});
  }
  let r = call(wasm, out);
  if (r.status !== 0) throw Error(r.stderr || r.stdout);
  console.log(r.stdout);
  const manifest = JSON.parse(fs.readFileSync(path.join(out, 'stage-manifest.json')));
  assert.equal(manifest.files.length, 6);
  assert(!JSON.stringify(manifest).includes(root));
  assert.notEqual(call(wasm, out).status, 0);
  const missing = path.join(tmp, 'missing');
  fs.mkdirSync(missing);
  assert.notEqual(call(missing, path.join(tmp, 'missing-out')).status, 0);
  fs.copyFileSync(
      path.join(wasm, 'wild-campaign-physics.mjs'), path.join(missing, 'wild-campaign-physics.mjs'));
  fs.writeFileSync(path.join(missing, 'wild-campaign-physics.wasm'), 'bad');
  assert.notEqual(call(missing, path.join(tmp, 'bad-out')).status, 0);
  console.log('PASS staging, space/accent, existing output, missing and corrupt wasm');
  const save = fs.readFileSync(file, 'utf8');
  const env = {...process.env, WG_CAMPAIGN_PHYSICS: out, WG_MOTION_PACKS: packs};
  delete env.WG_CAMPAIGN_FRAMES;
  const run = cp.spawnSync(process.execPath, [path.join(out, 'campaign.cjs')], {
    input: JSON.stringify(
               {action: 'start', snapshot: save, nativeAnimals: 1, traceImpact: 1, impactMetadataOnly: 1}) +
        '\n',
    env,
    encoding: 'utf8',
    timeout: 90000,
    maxBuffer: 32 << 20
  });
  if (run.status !== 0) throw Error('host start failed ' + run.stderr + ' ' + run.stdout.slice(0, 1000));
  const reply = JSON.parse(run.stdout.trim());
  assert(!reply.error && reply.impactOwners && reply.day > 0);
  console.log('PASS real host start day', reply.day);
  const out2 = path.join(tmp, 'repetida');
  r = call(wasm, out2);
  if (r.status !== 0) throw Error(r.stderr || r.stdout);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out2, 'stage-manifest.json'))), manifest);
  console.log('PASS reproducible manifest');
} finally {
  fs.rmSync(tmp, {recursive: true, force: true});
}
