'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const [host, wasm, packs, snapshot] = process.argv.slice(2);
if (!snapshot) throw Error('usage: repeated-hit.cjs <host> <wasm> <packs> <snapshot>');
const {NightPipe} = require('./night-pipe.cjs');
const pipe = new NightPipe(
    path.resolve(host), {
      ...process.env,
      WG_CAMPAIGN_PHYSICS: path.resolve(wasm),
      WG_MOTION_PACKS: path.resolve(packs),
      WG_CAMPAIGN_FRAMES: '1'
    },
    true);
(async () => {
  let rid = 0, binary = 0, steps = 0, firstHit = false, secondHit = false, seenOwner = false,
      recovered = false, secondNote = null, secondObserved = false, secondWhileOwned = false,
      firstMarker = null, secondMarker = null, activeSpecies = new Set(), session;
  const send = async cmd => {
    const frame = await pipe.send(cmd);
    binary += frame.binaryBytes;
    const r = frame.json;
    assert(!r.error);
    if (r.impactOwners) {
      session ??= r.impactOwners.session;
      assert.equal(r.impactOwners.session, session);
    }
    return r;
  };
  const tick = async (r, dt) => {
    const prev = r.elapsed, id = ++rid, n = await send({action: 'advance', requestId: id, seconds: dt});
    assert.equal(n.advanceAck?.requestId, id);
    assert.equal(n.advanceAck.inputSecondsConsumed, dt);
    assert(n.elapsed > prev, 'advance stopped');
    return n;
  };
  try {
    let r = await send({
      action: 'start',
      snapshot: fs.readFileSync(snapshot, 'utf8'),
      nativeAnimals: 1,
      traceImpact: 1,
      impactMetadataOnly: 1
    });
    const invalid = await send({action: 'attack', targetId: 'animal-invalid'});
    assert.equal(invalid.note, 'target-unavailable', 'invalid target guard');
    assert.equal(invalid.elapsed, r.elapsed);
    r = invalid;
    const eligible = (r.defense?.beasts ?? []).find(x => x[3] > 0 && x[4]);
    assert(eligible && r.defense.enabled[3], 'no valid attack');
    const id = eligible[0];
    r = await send({action: 'attack', targetId: id});
    assert.equal(r.note, '', 'first attack rejected');
    firstHit = true;
    for (let i = 0; i < 80; i++) {
      r = await tick(r, .25);
      steps++;
      const rows = r.impactOwners?.rows ?? [];
      for (const row of rows) activeSpecies.add(row.species);
      const own = rows.find(x => x.id === id);
      if (own) {
        seenOwner = true;
        if (firstMarker === null) firstMarker = own.at;
        if (secondHit && own.at > firstMarker && Number.isFinite(own.impactAt) && own.impactAt <= r.elapsed) {
          secondObserved = true;
          secondMarker = own.at;
        }
      } else if (seenOwner && (!secondHit || secondObserved))
        recovered = true;
      if (seenOwner && !secondHit && r.defense?.enabled?.[3] &&
          r.defense.beasts?.some(x => x[0] === id && x[3] > 0 && x[4])) {
        secondWhileOwned = !!own;
        const hit = await send({action: 'attack', targetId: id});
        secondNote = hit.note;
        secondHit = hit.note === '';

        if (secondHit) recovered = false;
        r = hit;
      }
      if (recovered && steps >= 8 && (!secondHit || secondObserved)) break;
    }
    assert(firstHit && seenOwner, 'first attack never produced confirmed physical owner');
    assert(recovered, 'first physical owner did not release within 20 seconds');
    assert(secondHit, 'second command never accepted');
    assert(
        Number.isFinite(firstMarker) && Number.isFinite(secondMarker) && secondMarker > firstMarker,
        'missing or stale contact');
    assert(secondObserved, 'second accepted strike did not reach contact');
    const before = r.elapsed;
    r = await tick(r, .25);
    assert(r.elapsed > before, 'no continuation after recovery');
    console.log(JSON.stringify({
      snapshot: path.basename(snapshot),
      id,
      firstHit,
      secondHit,
      secondNote,
      firstMarker,
      secondMarker,
      secondObserved,
      secondWhileOwned,
      seenOwner,
      recovered,
      activeSpecies: [...activeSpecies],
      steps,
      binaryBytes: binary,
      continuation: r.elapsed
    }));
  } finally {
    await pipe.close();
  }
})().catch(error => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
