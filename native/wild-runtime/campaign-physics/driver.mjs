// Campaign authority with optional read-only palette export.
import {bindPoses, captureExit} from './frames.mjs';
// The authority retains spell validation, the clock and logical footprints.
// Only C++ advances the physical state. No model or rig is built in JS.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {guardianImpactTime} from 'game/src/simulation/guardian-timing.js';
import {bindCamera} from './camera.mjs';
import {prepareTerrain} from './terrain.mjs';
import {beginFall, updateFall, endFall} from './rules.mjs';

const supported = new Set(['warthog','hyena','lion','rhino','buffalo']);
function recent(animal, time) {
    return animal.magicImpact && time - guardianImpactTime(animal.magicImpact) < .5;
}

// One compact admission record per hit. Do not copy route history or the state.
function remember(record, a, time) {
    const row = record.contact ??= {};
    record.sampleTime = time;
    row.id = a.id;
    row.species = a.species;
    row.radius = a.radius;
    row.status = a.status;
    row.x = a.x;
    row.z = a.z;
    row.heading = a.heading;
    row.motionPhase = a.motionPhase;
    row.magicImpact = a.magicImpact;
    row.animation = row.status === 'attacking' ? a.animation : undefined;
    row.attackId = row.status === 'attacking' ? a.attackId : undefined;
    row.attackDuration = row.status === 'attacking' ? a.attackDuration : undefined;
    row.attackRemaining = row.status === 'attacking' ? a.attackRemaining : undefined;
    if (a.path?.length) {
        const path = record.path ??= [{}];
        path[0].x = a.path[0].x;
        path[0].z = a.path[0].z;
        row.path = path;
    } else row.path = a.path == null ? null : (record.empty ??= []);
}

function input(m, handle, row) {
    const bytes = Buffer.from(JSON.stringify(row));
    const ptr = m._wg_input(handle, bytes.length);
    if (!ptr) throw Error('Unsupported impact record');
    m.HEAPU8.set(bytes, ptr);
    return bytes.length;
}

export async function createWorkerBeastPhysics(game, nav, {
    actorId, actorIds = actorId === undefined ? [] : [actorId], allowEmpty, checkpoint = null,
    structureTemplates
}) {
    if (checkpoint !== null || !Array.isArray(actorIds) || (!allowEmpty && !actorIds.length) ||
        new Set(actorIds).size !== actorIds.length || nav.beastPhysics)
        throw Error('Unsupported campaign physics session');
    const pending = new Set(actorIds);
    for (const a of game.raid?.animals ?? []) {
        if (a.magicDown) throw Error('Cannot restore an active fall');
        if (recent(a, game.elapsed)) {
            if (game.elapsed >= guardianImpactTime(a.magicImpact)) throw Error('Already impacted');
            pending.add(a.id);
        }
    }
    const {WG_CAMPAIGN_PHYSICS, WG_MOTION_PACKS} = process.env;
    if (!WG_CAMPAIGN_PHYSICS || !WG_MOTION_PACKS) throw Error('Missing campaign physics paths');
    const url = pathToFileURL(resolve(WG_CAMPAIGN_PHYSICS, 'wild-campaign-physics.mjs'));
    const {default: createModule} = await import(url.href);
    const m = await createModule();
    m.FS.mkdir('/motion');
    const installed = new Set();
    function install(name) {
        if (installed.has(name)) return;
        m.FS.writeFile('/motion/' + name, readFileSync(resolve(WG_MOTION_PACKS, name)));
        installed.add(name);
    }
    const entries = new Map(), registry = new Map();
    let closed = false, steps = 0;
    function open() {
        if (closed) throw Error('Campaign physics disposed');
    }
    function register(id, restoring) {
        open();
        if (registry.has(id)) return false;
        const animal = game.raid?.animals.find(a => a.id === id);
        if (!animal || animal.status === 'gone' || !supported.has(animal.species) ||
            animal.magicDown || (!restoring && recent(animal, game.elapsed)))
            throw Error('Cannot admit animal into campaign physics');
        install('recovery.bin');
        install('recovery.json');
        for (const suffix of ['wgm2','wgs1','wgc1','recovery.wgs1'])
            install(animal.species + '.' + suffix);
        const handle = m._wg_create();
        if (!handle) throw Error('Cannot create campaign solver');
        registry.set(id, {animal, handle, last: null});
        return true;
    }
    function retireDeparted(state) {
        for (const [id, record] of registry) {
            if (record.animal.status !== 'gone' && state.raid?.animals.includes(record.animal)) continue;
            entries.delete(id);
            registry.delete(id);
            m._wg_destroy(record.handle);
        }
    }
    function assertEnvironment(targetId) {
        open();
        if (targetId != null && !registry.has(targetId)) throw Error('Missing solver');
        for (const a of game.raid?.animals ?? []) {
            if (a.status !== 'gone' && (a.magicDown || recent(a, game.elapsed)) &&
                registry.get(a.id)?.animal !== a) throw Error('Unregistered physical actor');
        }
    }
    // Reused for all steps; WASM views must be rebound after heap growth.
    const active = new Array(128), restrike = new Uint8Array(128), groupResults = new Float64Array(128 * 4);
    let cachedBuffer = null, cachedBytes = 0, cachedOffset = 0, heapView = null;
    function memoryView() {
        const bytes = m.HEAPU8;
        if (cachedBuffer !== bytes.buffer || cachedOffset !== bytes.byteOffset || cachedBytes !== bytes.byteLength) {
            cachedBuffer = bytes.buffer; cachedOffset = bytes.byteOffset; cachedBytes = bytes.byteLength;
            heapView = new DataView(cachedBuffer, cachedOffset, cachedBytes);
        }
        return heapView;
    }
    function advanceGroup(count, now) {
        const ptr = m._wg_group_input(count);
        if (!ptr || ptr % 4 || ptr + count * 4 > m.HEAPU8.byteLength)
            throw Error('Campaign group input unavailable');
        let view = memoryView();
        for (let i = 0; i < count; ++i) {
            const handle = active[i].handle;
            if (!Number.isInteger(handle) || handle <= 0 || handle > 0xffffffff)
                throw Error('Invalid campaign group handle');
            view.setUint32(ptr + i * 4, handle, true);
        }
        const output = m._wg_step_group(count, now, 32);
        if (!output || output % 8 || output + count * 32 > m.HEAPU8.byteLength)
            throw Error('Campaign group advance failed');
        view = memoryView();
        // Navigation and captureExit can mutate/grow WASM; keep a stable copy.
        for (let i = 0; i < count * 4; ++i)
            groupResults[i] = view.getFloat64(output + i * 8, true);
        for (let i = 0; i < count; ++i) {
            const k = i * 4, phase = groupResults[k];
            if (!Number.isInteger(phase) || phase < 1 || phase > 5 ||
                !Number.isFinite(groupResults[k+1]) || !Number.isFinite(groupResults[k+2]) ||
                !Number.isFinite(groupResults[k+3])) throw Error('Invalid campaign group result');
        }
    }
    const manager = {
        entries, baked: {entries:new Map()}, retireDeparted,
        retainsFallThrough(id, dt) {
            const e = entries.get(id);
            const result = e ? m._wg_retains(e.handle, dt) : -1;
            return result === -1 ? null : result === 1;
        },
        step(state, dt) {
            open();
            if (state !== game || !(dt >= 0)) throw Error('Invalid simulation step');
            retireDeparted(state);
            if (!registry.size) return;
            assertEnvironment();
            ++steps;
            const now = state.elapsed;
            let count = 0;
            // Admit all newly confirmed falls and refresh terrain before solving.
            for (const [id, record] of registry) {
                const {animal, handle} = record;
                const hit = animal.magicImpact;
                if (hit && now < guardianImpactTime(hit) && !entries.has(id)) {
                    remember(record, animal, now);
                    continue;
                }
                const fresh = hit && now >= guardianImpactTime(hit) &&
                              recent(animal, now) && record.last !== hit.at;
                if (fresh && !entries.has(id)) {
                    record.prune = prepareTerrain(m, handle, nav, animal, state, structureTemplates);
                    if (record.contact?.magicImpact.at !== hit.at ||
                        !m._wg_start(handle, input(m, handle, record.contact), record.sampleTime, now))
                        throw Error('Campaign impact launch rejected for ' + id);
                    record.last = hit.at;
                    entries.set(id, record);
                    beginFall(animal, now);
                }
                if (!entries.has(id)) continue;
                if (count >= active.length) throw Error('Too many active campaign impacts');
                record.prune();
                active[count] = record;
                restrike[count] = fresh && record.last !== hit.at ? 1 : 0;
                ++count;
            }
            if (!count) return;
            advanceGroup(count, now);
            let struck = false;
            for (let i = 0; i < count; ++i) {
                if (!restrike[i]) continue;
                const record = active[i], animal = record.animal, hit = animal.magicImpact;
                remember(record, animal, now);
                if (!m._wg_strike(record.handle, input(m, record.handle, record.contact), animal.heading ?? 0, now))
                    throw Error('Campaign restrike rejected for ' + animal.id);
                record.last = hit.at;
                struck = true;
            }
            if (struck) advanceGroup(count, now);
            for (let i = 0; i < count; ++i) {
                const record = active[i], animal = record.animal, k = i * 4;
                const phase = groupResults[k];
                updateFall(animal, nav, phase, now, groupResults[k+1], groupResults[k+3], state);
                record.poseTime = now;
                if (phase === 5) {
                    if (releasePoses) captureExit(m, record, now);
                    if (process.env.WG_CAMPAIGN_PAIR_TRACE === "1") {
                        const ptr = m._wg_pair_stats();
                        const totals = new Float64Array(m.HEAPU8.buffer, ptr, 5);
                        console.error("PAIR_STATS", JSON.stringify(Array.from(totals)));
                    }
                    endFall(animal);
                    entries.delete(animal.id);
                    m._wg_reset(record.handle);
                }
                active[i] = null;
            }
        }
    };
    const releaseCamera = bindCamera(m);
    const releasePoses = process.env.WG_CAMPAIGN_FRAMES === "1" ? bindPoses(m, entries) : null;
    function dispose() {
        if (closed) return;
        closed = true;
        releasePoses?.();
        releaseCamera();
        if (nav.beastPhysics === manager) delete nav.beastPhysics;
        for (const r of registry.values()) m._wg_destroy(r.handle);
        entries.clear();
        registry.clear();
    }
    try {
        for (const id of pending) register(id, true);
        nav.beastPhysics = manager;
    } catch (error) { dispose(); throw error; }
    return {
        manager, dispose, assertEnvironment,
        get actorId() { return registry.keys().next().value; },
        get actorIds() { return [...registry.keys()]; },
        supports: id => registry.has(id), admit: async id => register(id, false),
        hasActorActivity: a => registry.get(a.id)?.animal !== a || entries.has(a.id) ||
            !!a.magicDown || !!a.recovery || a.magicStunUntil > game.elapsed ||
            !!(a.magicImpact && game.elapsed < guardianImpactTime(a.magicImpact)),
        hasVisualTransition: () => false,
        // No pose or physics checkpoint is claimed by this headless host.
        checkpointFall: () => null, pendingImpactPose: () => null, poses: () => [],
        postStepPoses: () => ({version:1, at:game.elapsed, step:steps,
                              complete:false, reason:'headless-physics', poses:[]})
    };
}
