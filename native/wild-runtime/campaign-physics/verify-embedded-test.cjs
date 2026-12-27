'use strict';
// Reuse a real stage without touching it. Only copy the engine subset into test scratch.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const assert = require('node:assert/strict');
const {verify} = require('./verify-embedded.cjs');
const [stage, pkg] = process.argv.slice(2);
if (!stage || !pkg) throw Error('usage: verify-embedded-test.cjs <stage> <mini-racer-root>');
const host = verify(stage, pkg);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wild-présentation-'));
try {
  const receipt = JSON.parse(fs.readFileSync(path.join(stage, 'validation-stage.json')));
  const names = [
    'mini_racer.dll', 'engine/icudtl.dat', 'licenses/mini-racer.txt', 'wild-campaign-app.exe',
    ...receipt.engine.files.map(r => 'engine/' + r.path)
  ];
  for (const name of names) {
    const file = path.join(tmp, name);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.copyFileSync(path.join(stage, name), file);
  }
  const save = value => fs.writeFileSync(path.join(tmp, 'validation-stage.json'), JSON.stringify(value));
  save({...receipt, host});
  assert.deepEqual(verify(tmp, pkg), host);
  save({...receipt, host: {...host, version: 'unknown'}});
  assert.throws(() => verify(tmp, pkg), /host receipt/);
  save({...receipt, host});
  for (const file of ['engine/node.exe', 'node.exe', 'wild-v8.exe']) {
    const extra = path.join(tmp, file);
    fs.writeFileSync(extra, 'unexpected');
    assert.throws(() => verify(tmp, pkg), /legacy/);
    fs.unlinkSync(extra);
  }
  for (const file
           of ['engine/wild-rules.js', 'engine/icudtl.dat', 'mini_racer.dll', 'licenses/mini-racer.txt',
               'wild-campaign-app.exe']) {
    fs.writeFileSync(path.join(tmp, file), 'corrupt');
    assert.throws(() => verify(tmp, pkg), /mismatch/);
    fs.copyFileSync(path.join(stage, file), path.join(tmp, file));
  }
  // Even a matching receipt must not admit a PE with no link to MiniRacer.
  const exe = path.join(tmp, 'wild-campaign-app.exe');
  fs.copyFileSync(path.join(stage, 'SDL3.dll'), exe);
  save({...receipt, exeSha256: require('node:crypto').createHash('sha256').update(fs.readFileSync(exe)).digest('hex')});
  assert.throws(() => verify(tmp, pkg), /missing MiniRacer import/);
  console.log('Verified embedded V8 host, receipt and negative controls');
} finally {
  fs.rmSync(tmp, {recursive: true, force: true});
}
