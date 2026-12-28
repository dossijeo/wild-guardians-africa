'use strict';
// A separate playable tree. No mutable game or profile files are shared with the reference.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {runtimeAssets,selected,preflight}=require('./preflight-embedded.cjs');
const args = process.argv.slice(2);
const embedded = args[5] === '--embedded';
const checkOnly = embedded && args[6] === '--preflight';
if (args.length !== 7 || (!embedded && args[5] !== '--node-comparison') ||
    args.some(arg => !arg.trim()) || (!checkOnly && args[6].startsWith('--')))
  throw Error('usage: stage-app.cjs <app> <runtime> <engine> <runner> <licenses> ' +
              '(--embedded <new-directory|--preflight> | --node-comparison <new-directory>)');
const [app, assets, engine, runner, license] = args.slice(0, 5).map(p => path.resolve(p));
const output = checkOnly ? null : path.resolve(args[6]);
if (!checkOnly && fs.existsSync(output)) throw Error('Campaign output already exists');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const manifest = JSON.parse(fs.readFileSync(path.join(engine, 'stage-manifest.json'), 'utf8'));
if (embedded) require('../tools/audit-host-sources.cjs').audit(engine);
const expected = new Set(
    embedded ?
        [
          'wild-rules.js', 'wild-embedded.js', 'wild-campaign-physics.js', 'wild-campaign-physics.wasm',
          'spatial-savanna.wasm', 'spatial-simd.wasm', 'content/destruction.json', 'content/worker-center-templates.json'
        ] :
        [
          'campaign.cjs', 'wild-campaign-physics.wasm', 'wild-campaign-physics.mjs', 'spatial-savanna.wasm',
          'content/destruction.json', 'content/worker-center-templates.json'
        ]);
if (manifest.version !== 1 || !Array.isArray(manifest.files)) throw Error('Invalid campaign manifest');
for (const entry of manifest.files) {
  if (!expected.delete(entry.path)) throw Error('Unexpected campaign file');
  const file = path.join(engine, entry.path);
  if (!fs.lstatSync(file).isFile() || fs.statSync(file).size !== entry.size || hash(file) !== entry.sha256)
    throw Error('Changed campaign resource: ' + entry.path);
}
if (expected.size) throw Error('Incomplete campaign manifest');
if (embedded) {
  const inventory = preflight(app,assets,engine,runner,license,hash);
  if(checkOnly){
    console.log('Private embedded inputs verified. No package written.', inventory);
    return;
  }
}
for (const parent of [engine, assets]) {
  const rel = path.relative(parent, output);
  if (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep))
    throw Error('Output inside inputs');
}
fs.mkdirSync(output);
function copy(file, name) {
  const dst = path.join(output, name);
  fs.mkdirSync(path.dirname(dst), {recursive: true});
  fs.copyFileSync(file, dst, fs.constants.COPYFILE_EXCL);
  return dst;
}
const wrs = require('../resources/stage.cjs');
const plan = embedded && process.env.WILD_STAGE_WRS === '1' ? wrs.planner(assets, output) : null;
for (const name of runtimeAssets) {
  fs.cpSync(path.join(assets, name), path.join(output, name), {
    recursive: true,
    errorOnExist: true,
    force: false,
    filter: file => selected(name,file) && (!plan || plan.include(file))
  });
}
if (plan) plan.finish();
for (const entry of manifest.files) {
  const dst = copy(path.join(engine, entry.path), path.join('engine', entry.path));
  if (hash(dst) !== entry.sha256) throw Error('Copy mismatch: ' + entry.path);
}
const exe = copy(app, 'wild-campaign-app.exe'),
      runtime = copy(runner, embedded ? 'mini_racer.dll' : 'engine/node.exe');
if (embedded) {
  const dir = path.join(license, 'mini_racer-0.14.1.data/purelib/py_mini_racer');
  if (hash(runtime) !== '9a63534671beffc351e025b8a53b4cfd95c172841b1b8b1cc99b40c9dc706b37') throw Error('V8 DLL mismatch');
  copy(path.join(dir, 'icudtl.dat'), 'engine/icudtl.dat');
  copy(path.join(license, 'mini_racer-0.14.1.dist-info/licenses/LICENSE'), 'licenses/mini-racer.txt');
  for (const name of require('./web-resources.cjs').resources) {
    const motion = path.join('motion-packs', name);
    const archive = plan && wrs.group('motion-packs/' + name);
    const digest = archive ? crypto.createHash('sha256').update(wrs.readMember(path.join(output, archive), name)).digest('hex') :
                             hash(path.join(output, motion));
    if (hash(path.join(engine, motion)) !== digest)
      throw Error('Motion package mismatch');
  }
} else
  copy(license, 'licenses/node.txt');
fs.mkdirSync(path.join(output, 'private-profile'));
const receipt = {
  profile: 'private-profile',
  exeSha256: hash(exe),
  [embedded ? 'v8LibrarySha256' : 'nodeSha256']: hash(runtime),
  engine: manifest
};
if (embedded) {
  receipt.host = require('./verify-embedded.cjs').verify(output, license, receipt);
  const report = require('./audit-embedded.cjs').audit(output, license);
  if (!report.ok) throw Error('Embedded package: ' + report.errors.join('; '));
  console.log('Embedded binaries (bytes)', report.totals.runtime);
  for (const warning of report.warnings) console.warn(warning);
}
fs.writeFileSync(
    path.join(output, 'validation-stage.json'), JSON.stringify(receipt, null, 2) + '\n', {flag: 'wx'});
console.log('Campaign app with private profile verified at', output);
