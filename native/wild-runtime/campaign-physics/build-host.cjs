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
  const original = fs.realpathSync(path.join(root, 'src/simulation/worker-beast-physics.js'));
  const driver = fs.realpathSync(path.join(__dirname, 'driver.mjs'));
  const esbuild = require(path.join(root, 'node_modules/esbuild'));
  const files = ['src/world/wild-engine/spatial-savanna.wasm', 'public/content/destruction.json',
    'public/content/worker-center-templates.json'];
  for (const f of files) fs.accessSync(path.join(root, f), fs.constants.R_OK);
  let redirects = 0;
  const plugin = {name: 'private-beast-driver', setup(build) {
    build.onResolve({filter: /worker-beast-physics\.js$/}, args => {
      if (args.path !== './worker-beast-physics.js' || !args.importer ||
          fs.realpathSync(args.importer) !== authority) return;
      ++redirects;
      return {path: driver};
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
  if (redirects !== 1 || normalized.some(x => x.real === original) || !normalized.some(x => x.real === driver))
    throw Error(`Invalid physics redirect: matches=${redirects}, original or driver inventory mismatch`);
  const paths = normalized.filter(x => /(?:^|[\\/])(?:three|@dimforge|rapier[^\\/]*|beast-combat-physics)(?:[\\/]|\.|$)/i.test(x.name))
    .map(x => x.name).sort();
  if (paths.some(p => /@dimforge|rapier|beast-combat-physics/i.test(p)))
    throw Error('Legacy physics must not be linked to the isolated campaign');
  const imports = Object.entries(result.metafile.inputs).flatMap(([name, meta]) =>
    meta.imports.filter(dep => paths.includes(dep.path) && !paths.includes(name))
      .map(dep => [name,dep.path]));
  for (const [source,dependency] of imports) console.log('LEGACY',source,'->',dependency);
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
    redirects, driver, excluded: original, wildActors: false,
    sha256: crypto.createHash('sha256').update(output.contents).digest('hex'),
    remainingThreeRapierBeastPaths: paths, imports, inputs
  }, null, 2) + '\n', {flag: 'wx'});
  console.log(`Physics redirect verified; ${paths.length} remaining Three/Rapier/beast paths`);
  for (const p of paths) console.log(`REMAINING ${p}`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
