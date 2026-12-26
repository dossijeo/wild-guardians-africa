'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {spawnSync} = require('node:child_process');
const [dir, build, packs, file] = process.argv.slice(2);
if (!file) throw Error('usage: frames-test.cjs <engine> <wasm-build> <packs> <raid-motion.json>');
const host = path.resolve(dir, 'campaign.cjs'), snapshot = fs.readFileSync(file, 'utf8');
const base = {
  ...process.env,
  WG_CAMPAIGN_PHYSICS: path.resolve(build),
  WG_MOTION_PACKS: path.resolve(packs)
};
delete base.WG_CAMPAIGN_FRAMES;
const start = {
  action: 'start',
  snapshot,
  nativeAnimals: 1,
  traceImpact: 1,
  impactMetadataOnly: 1
};
function run(commands, framed, stats) {
  const env = {...base};
  if (framed) env.WG_CAMPAIGN_FRAMES = '1';
  if (stats) env.WG_CAMPAIGN_PAIR_TRACE = '1';
  const startTime = Date.now();
  const child = spawnSync(process.execPath, [host], {
    input: commands.map(x => JSON.stringify(x) + '\n').join(''),
    env,
    timeout: 90000,
    maxBuffer: 128 << 20
  });
  if (child.error) throw child.error;
  if (child.stderr.length)
    process.stderr.write(child.stderr.subarray(Math.max(0, child.stderr.length - 1200)));
  assert.equal(child.status, 0, 'host exit');
  if (stats) {
    for (const match of child.stderr.toString().matchAll(/^PAIR_STATS (.+)$/gm))
      stats.push(JSON.parse(match[1]));
  }
  let frames = [];
  if (!framed)
    frames = child.stdout.toString('utf8').trim().split('\n').filter(Boolean).map(
        s => ({json: JSON.parse(s), binary: Buffer.alloc(0)}));
  else {
    const b = child.stdout;
    let p = 0;
    while (p < b.length) {
      assert(p + 12 <= b.length, 'truncated header');
      assert.equal(b.toString('ascii', p, p + 4), 'WGP1');
      const j = b.readUInt32LE(p + 4), n = b.readUInt32LE(p + 8);
      p += 12;
      assert(
          j >= 1 && j <= 96 * 1024 * 1024 && n <= 4 * 1024 * 1024 && p + j + n <= b.length,
          'invalid frame lengths');
      const bytes = b.subarray(p, p + j);
      assert(!bytes.includes(10), 'JSON contains LF');
      const json = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
      p += j;
      frames.push({json, binary: b.subarray(p, p + n)});
      p += n;
    }
  }
  assert.equal(frames.length, commands.length, 'reply count');
  console.log(framed ? 'framed' : 'plain', 'bytes', child.stdout.length, 'ms', Date.now() - startTime);
  return frames;
}
const [probe] = run([start], false);
const targetId = probe.json.defense.beasts.find(row => row[3] > 0 && row[4])?.[0];
assert.equal(targetId, 'animal-2599');
assert(probe.json.defense.enabled[3]);
const commands = [start, {action: 'attack', targetId}];
for (let i = 1; i <= 12; i++) commands.push({action: 'advance', requestId: i, seconds: .05});
commands.push({action: 'save'});
for (let i = 1; i <= 44; i++) commands.push({action: 'advance', requestId: 12 + i, seconds: .25});
commands.push({action: 'save'});
const plain = run(commands, false), framed = run(commands, true);
let samples = 0, changed = false, lastPose, first = false, released = false;
const phases = new Set();
let exitCount = 0;
for (let i = 0; i < commands.length; i++) {
  const a = plain[i].json, {json: b, binary} = framed[i];
  assert(!a.error && !b.error && !b.localPhysics && !b.palettes.length);
  for (const k
           of ['day', 'note', 'pauses', 'result', 'energy', 'advanceAck', 'advanceUnconfirmed', 'money',
               'elapsed'])
    assert.deepEqual(b[k], a[k], `${i} ${k}`);
  assert.equal(b.impactOwners.seq, i + 1);
  assert.equal(b.impactOwners.session, framed[0].json.impactOwners.session);
  const strip = rows => rows.map(({joints, ...rest}) => rest);
  assert.deepEqual(strip(b.impactOwners.rows), a.impactOwners.rows, `owners ${i}`);
  let offset = 0;
  for (const row of b.impactOwners.rows) {
    assert.equal(row.id, targetId);
    assert.equal(row.palette, false);
    assert(Number.isInteger(row.joints) && row.joints >= 1 && row.joints <= 256, 'missing pose');
    const size = 24 + 64 * row.joints;
    assert(offset + size <= binary.length, 'short pose');
    for (let k = 0; k < 3; k++)
      assert(Number.isFinite(binary.readDoubleLE(offset + k * 8)), 'invalid origin');
    for (let k = 0; k < 16 * row.joints; k++)
      assert(Number.isFinite(binary.readFloatLE(offset + 24 + k * 4)), 'invalid matrix');
    const pose = binary.subarray(offset + 24, offset + size);
    if (lastPose && !lastPose.equals(pose)) changed = true;
    lastPose = Buffer.from(pose);
    offset += size;
    samples++;
    phases.add(row.phase);
    first = true;
  }
  assert(!a.impactOwners.exits || a.impactOwners.exits.length === 0, 'exit leaked into host without frames');
  const exits = b.impactOwners.exits ?? [];
  assert(Array.isArray(exits) && exits.length <= 256, 'invalid exits');
  const ids = new Set();
  for (const exit of exits) {
    assert.equal(exit.id, 'animal-2599');
    assert.equal(exit.species, 'warthog');
    assert(!ids.has(exit.id) && !b.impactOwners.rows.some(row => row.id === exit.id), 'duplicate owner');
    ids.add(exit.id);
    const actor = b.actors.find(row => !Array.isArray(row) && row.id === exit.id);
    assert(actor && actor.species === exit.species, 'exit has no matching ordinary animal');
    assert(Number.isFinite(exit.at) && exit.at >= 0 && exit.at <= b.elapsed, 'invalid exit time');
    assert(Number.isInteger(exit.bones) && exit.bones >= 1 && exit.bones <= 256, 'invalid exit bones');
    const length = (exit.bones + 2) * 80;
    assert(offset + length <= binary.length, 'short exit transforms');
    for (let t = 0; t < exit.bones + 2; t++) {
      const v = Array.from({length: 10}, (_, k) => binary.readDoubleLE(offset + t * 80 + k * 8));
      assert(v.every(Number.isFinite), 'nonfinite exit transform');
      const q = Math.hypot(...v.slice(3, 7));
      assert(q > .999 && q < 1.001, 'invalid quaternion');
      assert(v.slice(7, 10).every(x => Math.abs(x) > 1e-12), 'zero transform scale');
    }
    offset += length;
    exitCount++;
  }
  assert.equal(offset, binary.length, 'extra binary');
  if (first && !b.impactOwners.rows.length) released = true;
}
assert.equal(framed[1].json.note, '');
assert.equal(framed[14].json.note, 'save-unavailable');
assert(!framed[14].json.save);
assert(framed.at(-1).json.save);
assert(JSON.parse(framed.at(-1).json.save).workerNativeAuthorityCheckpoint);
assert(
    samples > 1 && changed && released && phases.has('falling') && phases.has('rolling') &&
    phases.has('recovering'));
assert(exitCount > 0, 'no recovery exit');
const saved = framed.at(-1).json;
const resumedStart = {
  ...start,
  snapshot: saved.save
};
const [resumed, next] = run([resumedStart, {action: 'advance', requestId: 1, seconds: .05}], true);
for (const k of ['day', 'elapsed', 'money']) assert.equal(resumed.json[k], saved[k], `reopen ${k}`);
assert.notEqual(resumed.json.impactOwners.session, saved.impactOwners.session);
assert(!resumed.json.impactOwners.rows.length && !(resumed.json.impactOwners.exits ?? []).length);
assert.equal(resumed.binary.length, 0);
assert(next.json.elapsed >= resumed.json.elapsed);
console.log({targetId, samples, phases: [...phases], released, exitCount});

// Same snapshot and targets in both orders. An overlap in time does not
// imply a contact. Only the reverse order brings these two rigs together.
for (const reverse of [false, true]) {
  const targets = [targetId, 'animal-2600'];
  if (reverse) targets.reverse();
  const pair = [start, {action: 'attack', targetId: targets[0]}], stats = [];
  let rid = 0;
  for (let i = 0; i < 20; ++i) pair.push({action: 'advance', requestId: ++rid, seconds: .1});
  pair.push({action: 'attack', targetId: targets[1]});
  for (let i = 0; i < 52; ++i) pair.push({action: 'advance', requestId: ++rid, seconds: .25});
  pair.push({action: 'save'});
  const replies = run(pair, true, stats);
  assert(replies.every(x => !x.json.error), 'pair rejected');
  assert(replies.some(x => x.json.impactOwners.rows.length === 2), 'no simultaneous knockdowns');
  assert.deepEqual(
      replies.flatMap(x => (x.json.impactOwners.exits ?? []).map(e => e.id)).sort(),
      [targetId, 'animal-2600']);
  assert.equal(stats.length, 2);
  const [tests, candidates, overlaps, minRoot, maxDepth] = stats.at(-1);
  assert(tests > 0 && candidates <= tests && minRoot >= 0 && maxDepth >= 0);
  assert(
      reverse ? candidates > 0 && overlaps > 0 && maxDepth > 0 : overlaps === 0, 'unexpected pair contact');
  assert(replies.at(-1).json.save);
  if (reverse) {
    const headless = [];
    const ordinary = run(pair, false, headless);
    assert.deepEqual(headless, stats);
    for (const [i, {json}] of ordinary.entries()) {
      for (const field
               of ['day', 'note', 'elapsed', 'money', 'energy', 'defense', 'result', 'advanceAck',
                   'advanceUnconfirmed'])
        assert.deepEqual(json[field], replies[i].json[field], field + ' ' + i);
    }
    assert(ordinary.at(-1).json.save);
  }
  console.log({reverse, tests, candidates, overlaps, minRoot, maxDepth});
}
