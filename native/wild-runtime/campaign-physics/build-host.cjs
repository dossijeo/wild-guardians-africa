'use strict';
// Private host builder; install beside driver.mjs under native/wild-runtime/campaign-physics.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
async function main() {
  if (process.argv.length !== 4) throw Error('Usage: node build-host.cjs <web-root> <new-output-dir>');
  const root = fs.realpathSync(process.argv[2]);
  const out = path.resolve(process.argv[3]);
  const runtime = fs.realpathSync(path.join(__dirname, '..'));
  const authority = fs.realpathSync(path.join(root, 'src/simulation/simulation-authority.js'));
  const ports = new Map([
    ['./worker-beast-physics.js', 'driver.mjs'],
    ['./guardian-origin-query.js','guardian-origin.mjs']
  ]);
  const esbuild = require(path.join(root, 'node_modules/esbuild'));
  const files = ['src/world/wild-engine/spatial-savanna.wasm', 'public/content/destruction.json',
    'public/content/worker-center-templates.json'];
  for (const f of files) fs.accessSync(path.join(root, f), fs.constants.R_OK);
  const redirects = new Set();
  const plugin = {name: 'campaign-authority', setup(build) {
    build.onResolve({filter: /(?:worker-beast-physics|guardian-origin-query)\.js$/}, args => {
      if (!ports.has(args.path) || !args.importer || fs.realpathSync(args.importer)!==authority) return;
      if (redirects.has(args.path)) throw Error('Duplicate authority port: '+args.path);
      redirects.add(args.path);
      return {path:path.join(__dirname,ports.get(args.path))};
    });
  }};
  const result = await esbuild.build({entryPoints: [path.join(runtime, 'live-engine.mjs')],
    bundle: true, alias: {game: root}, absWorkingDir: root, metafile: true,
    platform: 'node', target: 'node20', format: 'cjs',
    define: {'import.meta.env': '{"DEV":false}', 'import.meta.url': '"file:///campaign.cjs"',
      '__WILD_ACTORS__': 'false', '__WILD_CAMPAIGN_PHYSICS__': 'true'}, loader: {'.wasm': 'empty'},
    logOverride: {'empty-import-meta': 'silent'}, plugins: [plugin],
    outfile: path.join(out, 'campaign.cjs'), write: false});
  const inputs = Object.keys(result.metafile.inputs).filter(p => !p.startsWith('<'));
  const normalized = inputs.map(p => ({name: p, real: fs.realpathSync(path.resolve(root, p))}));
  const entry = Object.values(result.metafile.outputs).find(o => o.entryPoint);
  if (!entry || !entry.bytes || redirects.size!==ports.size) throw Error('Incomplete campaign build');
  const bytes = Object.fromEntries(Object.entries(entry.inputs).map(([name,value])=>[name,value.bytesInOutput]));
  for (const [source, replacement] of ports) {
    const original = fs.realpathSync(path.resolve(path.dirname(authority),source));
    const target = fs.realpathSync(path.join(__dirname,replacement));
    if (normalized.some(x=>x.real===original) || !normalized.some(x=>x.real===target && bytes[x.name]>0))
      throw Error('Missing replacement for '+source);
  }
  const paths = normalized.filter(x => /(?:^|[\\/])(?:three|@dimforge|rapier[^\\/]*|beast-combat-physics)(?:[\\/]|\.|$)/i.test(x.name))
    .map(x => x.name).sort();
  if (paths.some(p => /@dimforge|rapier|beast-combat-physics/i.test(p)))
    throw Error('Legacy physics must not be linked to the isolated campaign');
  const imports = Object.entries(result.metafile.inputs).flatMap(([name, meta]) =>
    meta.imports.filter(dep => paths.includes(dep.path) && !paths.includes(name))
      .map(dep => [name,dep.path]));
  for (const [source,dependency] of imports) console.log('LEGACY',source,'->',dependency);
  if (paths.length) throw Error('Three or legacy solver remains in campaign dependency graph');
  const output = result.outputFiles.find(f => path.resolve(f.path) === path.join(out, 'campaign.cjs'));
  if (!output) throw Error('Missing campaign bundle');
  fs.mkdirSync(out); // exclusive: never overwrite a previous experiment
  fs.writeFileSync(path.join(out, 'campaign.cjs'), output.contents, {flag: 'wx'});
  for (const f of files) {
    const dest = path.join(out, f.startsWith('public/') ? f.slice(7) : path.basename(f));
    fs.mkdirSync(path.dirname(dest), {recursive: true});
    fs.copyFileSync(path.join(root, f), dest, fs.constants.COPYFILE_EXCL);
  }
  fs.writeFileSync(path.join(out, 'campaign.inputs.json'), JSON.stringify({
    replacements:Object.fromEntries(ports), wildActors:false, bytes:entry.bytes, bytesBySource:bytes,
    sha256: crypto.createHash('sha256').update(output.contents).digest('hex'),
    remainingThreeRapierBeastPaths: paths, imports, inputs
  }, null, 2) + '\n', {flag: 'wx'});
  console.log(`Campaign bundle ${entry.bytes} bytes; ${paths.length} remaining Three/Rapier/beast paths`);
  for (const p of paths) console.log(`REMAINING ${p}`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
