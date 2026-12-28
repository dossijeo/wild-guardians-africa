'use strict';
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const [root, wasm, motion, out, cmake, shellTools] = process.argv.slice(2);
const local = !!shellTools;
const reuse = local && process.argv[8] === '--reuse-identical';
if (!cmake || !path.isAbsolute(out) || (fs.existsSync(out) && !reuse))
  throw Error('Expected fresh absolute web directory');
const temp = fs.mkdtempSync(path.join(path.dirname(out), 'campaign-web-'));
const run = (exe, args) => cp.execFileSync(exe, args, {stdio: 'inherit', windowsHide: true});
try {
  const src = path.join(temp, 'source'), dest = path.join(temp, 'release');
  run(cmake, ['-DOUTPUT=' + src, '-P', path.join(__dirname, '..', 'validation-sources.cmake')]);
  run(process.execPath,
      [path.join(__dirname, 'build-host.cjs'), root, dest, src, local ? '--local' : '--web']);
  // Private Windows staging keeps its dependency graph for packaging checks.
  // Never send source paths to the browser or include them in the game manifest.
  if (!local) fs.unlinkSync(path.join(dest, 'campaign.inputs.json'));
  const solver = 'wild-campaign-physics.wasm';
  if (!WebAssembly.validate(fs.readFileSync(path.join(wasm, solver)))) throw Error('Invalid solver');
  for (const f of [solver, local ? 'wild-campaign-physics.js' : 'wild-campaign-physics.mjs'])
    fs.copyFileSync(path.join(wasm, f), path.join(dest, f));
  {
    // The local shell and the browser worker consume the same standalone module.
    const simd = path.join(local ? path.resolve(wasm, '../worker') : wasm, 'spatial-simd.wasm');
    const api = file => WebAssembly.Module.exports(new WebAssembly.Module(fs.readFileSync(file)))
      .map(e => e.name + ':' + e.kind).sort();
    const available = new Set(api(simd));
    for (const name of api(path.join(dest, 'spatial-savanna.wasm')))
      if (!available.has(name)) throw Error('Missing spatial SIMD export ' + name);
    fs.copyFileSync(simd, path.join(dest, 'spatial-simd.wasm'));
  }
  const packs = path.join(dest, 'motion-packs');
  fs.mkdirSync(packs);
  const {resources} = require('./web-resources.cjs');
  for (const name of resources) fs.copyFileSync(path.join(motion, name), path.join(packs, name));
  if (local) {
    // Test harness only. Hashing is supplied by the actual host in production.
    const esbuild = require(path.join(root, 'node_modules', 'esbuild'));
    for (const [entry, output] of [['night.mjs', 'check.js'], ['bridge.mjs', 'wild-embedded.js']])
      esbuild.buildSync({
        entryPoints: [path.join(__dirname, 'shell', entry)],
        bundle: true,
        platform: 'neutral',
        format: 'iife',
        target: 'es2022',
        alias: {'@noble/hashes/sha256': path.join(shellTools, 'node_modules/@noble/hashes/esm/sha256.js')},
        outfile: path.join(dest, output)
      });
  }
  if (local) {
    const files = [
      'wild-rules.js', 'wild-embedded.js', 'wild-campaign-physics.js', solver, 'spatial-savanna.wasm', 'spatial-simd.wasm',
      'content/destruction.json', 'content/worker-center-templates.json'
    ].map(name => {
      const data = fs.readFileSync(path.join(dest, name));
      return {
        path: name,
        size: data.length,
        sha256: require('node:crypto').createHash('sha256').update(data).digest('hex')
      };
    });
    fs.writeFileSync(path.join(dest, 'stage-manifest.json'), JSON.stringify({version: 1, files}));
    const audit = require('../tools/audit-host-sources.cjs').audit(dest);
    console.log('Verified embedded campaign', audit.bundleSha256, audit.inputCount, 'inputs');
  }
  if (reuse && fs.existsSync(out)) {
    // Rebuilding the default target must never replace a staged app. Compare
    // every reproducible input, ignoring the private snapshot's temporary paths.
    const compare = (dir, existing) => {
      const current = fs.lstatSync(existing);
      if (!current.isDirectory() || current.isSymbolicLink()) throw Error('Invalid staging directory');
      for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
        const file = path.join(dir, entry.name), other = path.join(existing, entry.name);
        if (entry.isDirectory()) {
          compare(file, other);
          continue;
        }
        if (!fs.lstatSync(other).isFile()) throw Error('Invalid staging file: ' + other);
        if (dir === dest && entry.name === 'campaign.inputs.json') continue;
        if (!fs.readFileSync(file).equals(fs.readFileSync(other)))
          throw Error('Staged content changed. Set WILD_SHELL_CAMPAIGN_DIR to a fresh directory: ' + other);
      }
    };
    compare(dest, out);
    require('../tools/audit-host-sources.cjs').audit(out);
    console.log('Reusing identical embedded campaign stage');
  } else {
    fs.renameSync(dest, out);
  }
} finally {
  fs.rmSync(temp, {recursive: true, force: true});
}
