'use strict';
// node actors/compare-live.cjs <original engine dir/campaign.cjs> <parallel engine dir/campaign.cjs> <fixture.json.gz>
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {readFileSync, existsSync, statSync} = require('node:fs');
const {gunzipSync} = require('node:zlib');
const path = require('node:path');
const [original, parallel, fixture, ...extra] = process.argv.slice(2);
if (!original || !parallel || !fixture || extra.length) {
  console.error('Usage: node actors/compare-live.cjs <original engine> <parallel engine> <fixture.json.gz>');
  process.exitCode = 2;
} else {
  try {
    main();
  } catch (error) {
    console.error(error.stack || String(error));
    process.exitCode = 1;
  }
}
function main() {
  const snapshot = gunzipSync(readFileSync(fixture)).toString('utf8');
  const {
    structures: [center],
    raid: {
      animals: [beast],
    },
  } = JSON.parse(snapshot);
  assert.ok(center && beast && beast.id, 'fixture needs a center and an animal');
  const advance = (n) => Array.from({length: n}, () => ({action: 'advance', seconds: 0.15}));
  const attack = {action: 'attack', targetId: beast.id};
  const commands = [
    {action: 'start', snapshot},
    {action: 'shield', x: center.x, z: center.z + 1},
    attack,
    ...advance(2),
    attack,
    ...advance(5),
    {action: 'save'},
    ...advance(140),
  ];
  const input = commands.map((c) => JSON.stringify(c) + '\n').join('');
  function run(location, label) {
    const resolved = path.resolve(location);
    const dir = statSync(resolved).isDirectory() ? resolved : path.dirname(resolved);
    const script = statSync(resolved).isDirectory() ? path.join(resolved, 'campaign.cjs') : resolved;
    // Packaged engine may ship its own runtime; otherwise use this Node executable.
    const ownNode = path.join(dir, process.platform === 'win32' ? 'node.exe' : 'node');
    const node = existsSync(ownNode) ? ownNode : process.execPath;
    const child = spawnSync(node, [script], {
      input,
      encoding: 'utf8',
      windowsHide: true,
      shell: false,
      timeout: 120000,
      maxBuffer: 128 * 1024 * 1024,
      cwd: dir,
    });
    if (child.error)
      throw new Error(
        `${label}: child failed (${child.error.code || child.error.message}): ${child.error.message}`,
      );
    if (child.status !== 0)
      throw new Error(
        `${label}: exit ${child.status}, signal ${child.signal || 'none'}: ${(child.stderr || child.stdout || '').slice(-1400)}`,
      );
    const lines = child.stdout.split(/\r?\n/);
    if (lines.at(-1) === '') lines.pop();
    assert.equal(lines.length, commands.length, `${label}: wrong number of responses`);
    return lines.map((line, i) => {
      let value;
      try {
        value = JSON.parse(line);
      } catch (e) {
        throw new Error(`${label}: response ${i} is not JSON: ${e.message}`);
      }
      assert.ok(
        value && !value.error,
        `${label}: ${commands[i].action}: ${value?.error || 'empty response'}`,
      );
      return value;
    });
  }
  const a = run(original, 'original'),
    b = run(parallel, 'parallel');
  function verify(views, label) {
    assert.equal(views[1].defense.effects[0][0], 'shield', label);
    assert.equal(views[1].gesture.kind, 'shield', label);
    assert.equal(views[1].defense.cooldown, 90, label);
    assert.equal(views[2].note, 'target-unavailable', label);
    assert.equal(views[2].defense.enabled[3], false, label);
    assert.deepEqual(views[2].cues ?? [], [], label);
    assert.equal(views[4].defense.enabled[3], true, label);
    assert.equal(views[5].note, '', label);
    assert.equal(views[5].gesture.kind, 'attack', label);
    assert.ok(Number.isFinite(views[5].gesture.origin.y), label);
    assert.equal(views[11].note, 'save-unavailable', label);
    assert.ok(!views[11].save, label);
    let rows = 0;
    for (const [i, v] of views.entries()) {
      assert.ok(
        Array.isArray(v.actors) && Array.isArray(v.palettes),
        `${label}: missing actors or palettes at ${i}`,
      );
      for (const row of v.palettes) {
        assert.ok(
          Array.isArray(row) && row.length === 5 && row[0] === beast.id,
          `${label}: wrong pose identity at ${i}`,
        );
        assert.ok(
          row.slice(1, 4).every(Number.isFinite) &&
            Array.isArray(row[4]) &&
            row[4].length > 0 &&
            row[4].length % 16 === 0 &&
            row[4].every(Number.isFinite),
          `${label}: invalid pose at ${i}`,
        );
        rows++;
      }
    }
    assert.ok(rows > 1, `${label}: no meaningful impact poses`);
    const poses = views.flatMap((v) => v.palettes);
    assert.notDeepEqual(poses[0][4], poses.at(-1)[4], `${label}: impact poses never change`);
    assert.equal(
      views.flatMap((v) => v.cues ?? []).filter((s) => s === 'beast_take_damage').length,
      1,
      label,
    );
    const last = views.at(-1);
    assert.deepEqual(last.palettes, [], label);
    assert.equal(last.gesture, null, label);
    assert.deepEqual(last.defense.effects, [], label);
    assert.ok(last.defense.cooldown > 0 && !last.defense.enabled[0], label);
    assert.equal(last.placed.structures[0].hp, center.hp, label);
    assert.ok(
      last.actors.some(([id, , clip]) => id === beast.id && ['run', 'walk'].includes(clip)),
      label,
    );
    return rows;
  }
  const rowsA = verify(a, 'original'),
    rowsB = verify(b, 'parallel');
  const tolerance = 1e-4,
    stats = {count: 0, max: 0, path: ''};
  const isPose = (keys) =>
    (keys[1] === 'palettes' &&
      typeof keys[2] === 'number' &&
      ((typeof keys[3] === 'number' && keys[3] >= 1 && keys[3] <= 3) ||
        (keys[3] === 4 && typeof keys[4] === 'number'))) ||
    (keys[1] === 'actors' &&
      typeof keys[2] === 'number' &&
      typeof keys[3] === 'number' &&
      keys[3] >= 3 &&
      keys[3] <= 7);
  function compare(x, y, keys) {
    const at = keys.map((v, i) => (typeof v === 'number' ? `[${v}]` : i ? `.${v}` : v)).join('');
    // A successful save is JSON text. Ignore only its newly generated slotId.
    if (keys.length === 2 && keys[1] === 'save' && typeof x === 'string' && typeof y === 'string') {
      const left = JSON.parse(x),
        right = JSON.parse(y);
      assert.ok(
        typeof left.slotId === 'string' && typeof right.slotId === 'string',
        `${at}: missing saved slot`,
      );
      delete left.slotId;
      delete right.slotId;
      return compare(left, right, [...keys, 'snapshot']);
    }
    if (typeof x === 'number' && typeof y === 'number') {
      assert.ok(Number.isFinite(x) && Number.isFinite(y), `${at}: nonfinite number`);
      if (isPose(keys)) {
        const diff = Math.abs(x - y);
        stats.count++;
        if (diff > stats.max) {
          stats.max = diff;
          stats.path = at;
        }
        assert.ok(diff <= tolerance, `${at}: ${x} vs ${y}; difference ${diff} > ${tolerance}`);
      } else assert.equal(y, x, `${at}: numeric difference`);
      return;
    }
    if (Array.isArray(x)) {
      assert.ok(Array.isArray(y), `${at}: expected array`);
      assert.equal(y.length, x.length, `${at}: array length`);
      for (let i = 0; i < x.length; i++) compare(x[i], y[i], [...keys, i]);
      return;
    }
    if (x && typeof x === 'object') {
      assert.ok(y && typeof y === 'object' && !Array.isArray(y), `${at}: expected object`);
      const kx = Object.keys(x).sort(),
        ky = Object.keys(y).sort();
      assert.deepEqual(ky, kx, `${at}: object keys`);
      for (const k of kx) compare(x[k], y[k], [...keys, k]);
      return;
    }
    assert.deepEqual(y, x, `${at}: value`);
  }
  compare(a, b, []);
  assert.ok(stats.count > 0, 'no actor or physical pose values were compared');
  console.log(
    JSON.stringify({
      species: beast.species,
      responses: a.length,
      poseRows: [rowsA, rowsB],
      poseNumbers: stats.count,
      maxAbsoluteDifference: stats.max,
      maxPath: stats.path,
      tolerance,
    }),
  );
}
