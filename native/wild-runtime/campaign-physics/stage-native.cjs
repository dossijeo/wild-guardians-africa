'use strict';
// A single executable owns the session. Tools, reference engines and existing
// profiles in the build tree are deliberately outside the runtime allowlist.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {checkAssets, checkBinary, copyRuntime} = require('./preflight-embedded.cjs');
const wrs = require('../resources/stage.cjs');
const {resources} = require('./web-resources.cjs');

function nativeHost(app, assets) {
  function imports(file) {
    const {imports, delayImports} = checkBinary(file);
    const all = [...imports, ...delayImports].map(name => name.toLowerCase());
    if (all.some(name => /^(mini_racer|(?:lib)?v8.*|webview2loader)\.dll$/.test(name)))
      throw Error('Unexpected script host in ' + file);
    return all;
  }
  if (!imports(app).includes('sdl3.dll') ||
      !fs.readFileSync(app).includes(Buffer.from('Wild Engine NativeSession WGP1\0')))
    throw Error('Expected the SDL NativeSession executable');
  imports(path.join(assets, 'SDL3.dll'));
  const inventory = checkAssets(assets, file => {
    if (/\.(wasm|v8|js\.map)$/i.test(file) || /^icudtl\.dat$/i.test(path.basename(file))) throw Error('Unexpected runtime input: ' + file);
  });
  for (const name of resources) {
    const entry = fs.lstatSync(path.join(assets, 'motion-packs', name));
    if (!entry.isFile() || !entry.size) throw Error('Missing motion data: ' + name);
  }
  return inventory;
}

function stageNative(app, assets, dest, verifyWorkerBank) {
  const inventory = nativeHost(app, assets);
  if (verifyWorkerBank) {
    for (const id of ['youngMale', 'youngFemale', 'olderMale', 'olderFemale'])
      verifyWorkerBank(id, fs.readFileSync(path.join(assets, 'world', 'actors', id + '.wga')));
  }
  if (dest === '--preflight') return inventory;
  if (!path.isAbsolute(dest)) throw Error('Expected absolute destination');
  const output = path.join(fs.realpathSync(path.dirname(dest)), path.basename(dest));
  const rel = path.relative(fs.realpathSync(assets), output);
  if (!rel || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep)))
    throw Error('Output inside runtime inputs');
  fs.mkdirSync(output);
  // finish() checks every WRS member against its original loose file.
  copyRuntime(assets, output, wrs.planner(assets, output));
  const exe = path.join(output, 'wild-campaign-app.exe');
  fs.copyFileSync(app, exe, fs.constants.COPYFILE_EXCL);
  const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const exeSha256 = digest(exe);
  if (exeSha256 !== digest(app)) throw Error('Native host copy mismatch');
  fs.mkdirSync(path.join(output, 'private-profile'));
  const receipt = {profile: 'private-profile', authority: 'NativeSession', exeSha256};
  fs.writeFileSync(path.join(output, 'validation-stage.json'), JSON.stringify(receipt, null, 2) + '\n', {flag:'wx'});
  return receipt;
}
// Both CMake entry points validate the same banks as the WebGPU release.
// The synchronous inventory test uses a minimal tree with no actor assets.
async function stageRelease(app, assets, dest) {
  const {verifyWorkerBank} = await import('../actors/verify-worker-bank.mjs');
  return stageNative(app, assets, dest, verifyWorkerBank);
}
module.exports = {stageNative, stageRelease};
if (require.main === module) {
  if (process.argv.length !== 5) {
    console.error('usage: stage-native.cjs <app> <runtime> <new-directory|--preflight>');
    process.exitCode = 1;
  } else
    stageRelease(...process.argv.slice(2)).then(console.log, e => {
      console.error(e.message);
      process.exitCode = 1;
    });
}
