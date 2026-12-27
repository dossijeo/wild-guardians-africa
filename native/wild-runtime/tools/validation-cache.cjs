'use strict';
// Private validation copies only. Never clean a CMake output or the runtime being packaged.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {runtimeAssets} = require('../campaign-physics/preflight-embedded.cjs');
const join = path.join;
const receipt = 'validation-stage.json', app = 'wild-campaign-app.exe';
const engines = {
  nodeSha256: 'engine/node.exe',
  v8HostSha256: 'engine/wild-v8.exe',
  v8LibrarySha256: 'mini_racer.dll'
};
const payload = new Set([
  'engine/campaign.cjs', 'engine/wild-embedded.js', 'engine/wild-rules.js', 'engine/wild-campaign-physics.js',
  'engine/wild-campaign-physics.mjs', 'engine/wild-campaign-physics.wasm', 'engine/spatial-savanna.wasm',
  'engine/content/worker-center-templates.json', 'engine/content/destruction.json', 'engine/icudtl.dat',
  'engine/mini_racer.dll', 'licenses/node.txt', 'licenses/mini-racer.txt'
]);
function regular(file, directory = false) {
  const stat = fs.lstatSync(file);
  if (directory ? !stat.isDirectory() : !stat.isFile()) throw Error('Not a regular entry: ' + file);
  return stat;
}
function inventory(dir, source, type) {
  const marker = regular(join(dir, receipt));
  const files = [], folders = [];
  let bytes = 0;
  function walk(rel) {
    const current = join(dir, rel);
    regular(current, true);
    const entries = fs.readdirSync(current, {withFileTypes: true});
    if (rel === 'private-profile' && entries.length) throw Error('profile in use');
    for (const e of entries) {
      const key = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) {
        if (key !== 'private-profile' && !fs.existsSync(join(source, key)))
          throw Error('extra folder ' + key);
        walk(key);
        continue;
      }
      const file = join(dir, key), st = regular(file);
      if (st.mtimeMs > marker.mtimeMs) throw Error('newer file ' + key);
      if (key !== receipt && key !== app && key !== engines[type] && !payload.has(key)) {
        if (!runtimeAssets.includes(key.split('/')[0]) || !fs.existsSync(join(source, key)))
          throw Error('extra file ' + key);
        regular(join(source, key));
      }
      bytes += st.size;
      files.push({file, st});
    }
    folders.push(current);
  }
  walk('');
  regular(join(dir, 'private-profile'), true);
  const r = JSON.parse(fs.readFileSync(join(dir, receipt), 'utf8'));
  if (r.profile !== 'private-profile' || r.engine?.version !== 1 || !Array.isArray(r.engine.files) ||
      !r.engine.files.length || !engines[type])
    throw Error('invalid receipt');
  for (const e of r.engine.files) {
    if (!payload.has('engine/' + e.path)) throw Error('unexpected engine entry');
    const file = join(dir, 'engine', e.path);
    if (regular(file).size !== e.size ||
        crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== e.sha256)
      throw Error('changed engine file ' + e.path);
  }
  for (const [key, digest] of [[app, r.exeSha256], [engines[type], r[type]]]) {
    const file = join(dir, key);
    regular(file);
    if (crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== digest)
      throw Error('changed binary ' + key);
  }
  return {files, folders, bytes};
}
function prune(web, apply = false) {
  const root = join(path.resolve(web), '.cache', 'sdl3-phase3'),
        source = join(root, 'menu4', 'bin', 'Release');
  for (const dir of [path.dirname(root), root, source]) {
    regular(dir, true);
    if (path.relative(dir, fs.realpathSync.native(dir))) throw Error('Redirected cache ' + dir);
  }
  const stages = [], results = [];
  for (const e of fs.readdirSync(root, {withFileTypes: true})) {
    if (!/^SDL[0-9]{3,5}[a-z]$/.test(e.name) || !e.isDirectory()) continue;
    const dir = join(root, e.name), file = join(dir, receipt);
    try {
      regular(dir, true);
      const time = regular(file).mtimeMs, r = JSON.parse(fs.readFileSync(file, 'utf8'));
      const keys = Object.keys(engines).filter(k => typeof r[k] === 'string' && /^[a-f0-9]{64}$/.test(r[k]));
      if (keys.length === 1 && r.profile === 'private-profile' && r.engine?.version === 1 &&
          /^[a-f0-9]{64}$/.test(r.exeSha256) && fs.existsSync(join(dir, app)))
        stages.push({dir, name: e.name, time, type: keys[0]});
    } catch { /* Missing or unfinished stage. */
    }
  }
  stages.sort((a, b) => b.time - a.time);
  const protectedTypes = new Set();
  for (const [index, s] of stages.entries()) {
    const latest = !protectedTypes.has(s.type);
    protectedTypes.add(s.type);
    if (latest || index < 3 || Date.now() - s.time < 4 * 3600000 || fs.existsSync(join(s.dir, '.keep')))
      continue;
    let plan;
    try {
      plan = inventory(s.dir, source, s.type);
    } catch (e) {
      results.push({stage: s.name, skip: e.message});
      continue;
    }
    const result = {stage: s.name, files: plan.files.length, logicalBytes: plan.bytes, applied: false};
    results.push(result);
    if (!apply) continue;
    // Unlink only inspected files. Neither junctions nor unexpected children are traversed on removal.
    // On Windows a running campaign locks the executable, so try that first.
    plan.files.sort((a, b) => Number(b.file === join(s.dir, app)) - Number(a.file === join(s.dir, app)));
    if (fs.existsSync(join(s.dir, '.keep')) || fs.readdirSync(join(s.dir, 'private-profile')).length)
      continue;
    for (const {file, st} of plan.files) {
      if (path.relative(file, fs.realpathSync.native(file))) throw Error('Redirected file ' + file);
      const now = regular(file);
      if (now.ino !== st.ino || now.size !== st.size || now.mtimeMs !== st.mtimeMs)
        throw Error('Changed ' + file);
      fs.unlinkSync(file);
    }
    for (const dir of plan.folders) fs.rmdirSync(dir);
    result.applied = true;
  }
  return results;
}
module.exports = {prune};
if (require.main === module) {
  const [web, mode, ...extra] = process.argv.slice(2);
  if (!web || !['--preview', '--apply'].includes(mode) || extra.length)
    throw Error('validation-cache.cjs <web-workspace> --preview|--apply');
  console.log(JSON.stringify(prune(web, mode === '--apply')));
}
