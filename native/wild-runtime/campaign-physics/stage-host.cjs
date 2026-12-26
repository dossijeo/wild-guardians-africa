'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'),
      cp = require('node:child_process');

const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const [rootArg, wasmArg, outArg, sourceArg] = process.argv.slice(2);
if (!outArg || process.argv.length > 6)
  throw Error('usage: stage-host.cjs <web-root> <wasm-build> <new-dir> [game-source-root]');
const root = fs.realpathSync(rootArg), wasm = fs.realpathSync(wasmArg), out = path.resolve(outArg);
const runtime = __dirname;
if (fs.existsSync(out)) throw Error('output already exists');
const names = ['wild-campaign-physics.mjs', 'wild-campaign-physics.wasm'];
const inputs = names.map(n => fs.readFileSync(path.join(wasm, n)));
if (!inputs[0].length || !inputs[0].includes(Buffer.from('wild-campaign-physics.wasm')))
  throw Error('invalid solver module');
if (!WebAssembly.validate(inputs[1]) || inputs[1].length < 8 ||
    !inputs[1].subarray(0, 8).equals(Buffer.from([0, 97, 115, 109, 1, 0, 0, 0])))
  throw Error('invalid solver wasm');
const built = cp.spawnSync(
    process.execPath, [path.join(runtime, 'build-host.cjs'), root, out, sourceArg || root],
    {encoding: 'utf8', windowsHide: true});
if (built.stdout) process.stdout.write(built.stdout);
if (built.stderr) process.stderr.write(built.stderr);
if (built.error || built.status !== 0) throw built.error || Error('build-host failed');
const receipt = JSON.parse(fs.readFileSync(path.join(out, 'campaign.inputs.json'), 'utf8'));
if (receipt.remainingThreeRapierBeastPaths.length || receipt.wildActors !== false ||
    hash(fs.readFileSync(path.join(out, 'campaign.cjs'))) !== receipt.sha256)
  throw Error('invalid build receipt');
fs.unlinkSync(path.join(out, 'campaign.inputs.json'));
for (let i = 0; i < names.length; i++) fs.writeFileSync(path.join(out, names[i]), inputs[i], {flag: 'wx'});
const files = [
  'campaign.cjs', 'spatial-savanna.wasm', 'content/destruction.json', 'content/worker-center-templates.json',
  ...names
].sort();
const entries = files.map(name => {
  const b = fs.readFileSync(path.join(out, ...name.split('/')));
  if (!b.length) throw Error('empty resource: ' + name);
  return {path: name, size: b.length, sha256: hash(b)};
});
fs.writeFileSync(
    path.join(out, 'stage-manifest.json'), JSON.stringify({version: 1, files: entries}, null, 2) + '\n',
    {flag: 'wx'});
for (const entry of entries) {
  const b = fs.readFileSync(path.join(out, ...entry.path.split('/')));
  if (b.length !== entry.size || hash(b) !== entry.sha256) throw Error('verification failed: ' + entry.path);
}
console.log('Staged and verified', entries.length, 'files');
