'use strict';
// Check only the assets selected for packaging. The build directory may
// contain a side-by-side reference executable and unrelated developer tools.
const fs = require('node:fs'), path = require('node:path');
const {nodeRuntime, peImports, checkHostImports} = require('./audit-embedded.cjs');
const {verifyOrigin} = require('./verify-embedded.cjs');
const runtimeAssets = [
  'ambient', 'defense', 'gameplay-music', 'loading', 'media', 'motion-packs', 'opening', 'tutorial', 'world',
  'wild-labs.wgl', 'wild-menu.wgn', 'wild-ui.wgu', 'SDL3.dll', 'licenses'
];
function selected(root, file) {
  if (fs.lstatSync(file).isSymbolicLink()) throw Error('Unexpected runtime link: ' + file);
  // Incremental builds may still contain PCM from before the Opus migration.
  if (file.endsWith('.wav') && fs.existsSync(file.slice(0, -4) + '.opus')) return false;
  if (root === 'gameplay-music' && /^[ab]$/.test(path.basename(file)) &&
      fs.existsSync(file + '.wrs') && fs.statSync(file).isDirectory()) return false;
  return root !== 'licenses' || !['node.txt', 'three.txt', 'rapier.txt'].includes(path.basename(file));
}
function checkBinary(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || !stat.size) throw Error('Invalid runtime binary: ' + file);
  const found = peImports(fs.readFileSync(file));
  const {imports, delayImports} = found;
  for (const name of [...imports, ...delayImports])
    if (nodeRuntime.test(name)) throw Error('Unexpected Node import in ' + file + ': ' + name);
  return found;
}
function checkAssets(assets, checkFile) {
  let files = 0, bytes = 0;
  function walk(root, file) {
    if (!selected(root, file)) return;
    const stat = fs.lstatSync(file);
    if (stat.isDirectory()) {
      if (file === path.join(assets, root) && path.extname(root)) throw Error('Expected file: ' + file);
      for (const child of fs.readdirSync(file)) walk(root, path.join(file, child));
      return;
    }
    if (!stat.isFile() || (file === path.join(assets, root) && (!path.extname(root) || !stat.size)))
      throw Error('Invalid runtime asset: ' + file);
    const name = path.basename(file);
    if (nodeRuntime.test(name) || /\.(exe|m?js|cjs|node)$/i.test(name) ||
        (/\.dll$/i.test(name) && file !== path.join(assets, 'SDL3.dll')))
      throw Error('Unexpected executable in assets: ' + file);
    checkFile?.(file);
    bytes += stat.size;
    files++;
  }
  for (const name of runtimeAssets) walk(name, path.join(assets, name));
  checkBinary(path.join(assets, 'SDL3.dll'));
  return {files, bytes};
}
function preflight(app, assets, engine, runner, pkg, hash) {
  checkHostImports(checkBinary(app));
  checkBinary(runner);
  const base = path.join(pkg, 'mini_racer-0.14.1.data/purelib/py_mini_racer');
  verifyOrigin(
      pkg, fs.readFileSync(runner), fs.readFileSync(path.join(base, 'icudtl.dat')),
      fs.readFileSync(path.join(pkg, 'mini_racer-0.14.1.dist-info/licenses/LICENSE')));
  const inventory = checkAssets(assets);
  for (const name of require('./web-resources.cjs').resources) {
    const rel = path.join('motion-packs', name);
    if (hash(path.join(engine, rel)) !== hash(path.join(assets, rel)))
      throw Error('Motion package mismatch: ' + rel);
  }
  return inventory;
}
function copyRuntime(assets, output, plan) {
  for (const name of runtimeAssets) {
    fs.cpSync(path.join(assets, name), path.join(output, name), {
      recursive: true,
      errorOnExist: true,
      force: false,
      filter: file => selected(name,file) && (!plan || plan.include(file))
    });
  }
  if (plan) plan.finish();
}
module.exports = {
  copyRuntime,
  runtimeAssets,
  selected,
  checkAssets,
  checkBinary,
  preflight
};
