'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {performance} = require('node:perf_hooks');
const {NightPipe} = require('./night-pipe.cjs');
const {NightStats} = require('./night-stats.cjs');
const {nightRoute, finishNight} = require('./night-route.cjs');
const [dir, build, packs, file, installed] = process.argv.slice(2);
if (!file)
  throw Error('usage: night-test.cjs <engine> <wasm-build> <packs> <raid-motion.json> [reference-engine]');
const host = path.resolve(dir, 'campaign.cjs'), snapshot = fs.readFileSync(file, 'utf8');
const env = {
  ...process.env,
  WG_CAMPAIGN_PHYSICS: path.resolve(build),
  WG_MOTION_PACKS: path.resolve(packs),
  WG_NIGHT_PROFILE: '1',
  WG_CAMPAIGN_PAIR_TRACE: '1'
};
const start = {
  action: 'start',
  snapshot,
  nativeAnimals: 1,
  traceImpact: 1,
  impactMetadataOnly: 1
};
const state = ({day, nights, time, elapsed, money, energy, raid, pauses, workers, result, hiring}) =>
    ({day, nights, time, elapsed, money, energy, raid, pauses, workers, result, hiring});
function record(cmd, r) {
  const {note, advanceAck, advanceUnconfirmed, defense} = r;
  return {
    action: cmd.action,
    requestId: cmd.requestId,
    seconds: cmd.seconds,
    targetId: cmd.targetId,
    ...state(r),
    note,
    advanceAck,
    advanceUnconfirmed,
    defense,
    rows: r.impactOwners.rows.map(({joints, ...owner}) => owner)
  };
}

async function run(framed, checkpoint, reference, legacy = false) {
  const engine = legacy ? path.resolve(installed, 'campaign.cjs') : host;
  const launch = {...start};
  if (legacy) delete launch.impactMetadataOnly;
  const child = new NightPipe(engine, {...env, WG_CAMPAIGN_FRAMES: framed ? '1' : '0'}, framed);
  const stats = new NightStats(), history = [], exits = [];
  let seq = 0, session, first, saved, last, legacyPoses = 0;
  const send = async cmd => {
    const t = performance.now();
    const {json, bytes, binaryBytes} = await child.send(cmd);
    stats.add(cmd.action, performance.now() - t, bytes, binaryBytes, json);
    const owners = json.impactOwners;
    assert(owners?.session && !json.localPhysics);
    if (legacy)
      legacyPoses += json.palettes.length;
    else
      assert(!json.palettes.length);
    session ??= owners.session;
    assert.equal(owners.session, session);
    assert.equal(owners.seq, ++seq);
    const exit = owners.exits ?? [];
    if (framed) {
      let expected = 0;
      for (const row of owners.rows) {
        assert(Number.isInteger(row.joints) && row.joints > 0 && row.joints <= 256);
        expected += 24 + row.joints * 64;
      }
      for (const row of exit) {
        assert(Number.isInteger(row.bones) && row.bones > 0 && row.bones <= 256);
        expected += (row.bones + 2) * 80;
        exits.push(row.id);
      }
      assert.equal(binaryBytes, expected);
    } else
      assert(!binaryBytes && !exit.length);
    const row = record(cmd, json);
    if (reference)
      assert.deepEqual(row, reference[seq - 1], 'Publication changed command ' + seq);
    else
      history.push(row);
    return json;
  };
  try {
    if (checkpoint) {
      first = await send({...start, snapshot: checkpoint.save});
      assert.notEqual(first.impactOwners.session, checkpoint.impactOwners.session);
      assert.deepEqual(state(first), state(checkpoint));
      assert.deepEqual(first.defense.beasts, checkpoint.defense.beasts);
      assert(!first.impactOwners.rows.length && !exits.length);
      last = await finishNight(send, first);
    } else {
      ({first, saved, last} = await nightRoute(send, launch));
      assert(JSON.parse(saved.save).workerNativeAuthorityCheckpoint);
      if (framed) assert.deepEqual(exits.sort(), ['animal-2599', 'animal-2600']);
    }
    assert(!last.raid && last.nights === first.nights + 1 && last.pauses.includes('hiring'));
    assert.equal(last.impactOwners.rows.length, 0);
    if (reference) assert.equal(seq, reference.length);
  } finally {
    try {
      await child.close();
    } finally {
      if (!last) console.error('stopped after', seq, child.stderr.slice(-850));
    }
  }
  const memory = [], pairs = [];
  for (const line of child.stderr.split(/\r?\n/)) {
    if (line.startsWith('NIGHT_MEMORY ')) {
      const sample = JSON.parse(line.slice(13));
      stats.observe(sample);
      memory.push(sample);
    } else if (line.startsWith('PAIR_STATS '))
      pairs.push(JSON.parse(line.slice(11)));
  }
  assert.equal(memory[0]?.seq, 1);
  assert.equal(memory.at(-1)?.seq, seq);
  if (legacy)
    assert(legacyPoses > 0, 'reference supplied no physical palettes');
  else if (!checkpoint)
    assert(pairs.some(pair => pair[2] > 0), 'expected physical contacts');
  const label =
      legacy ? 'reference-json' : (framed ? 'poses' : 'metadata') + (checkpoint ? '-reopen' : '-full');
  console.log(
      'NIGHT_RESULT', JSON.stringify({label, final: state(last), ...stats.summary(), legacyPoses, pairs}));
  console.log('NIGHT_SAMPLES', label, JSON.stringify(memory));
  return {history, saved, last, pairs};
}
async function main() {
  console.log('NIGHT_NODE', process.version);
  const plain = await run(false);
  const framed = await run(true, null, plain.history);
  assert.deepEqual(framed.pairs, plain.pairs);
  const replay = await run(true, framed.saved);
  await run(false, framed.saved, replay.history);
  assert.deepEqual(state(replay.last), state(framed.last));
  if (installed) {
    // Identical commands, but the original physical solver can choose a
    // different landing. Compare the scenario and report both outcomes.
    const original = await run(false, null, null, true);
    const route = rows =>
        rows.map(({action, requestId, targetId, seconds}) => [action, requestId, targetId, seconds]);
    assert.deepEqual(route(original.history), route(plain.history));
  }
}
main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
