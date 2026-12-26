'use strict';
const assert = require('node:assert/strict');

// A send function identifies one live host session. Request IDs remain unique
// across the paired route and its continuation; a resumed host may start anew.
const counters = new WeakMap();
function checked(reply) {
  assert(reply && typeof reply === 'object' && !reply.error, reply?.error || 'Missing host reply');
  assert(Number.isFinite(reply.elapsed), 'Missing confirmed elapsed time');
  return reply;
}
async function advance(send, previous, seconds) {
  const requestId = (counters.get(send) ?? 0) + 1;
  counters.set(send, requestId);
  const reply = checked(await send({action: 'advance', requestId, seconds}));
  const receipt = reply.advanceAck ?? reply.advanceUnconfirmed;
  assert.equal(receipt?.requestId, requestId, 'Advance acknowledgement mismatch');
  assert(reply.elapsed > previous.elapsed, 'Advance did not progress');
  assert(!reply.result, 'Campaign ended before hiring');
  return reply;
}
function owners(reply) {
  assert(Array.isArray(reply.impactOwners?.rows), 'Impact owner metadata unavailable');
  return reply.impactOwners.rows;
}
async function finishNight(send, initial) {
  assert.equal(typeof send, 'function');
  let reply = checked(initial);
  for (let i = 0; i < 1800; ++i) {
    if (reply.hiring) {
      assert.equal(reply.day, 9, 'Hiring occurred on an unexpected day');
      assert(!reply.result, 'Campaign ended at hiring');
      return reply;
    }
    assert(!reply.result, 'Campaign ended before hiring');
    assert(Array.isArray(reply.pauses) && !reply.pauses.length, 'Unexpected pause before hiring');
    assert(reply.day <= 9, 'Passed day 9 without hiring');
    reply = await advance(send, reply, 1);
  }
  throw Error('Night did not reach day 9 hiring within 1800 advances');
}
async function nightRoute(send, start) {
  assert.equal(typeof send, 'function');
  assert(
      start?.action === 'start' && typeof start.snapshot === 'string' && start.nativeAnimals === 1 &&
          start.traceImpact === 1,
      'Expected native start with ownership trace');
  const first = checked(await send(start));
  assert.equal(first.day, 8, 'Expected day 8 raid snapshot');
  assert(first.defense?.enabled?.[3], 'Guardian attack unavailable');
  let current = first;
  const observed = new Set(), released = new Set(), targets = ['animal-2600', 'animal-2599'];
  const observe = r => {
    const active = owners(r);
    for (const id of targets) {
      if (active.some(row => row.id === id))
        observed.add(id);
      else if (observed.has(id))
        released.add(id);
      assert(!(released.has(id) && active.some(row => row.id === id)), 'Impact owner returned after release');
    }
  };
  async function attack(id) {
    assert(current.defense?.enabled?.[3], 'Guardian attack unavailable');
    assert(
        current.defense.beasts?.some(row => row[0] === id && row[3] > 0 && row[4]),
        'Expected target unavailable: ' + id);
    const result = checked(await send({action: 'attack', targetId: id}));
    assert.equal(result.note, '', 'Guardian attack rejected: ' + id);
    observe(result);
    current = result;
  }
  await attack(targets[0]);
  for (let i = 0; i < 20; ++i) {
    current = await advance(send, current, .1);
    observe(current);
  }
  await attack(targets[1]);
  for (let i = 0; i < 52; ++i) {
    current = await advance(send, current, .25);
    observe(current);
  }
  for (const id of targets) assert(observed.has(id) && released.has(id), 'Missing impact or release: ' + id);
  assert(!owners(current).length, 'Active impact remains before save');
  const saved = checked(await send({action: 'save'}));
  assert(saved.save && saved.note !== 'save-unavailable', 'Native checkpoint unavailable');
  assert.equal(saved.elapsed, current.elapsed, 'Save changed simulation time');
  const last = await finishNight(send, saved);
  return {saved, first, last};
}
module.exports = {
  nightRoute,
  finishNight
};
