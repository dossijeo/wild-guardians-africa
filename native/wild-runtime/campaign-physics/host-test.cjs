// End-to-end authority exercise. The input snapshot is never written back.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const [dir, build, packs, file, reference] = process.argv.slice(2);
const host = path.resolve(dir, 'campaign.cjs');
const env = {...process.env, WG_CAMPAIGN_PHYSICS:path.resolve(build), WG_MOTION_PACKS:path.resolve(packs)};
const start = snapshot => ({action:'start', snapshot, nativeAnimals:1, traceImpact:1, impactMetadataOnly:1});
const advance = (requestId, seconds = .05) => ({action:'advance', requestId, seconds});
function run(commands, engine=host) {
    const input = commands.map(c => JSON.stringify(c)+'\n').join('');
    const result = spawnSync(process.execPath, [engine], {input, env, encoding:'utf8', timeout:90000, maxBuffer:32<<20});
    if (result.error) throw result.error;
    if (result.stderr) process.stderr.write(result.stderr.slice(-1200));
    const replies = result.stdout.trim().split('\n').filter(Boolean).map(s => JSON.parse(s));
    if (result.status !== 0 || replies.length !== commands.length)
        throw Error('Host failed at reply '+replies.length+': '+ (replies.at(-1)?.error ?? result.status));
    for (const [i,r] of replies.entries()) {
        assert(!r.error && !r.localPhysics && !r.palettes.length);
        if (commands[i].action === 'advance') {
            assert.equal((r.advanceAck ?? r.advanceUnconfirmed).requestId, commands[i].requestId);
            assert(r.elapsed > replies[i-1].elapsed);
        }
        assert.equal(r.impactOwners.session, replies[0].impactOwners.session);
        assert.equal(r.impactOwners.seq, i+1);
    }
    return replies;
}

const snapshot = fs.readFileSync(file, 'utf8');
const initial = start(snapshot);
// A caller requiring visual palettes must never silently get metadata.
const incompatible = spawnSync(process.execPath, [host], {
    input:JSON.stringify({action:'start', snapshot})+'\n', encoding:'utf8', env, timeout:30000
});
assert.equal(incompatible.status, 1);
assert.match(JSON.parse(incompatible.stdout).error, /requires impact metadata only/);
const [view] = run([initial]);
const targetId = view.defense.beasts.find(row => row[3]>0 && row[4])?.[0];
assert(targetId && view.defense.enabled[3]);
const request = [initial, {action:'attack', targetId}];
for (let i=1; i<=12; ++i) request.push(advance(i));
request.push({action:'save'});
for (let i=1; i<=44; ++i) request.push(advance(12+i, .25));
request.push({action:'save'});
const replies = run(request);
const control = run(request, path.resolve(reference,'campaign.cjs'));
for (const [i,r] of replies.entries()) {
    for (const key of ['day','note','pauses','result','energy','advanceAck','advanceUnconfirmed','money','elapsed'])
        assert.deepEqual(r[key], control[i][key], 'Different '+key+' at '+i);
}
const denied = replies[14], saved = replies.at(-1);
assert.equal(replies[1].note, '');
assert.equal(denied.note, 'save-unavailable');
assert(!denied.save && denied.elapsed === replies[13].elapsed);
assert.equal(denied.impactOwners.rows[0].id, targetId);
const phases = new Set();
let first, last, released, moved = 0;
for (const r of replies) {
    const owners = r.impactOwners.rows;
    if (!owners.length) {
        if (first) released ??= r.elapsed;
        continue;
    }
    assert(!released && owners.length === 1 && owners[0].id === targetId);
    const owner = owners[0];
    assert.equal(owner.palette, false);
    assert(owner.impactAt <= owner.since && owner.since <= r.elapsed);
    phases.add(owner.phase);
    const row = r.actors.find(x => x[0] === targetId);
    assert(row && Number.isFinite(row[3]) && Number.isFinite(row[4]));
    first ??= r;
    if (last) moved += Math.hypot(row[3]-last[3], row[4]-last[4]);
    last = row;
}
assert(first && released && phases.has('falling') && phases.has('recovering'));
assert(moved > 0 && moved < 20, 'Expected a bounded displacement in this raid');
assert(control.some(r => r.impactOwners.rows.some(owner => owner.id === targetId && owner.palette)));
assert(!control.at(-1).impactOwners.rows.length && control.at(-1).save);
assert.equal(control[14].note,'save-unavailable');
assert.equal(saved.elapsed, replies.at(-2).elapsed);
assert(saved.save && JSON.parse(saved.save).workerNativeAuthorityCheckpoint);
const [reopened] = run([start(saved.save),advance(1)]);
assert.notEqual(reopened.impactOwners.session,saved.impactOwners.session);
for (const k of ['elapsed','money','day']) assert.equal(reopened[k], saved[k]);
assert.equal(reopened.impactOwners.rows.length,0);
console.log({targetId, phases:[...phases], start:first.elapsed, released, moved,
             responses:replies.length, acknowledged:replies.filter(r => r.advanceAck).length,
             unconfirmed:replies.filter(r => r.advanceUnconfirmed).length,
             saved:saved.elapsed, reopened:reopened.elapsed});
