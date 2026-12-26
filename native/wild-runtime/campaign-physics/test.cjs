// Run after exporting an accepted pre-contact row with wild-live-guardian-test.
// This host supplies no Three, Rapier, SDL, graphics, post-impact pose or clock.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

async function run(build, packs, file) {
    const {row, tiles, at, since, nativeEnd, seconds} = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert(['warthog', 'lion', 'rhino', 'hyena', 'buffalo'].includes(row.species));
    const {pathToFileURL} = require('node:url');
    const {default: createPhysics} = await import(pathToFileURL(path.resolve(build, 'wild-campaign-physics.mjs')));
    const m = await createPhysics();
    m.FS.mkdir('/motion');
    for (const name of ['recovery.json', 'recovery.bin',
        ...['wgm2', 'wgs1', 'wgc1', 'recovery.wgs1'].map(ext => row.species + '.' + ext)])
        m.FS.writeFile('/motion/' + name, fs.readFileSync(path.join(packs, name)));
    const handle = m._wg_create();
    assert(handle);
    try {
        assert.equal(m._wg_input(handle, 8193), 0);
        assert.equal(m._wg_box(handle, 1, 0, 0, 0, 1, 1), 0);
        assert.equal(m._wg_box(handle, -1, 0, 0, 1, 1, 1), 1);
        m._wg_clear_boxes(handle);
        for (const [x, z, samples] of tiles) {
            assert.equal(samples.length, 2401);
            const ptr = m._wg_tile(handle, x, z);
            assert(ptr);
            new Float32Array(m.HEAPU8.buffer, ptr, 2401).set(samples);
        }
        const data = Buffer.from(JSON.stringify(row));
        const start = () => {
            const ptr = m._wg_input(handle, data.length);
            assert(ptr);
            m.HEAPU8.set(data, ptr);
            return m._wg_start(handle, data.length, at, since);
        };
        assert(!m._wg_origin(handle) && !m._wg_palette(handle));
        const phases = new Set();
        for (const sampleSkin of [false, true]) {
            assert.equal(start(), 1);
            assert.equal(start(), 0, 'duplicate owner');
            let phase = 0, n = 0, reads = 0;
            const bytes = m.HEAPU8.buffer.byteLength;
            while (phase !== 5 && n < 400) {
                const time = since + (++n) * .05;
                const retained = m._wg_retains(handle, .05);
                phase = m._wg_step(handle, time, sampleSkin ? 1 : 6);
                if (phase === 0) {
                    assert.equal(m._wg_origin(handle), 0);
                    assert.equal(m._wg_palette(handle), 0);
                    phase = m._wg_step(handle, time, 6);
                }
                assert(phase > 0 && phase <= 5, 'rejected step ' + n);
                if (n === 1) {
                    assert.equal(m._wg_strike(handle, data.length, row.heading, time), 0, 'old hit replayed');
                    assert.equal(m._wg_step(handle, time, 6), phase, 'paused state');
                }
                if (n > 1) assert.equal(retained, Number(phase !== 5));
                assert.equal(m._wg_retains(handle, -1), -1);
                phases.add(phase);
                const ptr = m._wg_origin(handle);
                assert(ptr);
                const position = new Float64Array(m.HEAPU8.buffer, ptr, 3);
                assert(position.every(Number.isFinite));
                if (phase === 5) {
                    assert(Math.abs(seconds - n * .05) < .25, 'recovery time diverged');
                    assert(Math.hypot(...position.map((v, i) => v - nativeEnd[i])) < .25,
                           'landing diverged from native');
                }
                if (sampleSkin && n % 5 === 0) {
                    const matrices = m._wg_palette(handle), joints = m._wg_joints(handle);
                    assert(matrices && joints > 0);
                    assert(new Float32Array(m.HEAPU8.buffer, matrices, joints * 16).every(Number.isFinite));
                    ++reads;
                }
            }
            assert.equal(phase, 5);
            assert(phases.has(1) && (phases.has(3) || phases.has(4)));
            console.log({actor: row.id, seconds: n * .05, reads, phases: [...phases],
                         heapGrowth: m.HEAPU8.buffer.byteLength - bytes});
            assert.equal(m._wg_step(handle, since - 1, 6), -1);
            assert.equal(m._wg_origin(handle), 0);
            m._wg_reset(handle);
            assert(!m._wg_origin(handle) && !m._wg_palette(handle));
            phases.clear();
        }
    } finally { m._wg_destroy(handle); }
}
run(...process.argv.slice(2)).catch(error => { console.error(error); process.exitCode = 1; });
