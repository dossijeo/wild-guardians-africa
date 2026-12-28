'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const DLL = '9a63534671beffc351e025b8a53b4cfd95c172841b1b8b1cc99b40c9dc706b37';
const files = [
  'wild-rules.js', 'wild-embedded.js', 'wild-campaign-physics.js', 'wild-campaign-physics.wasm',
  'spatial-savanna.wasm', 'spatial-simd.wasm', 'content/destruction.json', 'content/worker-center-templates.json'
];
function regular(root, rel) {
  const parts = rel.split('/');
  let p = root;
  for (const x of parts) {
    p = path.join(p, x);
    const st = fs.lstatSync(p);
    if (st.isSymbolicLink()) throw Error('link: ' + rel);
  }
  const st = fs.statSync(p);
  if (!st.isFile() || !st.size) throw Error('invalid file: ' + rel);
  return fs.readFileSync(p);
}
function verifyOrigin(pkg, dll, icu, license) {
  const base = 'mini_racer-0.14.1.data/purelib/py_mini_racer/';
  for (const [rel, content] of [
           [base + 'mini_racer.dll', dll], [base + 'icudtl.dat', icu],
           ['mini_racer-0.14.1.dist-info/licenses/LICENSE', license]]) {
    const original = regular(pkg, rel);
    if (hash(content) !== hash(original) || content.length !== original.length)
      throw Error('package mismatch ' + rel);
    const records = regular(pkg, 'mini_racer-0.14.1.dist-info/RECORD')
                        .toString('utf8')
                        .split(/\r?\n/)
                        .filter(x => x.startsWith(rel + ','));
    if (records.length !== 1) throw Error('missing package record ' + rel);
    const fields = records[0].split(',');
    const expected = 'sha256=' + crypto.createHash('sha256').update(original).digest('base64url');
    if (fields[1] !== expected || Number(fields[2]) !== original.length)
      throw Error('invalid package record ' + rel);
  }
  if (hash(icu) !== '1cf67874b5a87a8363a86fb3f81e3cbbed54d389062dab8fb52308d5cf8c8612' || hash(dll) !== DLL)
    throw Error('host identity mismatch');
}
function verify(dir, pkg, receipt) {
  dir = fs.realpathSync(dir);
  pkg = fs.realpathSync(pkg);
  receipt ??= JSON.parse(regular(dir, 'validation-stage.json'));
  if ('nodeSha256' in receipt || !receipt.engine || receipt.engine.version !== 1 ||
      !Array.isArray(receipt.engine.files))
    throw Error('invalid receipt');
  const remain = new Set(files);
  for (const row of receipt.engine.files) {
    if (!remain.delete(row.path) || !Number.isSafeInteger(row.size) || row.size <= 0)
      throw Error('unexpected engine entry');
    let b = regular(dir, 'engine/' + row.path);
    if (b.length !== row.size || hash(b) !== row.sha256) throw Error('engine mismatch ' + row.path);
  }
  if (remain.size) throw Error('missing engine entry');
  const dll = regular(dir, 'mini_racer.dll'), icu = regular(dir, 'engine/icudtl.dat'),
        license = regular(dir, 'licenses/mini-racer.txt'), exe = regular(dir, 'wild-campaign-app.exe');
  verifyOrigin(pkg, dll, icu, license);
  if (receipt.v8LibrarySha256 !== hash(dll) || receipt.exeSha256 !== hash(exe))
    throw Error('host identity mismatch');
  const {peImports, checkHostImports} = require('./audit-embedded.cjs');
  checkHostImports(peImports(exe));
  for (const forbidden
           of ['node.exe', 'wild-v8.exe', 'engine/wild-v8.exe', 'engine/node.exe', 'engine/campaign.cjs',
               'engine/wild-campaign-physics.mjs', 'licenses/node.txt', 'licenses/three.txt',
               'licenses/rapier.txt'])
    if (fs.existsSync(path.join(dir, ...forbidden.split('/'))))
      throw Error('unexpected legacy file ' + forbidden);
  const host = {
    kind: 'embedded-v8',
    version: 'mini-racer-0.14.1',
    library: {path: 'mini_racer.dll', sha256: hash(dll), size: dll.length},
    icu: {path: 'engine/icudtl.dat', sha256: hash(icu), size: icu.length},
    license: {path: 'licenses/mini-racer.txt', sha256: hash(license), size: license.length},
    warnings: ['Validation build; license coverage for the full application requires separate review.']
  };
  if ('host' in receipt && !require('node:util').isDeepStrictEqual(host, receipt.host))
    throw Error('host receipt mismatch');
  return host;
}
module.exports = {verify, verifyOrigin};
if (require.main === module) {
  try {
    if (process.argv.length !== 4) throw Error('usage: verify-embedded.cjs <stage> <mini-racer-root>');
    console.log(JSON.stringify(verify(process.argv[2], process.argv[3]), null, 2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
