'use strict';
// A separate playable tree. No mutable game or profile files are shared with the reference.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const [app, assets, engine, node, license, output] = process.argv.slice(2).map(p => path.resolve(p));
if (!output || process.argv.length !== 8)
  throw Error('usage: stage-app.cjs <app> <runtime> <engine> <node> <node-license> <new-directory>');
if (fs.existsSync(output)) throw Error('Campaign output already exists');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const manifest = JSON.parse(fs.readFileSync(path.join(engine, 'stage-manifest.json'), 'utf8'));
const expected = new Set([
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
for (const name
         of ['ambient', 'defense', 'gameplay-music', 'loading', 'media', 'motion-packs', 'opening',
             'tutorial', 'world', 'wild-labs.wgl', 'wild-menu.wgn', 'wild-ui.wgu', 'SDL3.dll', 'licenses']) {
  fs.cpSync(path.join(assets, name), path.join(output, name), {
    recursive: true,
    errorOnExist: true,
    force: false,
    filter: file => {
      if (fs.lstatSync(file).isSymbolicLink()) throw Error('Unexpected runtime link: ' + file);
      return name !== 'licenses' || !['node.txt', 'three.txt', 'rapier.txt'].includes(path.basename(file));
    }
  });
}
for (const entry of manifest.files) {
  const dst = copy(path.join(engine, entry.path), path.join('engine', entry.path));
  if (hash(dst) !== entry.sha256) throw Error('Copy mismatch: ' + entry.path);
}
const exe = copy(app, 'wild-campaign-app.exe'), runtime = copy(node, 'engine/node.exe');
copy(license, 'licenses/node.txt');
fs.mkdirSync(path.join(output, 'private-profile'));
const receipt = {
  profile: 'private-profile',
  exeSha256: hash(exe),
  nodeSha256: hash(runtime),
  engine: manifest
};
fs.writeFileSync(
    path.join(output, 'validation-stage.json'), JSON.stringify(receipt, null, 2) + '\n', {flag: 'wx'});
console.log('Campaign app with private profile verified at', output);
