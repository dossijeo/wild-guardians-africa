'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const [stage, packs, snapshot] = process.argv.slice(2);
if (!snapshot) throw Error('usage: receipt-night.cjs <stage> <packs> <snapshot>');
const {NightPipe} = require('./night-pipe.cjs');
const env = {
  ...process.env,
  WG_CAMPAIGN_PHYSICS: path.resolve(stage),
  WG_MOTION_PACKS: path.resolve(packs),
  WG_CAMPAIGN_FRAMES: '1'
};
const host = path.resolve(stage, 'campaign.cjs'), source = fs.readFileSync(snapshot, 'utf8');
const start = snapshot =>
    ({action: 'start', snapshot, nativeAnimals: 1, traceImpact: 1, impactMetadataOnly: 1});
function open() {
  return new NightPipe(host, env, true);
}
function runner(pipe) {
  let id = 0, seq = 0, session = null, bytes = 0;
  return {
    async send(cmd) {
      const frame = await pipe.send(cmd);
      bytes += frame.binaryBytes;
      const r = frame.json;
      assert(!r.error);
      const owners = r.impactOwners;
      assert(owners?.session && Array.isArray(owners.rows));
      session ??= owners.session;
      assert.equal(owners.session, session);
      assert.equal(owners.seq, ++seq);
      if (cmd.action === 'advance') {
        assert(!r.advanceUnconfirmed, 'advance receipt required');
        const ack = r.advanceAck;
        assert.equal(ack?.requestId, cmd.requestId);
        assert(
            Number.isFinite(ack.inputSecondsConsumed) && ack.inputSecondsConsumed > 0 &&
                ack.inputSecondsConsumed <= cmd.seconds,
            'invalid input receipt');
      }
      return r;
    },
    next() {
      return ++id;
    },
    stats() {
      return {responses: seq, binaryBytes: bytes};
    }
  };
}
async function advance(x, last, seconds) {
  const r = await x.send({action: 'advance', requestId: x.next(), seconds});
  assert(r.elapsed > last.elapsed, 'clock did not advance');
  assert(!r.result, 'campaign ended before hiring');
  return r;
}
async function finish(x, r, day) {
  for (let i = 0; i < 1200; i++) {
    if (r.hiring) {
      assert(!r.raid && r.day > day && r.pauses.includes('hiring'));
      return r;
    }
    assert(!r.result && Array.isArray(r.pauses) && !r.pauses.length, 'unexpected pause/result');
    r = await advance(x, r, 1);
  }
  throw Error('night bound exhausted');
}
async function main() {
  let a = open(), x = runner(a), saved, initial, end, attacked, observed = false, released = false;
  try {
    initial = await x.send(start(source));
    let r = initial;
    assert(r.raid, 'snapshot has no active raid');
    const target = r.defense?.beasts?.find(v => v[3] > 0 && v[4]);
    assert(target && r.defense.enabled[3], 'no eligible target');
    attacked = target[0];
    r = await x.send({action: 'attack', targetId: attacked});
    assert.equal(r.note, '', 'attack rejected');
    for (let i = 0; i < 100; i++) {
      r = await advance(x, r, .25);
      const owner = r.impactOwners.rows.find(row => row.id === attacked);
      if (owner)
        observed = true;
      else if (observed) {
        released = true;
        break;
      }
    }
    assert(observed && released, 'physical impact did not complete');
    saved = await x.send({action: 'save'});
    assert(saved.save && saved.note !== 'save-unavailable', 'save unavailable');
    assert.equal(saved.elapsed, r.elapsed);
    assert(!saved.impactOwners.rows.length, 'save has live owner');
    end = await finish(x, saved, initial.day);
    assert.equal(end.nights, initial.nights + 1, 'night count did not advance');
    console.log('ORIGINAL', JSON.stringify({
      snapshot: path.basename(snapshot),
      target: attacked,
      day: end.day,
      nights: end.nights,
      elapsed: end.elapsed,
      ...x.stats()
    }));
  } finally {
    await a.close();
  }
  const b = open(), y = runner(b);
  try {
    const reopened = await y.send(start(saved.save));
    assert.notEqual(reopened.impactOwners.session, saved.impactOwners.session);
    for (const key of ['day', 'nights', 'time', 'elapsed', 'money', 'energy', 'raid'])
      assert.deepEqual(reopened[key], saved[key], `restore ${key}`);
    const resumed = await finish(y, reopened, initial.day);
    for (const key of ['day', 'nights', 'hiring', 'result'])
      assert.deepEqual(resumed[key], end[key], `finish ${key}`);
    console.log('RESUMED', JSON.stringify({
      snapshot: path.basename(snapshot),
      day: resumed.day,
      nights: resumed.nights,
      elapsed: resumed.elapsed,
      ...y.stats()
    }));
  } finally {
    await b.close();
  }
}
main().catch(e => {
  console.error(e.stack || e);
  process.exitCode = 1;
});
