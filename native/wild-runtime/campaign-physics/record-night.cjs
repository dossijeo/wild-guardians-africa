'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'),
      assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {NightPipe} = require('./night-pipe.cjs');
const [stage, packs, snapshot, dest] = process.argv.slice(2);
if (process.argv.length !== 6)
  throw Error('usage: node record-night.cjs <stage> <packs> <snapshot> <new-output.json>');
const source = fs.readFileSync(path.join(stage, 'campaign.cjs'), 'utf8');
const anchor = 'const solver = env.solver ?? createWasmSolver(env.module, env.read);';
if (source.split(anchor).length !== 2)
  throw Error('Unsupported bundle: solver anchor must occur exactly once');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wild-record-'));
async function main() {
  const work = path.join(tmp, 'engine');
  fs.cpSync(stage, work, {recursive: true});
  const injected = source.replace(
      anchor,
      `const solver = (await import(${
          JSON.stringify(pathToFileURL(path.resolve(__dirname, 'record-inject.mjs'))
                             .href)})).attach(env.solver ?? createWasmSolver(env.module, env.read));`);
  fs.writeFileSync(path.join(work, 'campaign.cjs'), injected);
  const trace = path.join(tmp, 'trace.json');
  const env = {
    ...process.env,
    WG_CAMPAIGN_PHYSICS: path.resolve(stage),
    WG_MOTION_PACKS: path.resolve(packs),
    WG_CAMPAIGN_FRAMES: '1',
    WG_RECORD_TEMP: trace
  };
  const pipe = new NightPipe(path.join(work, 'campaign.cjs'), env, true);
  let observed = false, released = false;
  try {
    const start = await pipe.send({
      action: 'start',
      snapshot: fs.readFileSync(snapshot, 'utf8'),
      nativeAnimals: 1,
      traceImpact: 1,
      impactMetadataOnly: 1
    });
    let r = start.json;
    assert(!r.error && r.raid, 'start or raid unavailable');
    const target = r.defense?.beasts?.find(v => v[3] > 0 && v[4]);
    assert(target && r.defense.enabled[3], 'no eligible target');
    r = (await pipe.send({action: 'attack', targetId: target[0]})).json;
    assert.equal(r.note, '');
    let previous = r.elapsed;
    for (let i = 1; i <= 100; i++) {
      r = (await pipe.send({action: 'advance', requestId: i, seconds: .25})).json;
      assert(
          !r.error && !r.advanceUnconfirmed && r.advanceAck?.requestId === i &&
              r.advanceAck.inputSecondsConsumed > 0 && r.elapsed > previous,
          'advance failed');
      previous = r.elapsed;
      if (r.impactOwners.rows.some(row => row.id === target[0]))
        observed = true;
      else if (observed) {
        released = true;
        break;
      }
    }
    assert(observed && released, 'impact did not release');
  } finally {
    await pipe.close();
  }
  const bytes = fs.readFileSync(trace);
  const parsed = JSON.parse(bytes);
  assert.equal(parsed.version, 1);
  assert(parsed.events.length);
  fs.writeFileSync(dest, bytes, {flag: 'wx'});
  console.log(`recorded ${parsed.events.length} events, ${bytes.length} bytes`);
}
main()
    .catch(e => {
      console.error(e.stack || e);
      process.exitCode = 1;
    })
    .finally(() => fs.rmSync(tmp, {recursive: true, force: true}));
