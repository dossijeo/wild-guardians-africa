'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
if (process.argv.length !== 5)
  throw Error(
    'Usage: node stage-wild-actors.cjs <bin/Release> <alternative-engine> <new-destination>',
  );
const input = process.argv.slice(2).map((p) => path.resolve(p));
function noLinks(p) {
  let cursor = path.parse(p).root;
  for (const component of p.slice(cursor.length).split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, component);
    const s = fs.lstatSync(cursor);
    if (s.isSymbolicLink()) throw Error('Link or junction not allowed: ' + cursor);
  }
}
for (const p of input.slice(0, -1)) {
  noLinks(p);
  if (!fs.statSync(p).isDirectory()) throw Error('Not a directory: ' + p);
}
const [runtime, engine, dest] = input;
noLinks(path.dirname(dest));
if (fs.existsSync(dest)) throw Error('Destination exists');
function overlap(a, b) {
  a = path.resolve(a).toLowerCase();
  b = path.resolve(b).toLowerCase();
  return a === b || a.startsWith(b + path.sep) || b.startsWith(a + path.sep);
}
for (let i = 0; i < input.length; i++)
  for (let j = i + 1; j < input.length; j++) if (overlap(input[i], input[j])) throw Error('Paths overlap');
const required = ['wild-native.exe', 'SDL3.dll', 'wild-menu.wgn', 'wild-ui.wgu', 'engine/node.exe'];
const engineFiles = [
  'campaign.cjs',
  'spatial-savanna.wasm',
  'content/destruction.json',
  'content/worker-center-templates.json',
  'content/guardian/recovery/recovery.bin',
  'content/guardian/recovery/recovery.json',
  'content/guardian/ragdoll-fallback/falls.bin',
  'content/guardian/ragdoll-fallback/falls.json',
  ...['warthog', 'lion', 'buffalo', 'rhino', 'hyena'].map(
    (n) => 'content/character-preview/' + n + '/preview.glb',
  ),
];
const ids = ['youngMale', 'youngFemale', 'olderMale', 'olderFemale'];
function regular(base, rel) {
  const p = path.join(base, ...rel.split('/'));
  noLinks(p);
  if (!fs.statSync(p).isFile()) throw Error('Missing file: ' + p);
  return p;
}
const report = JSON.parse(fs.readFileSync(regular(engine, 'campaign.inputs.json'), 'utf8'));
if (
  report.mode !== 'wild-actors' ||
  !report.inputs.some(
    (m) => m.bytes > 0 && m.name.replaceAll('\\', '/').endsWith('actors/live-projection.mjs'),
  )
)
  throw Error('Missing Wild Actors projection');
for (const r of required) regular(runtime, r);
for (const r of engineFiles) regular(engine, r);
if (hash(path.join(engine, 'campaign.cjs')) !== report.sha256) throw Error('Engine inventory mismatch');
async function stage() {
  const {verifyWorkerBank} = await import('./actors/verify-worker-bank.mjs');
  for (const id of ids) {
    const bytes = fs.readFileSync(regular(runtime, 'world/actors/' + id + '.wga'));
    verifyWorkerBank(id, bytes);
  }
  copyRuntime();
}
stage().catch(error => { console.error(error); process.exitCode = 1; });

const roots = ['ambient', 'defense', 'licenses', 'loading', 'media', 'tutorial', 'world', 'gameplay-music'];
const rootFiles = ['wild-native.exe', 'SDL3.dll', 'wild-menu.wgn', 'wild-ui.wgu', 'wild-labs.wgl'];
let files = 0,
  bytes = 0;
function hash(file) {
  const h = crypto.createHash('sha256'),
    fd = fs.openSync(file, 'r'),
    buf = Buffer.alloc(1024 * 1024);
  try {
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return h.digest('hex');
}
function copyFile(a, b) {
  noLinks(a);
  const s = fs.lstatSync(a);
  if (!s.isFile()) throw Error('Not regular: ' + a);
  fs.mkdirSync(path.dirname(b), {recursive: true});
  fs.copyFileSync(a, b, fs.constants.COPYFILE_EXCL);
  if (fs.statSync(b).size !== s.size || hash(a) !== hash(b)) throw Error('Copy mismatch: ' + a);
  files++;
  bytes += s.size;
}
function copyTree(a, b) {
  noLinks(a);
  if (!fs.statSync(a).isDirectory()) throw Error('Not a directory: ' + a);
  fs.mkdirSync(b, {recursive: true});
  for (const item of fs.readdirSync(a, {withFileTypes: true})) {
    const src = path.join(a, item.name),
      dst = path.join(b, item.name);
    if (item.isSymbolicLink()) throw Error('Link not allowed: ' + src);
    if (item.isDirectory()) copyTree(src, dst);
    else if (item.isFile()) copyFile(src, dst);
    else throw Error('Unsupported file: ' + src);
  }
}
function copyRuntime() {
  // Exclusive mkdir prevents overwriting an existing destination; failures leave it
  // for inspection and never alter sources or remove unrelated files.
  for (const name of rootFiles) regular(runtime, name);
  for (const name of roots)
    if (name !== 'gameplay-music' && !fs.existsSync(path.join(runtime, name)))
      throw Error('Missing runtime folder: ' + name);
  fs.mkdirSync(dest);
  for (const name of rootFiles) {
    const src = path.join(runtime, name);
    if (fs.existsSync(src)) copyFile(src, path.join(dest, name));
  }
  for (const name of roots) {
    const src = path.join(runtime, name);
    if (!fs.existsSync(src)) continue;
    copyTree(src, path.join(dest, name));
  }
  for (const r of engineFiles) copyFile(regular(engine, r), path.join(dest, 'engine', r));
  copyFile(path.join(runtime, 'engine', 'node.exe'), path.join(dest, 'engine', 'node.exe'));
  console.log(
    JSON.stringify({
      destination: dest,
      filesCopied: files,
      bytesCopied: bytes,
      repairProfiles: ids,
      engine: 'alternative',
      node: 'runtime',
    }),
  );
}
