'use strict';
// Exercise the package entry points without building or copying the game.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {spawnSync} = require('node:child_process');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {runtimeAssets} = require('./preflight-embedded.cjs');

const tmp = fs.mkdtempSync(path.join(process.env.WG_BETA_TMP || os.tmpdir(), 'wild-host-'));
const cmake = process.argv[2] || 'cmake';
function invoke(exe, args, expected) {
  const result = spawnSync(exe, args, {cwd: tmp, encoding: 'utf8', windowsHide: true});
  if (result.error) throw result.error;
  if (expected) {
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, expected);
  } else {
    assert.equal(result.status, 0, result.stderr);
  }
}
try {
  // Invalid requests must fail before any build targets or input scans.
  const config = (flags, reason) => invoke(cmake,
      [...flags, '-P', path.join(__dirname, 'campaign-stage.cmake')], reason);
  config(['-DWILD_V8_COMPARISON_DIR=app', '-DWILD_CAMPAIGN_WASM_DIR=physics'], /requires WILD_V8_ROOT/);
  config(['-DWILD_CAMPAIGN_APP_DIR=app', '-DWILD_V8_ROOT=v8'], /require WILD_CAMPAIGN_WASM_DIR/);
  config(['-DWILD_NODE_COMPARISON_DIR=node-app', '-DWILD_V8_ROOT=v8'], /requires a separate build/);

  const args = ['app.exe', 'assets', 'engine', 'runner.exe', 'license'];
  const run = (tail, reason) => invoke(process.execPath,
      [path.join(__dirname, 'stage-app.cjs'), ...args, ...tail], reason);
  for (const tail of [['out'], ['--typo', 'out'], ['--node-comparison', '--preflight'],
                      ['--embedded', '--typo'], ['--embedded', '--preflight', 'out']])
    run(tail, /usage: stage-app/);
  assert.deepEqual(fs.readdirSync(tmp), []);

  // Tiny comparison fixture, with no executable content.
  function write(name) {
    const file = path.join(tmp, name);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, name);
    return {size: name.length, sha256: createHash('sha256').update(name).digest('hex')};
  }
  for (const name of runtimeAssets)
    write('assets/' + name + (path.extname(name) ? '' : '/test.txt'));
  write('license');
  const app = write('app.exe'), runner = write('runner.exe');
  const files = ['campaign.cjs', 'wild-campaign-physics.wasm', 'wild-campaign-physics.mjs',
                 'spatial-savanna.wasm', 'content/destruction.json', 'content/worker-center-templates.json']
                    .map(p => ({path: p, ...write('engine/' + p)}));
  const engine = {version: 1, files};
  fs.writeFileSync(path.join(tmp, 'engine/stage-manifest.json'), JSON.stringify(engine));
  run(['--node-comparison', 'out']);
  const receipt = JSON.parse(fs.readFileSync(path.join(tmp, 'out/validation-stage.json'), 'utf8'));
  assert.deepEqual(receipt, {profile: 'private-profile', exeSha256: app.sha256,
                             nodeSha256: runner.sha256, engine});
  assert.equal(fs.readFileSync(path.join(tmp, 'out/engine/node.exe'), 'utf8'), 'runner.exe');
  run(['--node-comparison', 'out'], /already exists/);
  run(['--embedded', 'out'], /already exists/);
  console.log('Verified explicit host selection and comparison receipt');
} finally {
  fs.rmSync(tmp, {recursive: true, force: true});
}
