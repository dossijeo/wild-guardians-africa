'use strict';
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const [root, wasm, motion, out, cmake, shellTools] = process.argv.slice(2);
const local = !!shellTools;
if (!cmake || !path.isAbsolute(out) || fs.existsSync(out))
  throw Error('Expected fresh absolute web directory');
const temp = fs.mkdtempSync(path.join(path.dirname(out), 'campaign-web-'));
const run = (exe, args) => cp.execFileSync(exe, args, {stdio: 'inherit', windowsHide: true});
try {
  const src = path.join(temp, 'source'), dest = path.join(temp, 'release');
  run(cmake, ['-DOUTPUT=' + src, '-P', path.join(__dirname, '..', 'validation-sources.cmake')]);
  run(process.execPath, [path.join(__dirname, 'build-host.cjs'), root, dest, src, local ? '--local' : '--web']);
  fs.unlinkSync(path.join(dest, 'campaign.inputs.json'));  // build paths are private
  const solver = 'wild-campaign-physics.wasm';
  if (!WebAssembly.validate(fs.readFileSync(path.join(wasm, solver)))) throw Error('Invalid solver');
  for (const f of [solver, local ? 'wild-campaign-physics.js' : 'wild-campaign-physics.mjs'])
    fs.copyFileSync(path.join(wasm, f), path.join(dest, f));
  const packs = path.join(dest, 'motion-packs');
  fs.mkdirSync(packs);
  const {resources} = require('./web-resources.cjs');
  for (const name of resources) fs.copyFileSync(path.join(motion, name), path.join(packs, name));
  if (local) {
    // Test harness only. Hashing is supplied by the actual host in production.
    const esbuild = require(path.join(root, 'node_modules', 'esbuild'));
    esbuild.buildSync({
      entryPoints: [path.join(__dirname, 'shell', 'night.mjs')],
      bundle: true, platform: 'neutral', format: 'iife', target: 'es2022',
      alias: {'@noble/hashes/sha256': path.join(shellTools, 'node_modules/@noble/hashes/esm/sha256.js')},
      outfile: path.join(dest, 'check.js')
    });
  }
  fs.renameSync(dest, out);
} finally {
  fs.rmSync(temp, {recursive: true, force: true});
}
