'use strict';
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const [root, wasm, motion, out, cmake] = process.argv.slice(2);
if (!cmake || !path.isAbsolute(out) || fs.existsSync(out))
  throw Error('Expected fresh absolute web directory');
const temp = fs.mkdtempSync(path.join(path.dirname(out), 'campaign-web-'));
const run = (exe, args) => cp.execFileSync(exe, args, {stdio: 'inherit', windowsHide: true});
try {
  const src = path.join(temp, 'source'), dest = path.join(temp, 'release');
  run(cmake, ['-DOUTPUT=' + src, '-P', path.join(__dirname, '..', 'validation-sources.cmake')]);
  run(process.execPath, [path.join(__dirname, 'build-host.cjs'), root, dest, src, '--web']);
  fs.unlinkSync(path.join(dest, 'campaign.inputs.json'));  // build paths are private
  const solver = 'wild-campaign-physics.wasm';
  if (!WebAssembly.validate(fs.readFileSync(path.join(wasm, solver)))) throw Error('Invalid solver');
  for (const f of [solver, 'wild-campaign-physics.mjs'])
    fs.copyFileSync(path.join(wasm, f), path.join(dest, f));
  const packs = path.join(dest, 'motion-packs');
  fs.mkdirSync(packs);
  const {resources} = require('./web-resources.cjs');
  for (const name of resources) fs.copyFileSync(path.join(motion, name), path.join(packs, name));
  fs.renameSync(dest, out);
} finally {
  fs.rmSync(temp, {recursive: true, force: true});
}
