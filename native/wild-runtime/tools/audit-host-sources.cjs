'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
// A build witness is necessary: a minified bundle does not retain its graph.
function audit(stage, witnessFile = path.join(stage, 'campaign.inputs.json')) {
  const bundle = path.join(stage, 'wild-rules.js'),
        manifest = JSON.parse(fs.readFileSync(path.join(stage, 'stage-manifest.json'), 'utf8'));
  const witness = JSON.parse(fs.readFileSync(witnessFile, 'utf8'));
  const data = fs.readFileSync(bundle), hash = crypto.createHash('sha256').update(data).digest('hex');
  if (manifest.version !== 1 || !Array.isArray(manifest.files)) throw Error('Invalid stage manifest');
  const records = manifest.files.filter(x => x.path === 'wild-rules.js');
  if (records.length !== 1 || records[0].size !== data.length || records[0].sha256 !== hash)
    throw Error('Stage manifest does not match bundle');
  if (witness.sha256 !== hash || witness.bytes !== data.length)
    throw Error('Build witness does not match bundle');
  if (witness.wildActors !== false || !Array.isArray(witness.inputs) || !witness.bytesBySource ||
      typeof witness.bytesBySource !== 'object' || Array.isArray(witness.bytesBySource))
    throw Error('Incomplete build witness');
  if (!Array.isArray(witness.outputImports) || witness.outputImports.length)
    throw Error('Missing import list or external imports in embedded rules');
  const banned =
      /(?:^|[\\/])(?:node_modules[\\/])?(?:three|@dimforge|rapier[^\\/]*|beast-combat-physics)(?:[\\/]|\.|$)|(?:^|[\\/])(?:live-node|platform-node|worker-beast-physics|guardian-origin-query)\.(?:mjs|js)$/i;
  const inputs = new Set(witness.inputs);
  if (inputs.size !== witness.inputs.length ||
      witness.inputs.some(x => typeof x !== 'string' || !x || banned.test(x) || x.startsWith('node:')))
    throw Error('Forbidden or invalid dependency in input graph');
  const active = Object.entries(witness.bytesBySource);
  if (!active.length) throw Error('Missing emitted input map');
  for (const [name, n] of active)
    if ((!inputs.has(name) && name !== '<define:import.meta.env>') || !Number.isSafeInteger(n) || n < 0 ||
        banned.test(name))
      throw Error('Invalid emitted input: ' + name);
  for (const name of ['driver.mjs', 'guardian-origin.mjs', 'platform-local.mjs'])
    if (!active.some(([p, n]) => n > 0 && p.replaceAll('\\', '/').endsWith('/' + name)))
      throw Error('Missing local replacement ' + name);
  return {
    verified: true,
    bundleSha256: hash,
    bytes: data.length,
    inputCount: inputs.size,
    emittedSources: active.filter(([, n]) => n > 0).length,
    scope: 'Recorded esbuild inputs, zero external output imports and matching embedded rules bundle',
    limitations: [
      'Witness must be retained directly from a trusted build; hash matching does not authenticate the witness.',
      'Does not prove absence of runtime dynamic loading, WebAssembly imports, or vendored code.',
      'Does not determine license obligations or inspect rendering assets.'
    ]
  };
}
module.exports = {audit};
if (require.main === module) try {
    if (process.argv.length !== 4)
      throw Error('usage: node audit-host-sources.cjs <stage-dir> <trusted-campaign.inputs.json>');
    console.log(JSON.stringify(audit(process.argv[2], process.argv[3]), null, 2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
