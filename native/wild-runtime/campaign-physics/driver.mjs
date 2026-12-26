// Campaign authority with optional read-only palette export.
// The authority retains spell validation, the clock and logical footprints.
// Only C++ advances the physical state. No model or rig is built in JS.
import {platform} from './platform-node.mjs';
import {createWasmSolver} from './wasm-solver.mjs';
import {guardianImpactTime} from 'game/src/simulation/guardian-timing.js';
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
    const env = await platform();
    const solver = env.solver ?? createWasmSolver(env.module, env.read);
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
        const handle = solver.create(animal.species);
        if (!handle) throw Error('Cannot create campaign solver');
        registry.set(id, {animal, handle, last: null});
        return true;
    }
    function retireDeparted(state) {
        for (const [id, record] of registry) {
            if (record.animal.status !== 'gone' && state.raid?.animals.includes(record.animal)) continue;
            entries.delete(id);
            registry.delete(id);
            solver.release(record.handle);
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
    const active = new Array(128), restrike = new Uint8Array(128);
    let groupResults;
    const advanceGroup = (count, now) => { groupResults = solver.group(active, count, now); };
    const manager = {
        entries, baked: {entries:new Map()}, retireDeparted,
        retainsFallThrough(id, dt) {
            const e = entries.get(id);
            const result = e ? solver.retains(e.handle, dt) : -1;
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
                    record.prune = prepareTerrain(solver, handle, nav, animal, state, structureTemplates);
                    if (record.contact?.magicImpact.at !== hit.at ||
                        !solver.start(handle, record.contact, record.sampleTime, now))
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
                if (!solver.strike(record.handle, record.contact, animal.heading ?? 0, now))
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
                    if (releasePoses) solver.captureExit(record, now);
                    if (env.trace) {
                        console.error("PAIR_STATS", JSON.stringify(solver.pairStats()));
                    }
                    endFall(animal);
                    entries.delete(animal.id);
                    solver.reset(record.handle);
                }
                active[i] = null;
            }
        }
    };
    const releaseCamera = solver.bindCamera();
    let releasePoses;
    function dispose() {
        if (closed) return;
        closed = true;
        releasePoses?.();
        releaseCamera();
        if (nav.beastPhysics === manager) delete nav.beastPhysics;
        for (const r of registry.values()) solver.release(r.handle);
        entries.clear();
        registry.clear();
    }
    try {
        if (env.frames) releasePoses = solver.bindPoses(entries);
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
