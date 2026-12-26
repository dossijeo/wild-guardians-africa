const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'),
      assert = require('node:assert/strict');
const {audit} = require('./audit-host-sources.cjs');
const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'wild-graph-'));
try {
  const stage = path.join(tmp, 'stage');
  fs.mkdirSync(stage);
  const code = Buffer.from('bundle');
  fs.writeFileSync(path.join(stage, 'wild-rules.js'), code);
  const hash = crypto.createHash('sha256').update(code).digest('hex');
  fs.writeFileSync(
      path.join(stage, 'stage-manifest.json'),
      JSON.stringify({version: 1, files: [{path: 'wild-rules.js', size: code.length, sha256: hash}]}));
  const inputs = ['src/driver.mjs', 'src/guardian-origin.mjs', 'src/platform-local.mjs'];
  const witness = {
    outputImports: [],
    sha256: hash,
    bytes: code.length,
    wildActors: false,
    inputs,
    bytesBySource: Object.fromEntries(inputs.map(x => [x, 1]))
  };
  const w = path.join(stage, 'campaign.inputs.json');
  function write(x) {
    fs.writeFileSync(w, JSON.stringify(x));
  }
  write(witness);
  assert(audit(stage).verified);
  for (const bad
           of [{...witness, outputImports: undefined}, {...witness, outputImports: [{path: 'node:fs'}]},
               {...witness, inputs: [...inputs, 'node:path']}, {...witness, sha256: '0'.repeat(64)},
               {...witness, wildActors: true},
               {...witness, inputs: [...inputs, 'node_modules/three/build/three.js']},
               {...witness, inputs: inputs.slice(1)}, {...witness, bytesBySource: {}}]) {
    write(bad);
    assert.throws(() => audit(stage, w));
  }
  write(witness);
  fs.writeFileSync(path.join(stage, 'wild-rules.js'), 'tampered');
  assert.throws(() => audit(stage, w));
  console.log('source witness positive/negative PASS');

} finally {
  fs.rmSync(tmp, {recursive: true, force: true});
}
