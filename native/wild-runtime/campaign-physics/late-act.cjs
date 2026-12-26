'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const [packageDir, snapshot] = process.argv.slice(2);
if (!snapshot) throw Error('usage: late-act.cjs <SDL-package-dir> <real-snapshot>');
const {NightPipe} = require('./night-pipe.cjs');
const root = path.resolve(packageDir), raw = fs.readFileSync(snapshot, 'utf8'), savedState = JSON.parse(raw);
const pipe = new NightPipe(
    path.join(root, 'engine', 'campaign.cjs'), {
      ...process.env,
      WG_CAMPAIGN_PHYSICS: path.join(root, 'engine'),
      WG_MOTION_PACKS: path.join(root, 'motion-packs'),
      WG_CAMPAIGN_FRAMES: '1'
    },
    true);
(async () => {
  let id = 0, seq = 0, session = null, bytes = 0;
  const send = async c => {
    const frame = await pipe.send(c);
    bytes += frame.binaryBytes;
    const r = frame.json;
    assert(r.impactOwners?.session);
    session ??= r.impactOwners.session;
    assert.equal(r.impactOwners.session, session);
    assert.equal(r.impactOwners.seq, ++seq);
    if (c.action === 'advance') {
      assert(!r.advanceUnconfirmed, 'receipt required');
      assert.equal(r.advanceAck?.requestId, c.requestId);
      assert(
          r.advanceAck.inputSecondsConsumed > 0 && r.advanceAck.inputSecondsConsumed <= c.seconds,
          'invalid receipt');
    }
    return r;
  };
  try {
    let r = await send({
      action: 'start',
      snapshot: raw,
      nativeAnimals: 1,
      traceImpact: 1,
      impactMetadataOnly: 1,
      musicEvents: 1
    });
    const first = {day: r.day, nights: r.nights, result: r.result, elapsed: r.elapsed};
    let seen =
        savedState.cinematicSeenAct ?? Math.min(10, Math.floor((savedState.completedNights ?? 0) / 10));
    const due = () => {
      const completed = Math.min(10, Math.floor(r.nights / 10));
      return completed > seen ?
          (completed === 10 ? (r.result === 'victory' ? 10 : 0) : (r.hiring ? seen + 1 : 0)) :
          0;
    };
    const pendingInitially = due();
    if (!pendingInitially) {
      const before = JSON.stringify({elapsed: r.elapsed, pauses: r.pauses, result: r.result});
      for (const action of ['cinematicStart', 'cinematicFinish']) {
        const result = await send({action, act: Math.min(10, seen + 1)});
        assert(result.note, 'unexpected cinematic acceptance');
        assert.equal(
            JSON.stringify({elapsed: result.elapsed, pauses: result.pauses, result: result.result}), before);
        r = result;
      }
      if (r.result !== 'victory') {
        const post = await send({action: 'continuePostgame'});
        assert.equal(post.note, 'unavailable');
        assert.equal(post.elapsed, r.elapsed);
        r = post;
      }
    }
    if (!r.hiring && !r.result) {
      for (let i = 0; i < 1200 && !r.hiring && !r.result; i++) {
        const old = r.elapsed;
        r = await send({action: 'advance', requestId: ++id, seconds: 1});
        assert(r.elapsed > old, 'no progress');
        assert(!r.pauses.length || r.hiring, 'unexpected pause');
      }
    }
    assert(r.hiring || r.result, 'night boundary not reached');
    const act = due();
    assert.equal(r.music.act, act);
    let checkedAct = false, postgame = false;
    if (act) {
      const before = r.elapsed;
      let s = await send({action: 'cinematicStart', act});
      assert.equal(s.note, '');
      assert(s.pauses.includes('campaign-cinematic'));
      assert.equal(s.elapsed, before);
      s = await send({action: 'cinematicFinish', act});
      assert.equal(s.note, '');
      assert(!s.pauses.includes('campaign-cinematic'));
      assert.equal(s.elapsed, before);
      seen = act;
      checkedAct = true;
      r = s;
      const repeat = await send({action: 'cinematicFinish', act});
      assert(repeat.note, 'duplicate finish accepted');
      r = repeat;
    }
    if (r.result === 'victory') {
      r = await send({action: 'continuePostgame'});
      assert.equal(r.note, '');
      assert.equal(r.result, null);
      assert(r.hiring);
      postgame = true;
    }
    if (!r.result && r.hiring) {
      const checkpoint = await send({action: 'save'});
      assert(checkpoint.save, 'save unavailable at hiring');
      const parsed = JSON.parse(checkpoint.save);
      if (checkedAct) assert.equal(parsed.cinematicSeenAct, seen);
    }
    console.log(JSON.stringify({
      snapshot: path.basename(snapshot),
      first,
      final: {day: r.day, nights: r.nights, result: r.result, hiring: r.hiring, elapsed: r.elapsed},
      pendingInitially,
      act: act || null,
      checkedAct,
      postgame,
      advanceReceipts: id,
      replies: seq,
      binaryBytes: bytes,
      limitation: !act ? 'No eligible act on this night' : null
    }));
  } finally {
    await pipe.close();
  }
})().catch(e => {
  console.error(e.stack || e);
  process.exitCode = 1;
});
