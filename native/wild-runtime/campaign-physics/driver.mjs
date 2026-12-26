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
            for (const [id, record] of registry) {
                const {animal, handle} = record;
                const hit = animal.magicImpact;
                // Cache the last *actual* sample before the contact marker.
                // The authority may take several substeps per command.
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
                record.prune();
                let phase = m._wg_step(handle, now, 32);
                if (phase <= 0) throw Error('Campaign impact advance failed for ' + id);
                if (fresh && record.last !== hit.at) {
                    remember(record, animal, now);
                    if (!m._wg_strike(handle, input(m, handle, record.contact), animal.heading ?? 0, now))
                        throw Error('Campaign restrike rejected');
                    record.last = hit.at;
                    phase = m._wg_step(handle, now, 32);
                    if (phase <= 0) throw Error('Campaign restrike advance failed');
                }
                const origin = m._wg_origin(handle);
                if (!origin) throw Error('Campaign impact missing position');
                if (record.heap !== m.HEAPU8.buffer || record.position?.byteOffset !== origin) {
                    record.heap = m.HEAPU8.buffer;
                    record.position = new Float64Array(record.heap, origin, 3);
                }
                updateFall(animal, nav, phase, now, record.position[0], record.position[2], state);
                record.poseTime = now;
                if (phase === 5) {
                    if (releasePoses) captureExit(m, record, now);
                    endFall(animal);
                    entries.delete(id);
                    m._wg_reset(handle);
                }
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
