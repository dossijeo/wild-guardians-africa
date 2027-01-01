import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { prepareWorkerCheckpoint } from "../../src/persistence/prepare-worker-checkpoint.js";
import { prepareFreshWorkerBootstrapFromOptions } from "../../src/simulation/fresh-worker-bootstrap.js";
import { openCampaignWorker } from "./campaign-worker.mjs";
import { hiringCost } from "../../src/simulation/workforce.js";
import { permission, wallSpec, cropSpec } from "../../src/simulation/rules.js";
import { previewSpell } from "../../src/simulation/game.js";
import { centerFootprint } from "../../src/world/centers.js";
import { wallStroke } from "../../src/world/wall-layout.js";
import { affordableOpening } from "../native-campaign-protocol.mjs";
import { savedNativeAuthorityOptions } from "../../src/simulation/native-authority-checkpoint.js";
import { campaignReserve, dawnCrew, desiredCrew, chooseGuardianAttack, chooseAwakening, createMechanicsTracker, campaignResultKind } from "./campaign-mechanics.mjs";
// The same production Worker drives fresh play and resume. No Game.tick, visual
// acknowledgements, seeded charges or direct mutation of a live world.
const output = resolve(process.env.WG_CAMPAIGN_OUTPUT ?? `.cache/astra-campaign/${Date.now()}`);
mkdirSync(output, { recursive: true });
const wasmPath = "src/world/wild-engine/spatial-savanna.wasm";
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const binary = readFileSync(wasmPath);
const wasm = new WebAssembly.Module(binary);
const payload = JSON.parse(readFileSync("public/content/villages.json", "utf8")).find((x) => x.id === "mapungubwe");
const resumePath = process.env.WG_CAMPAIGN_RESUME;
const checkpoint = resumePath ? readFileSync(resumePath) : null;
const resume = checkpoint ? JSON.parse(checkpoint.toString("utf8")) : null;
if (checkpoint && (resume?.version !== 1 || resume.state?.seed !== "712" || resume.state.biome !== "sabana" || resume.state.culture !== "mapungubwe" || !resume.policy || !resume.metrics)) {
  throw new Error("Invalid campaign checkpoint: state, policy and metrics are required");
}
const initial = resume
  ? { ...savedNativeAuthorityOptions(JSON.stringify(resume.state)), snapshot: JSON.stringify(resume.state) }
  : (await prepareFreshWorkerBootstrapFromOptions(wasm, { seed: 712, biome: "sabana", culture: "mapungubwe", slotId: "terra-campaign" }, payload)).initial;
const worker = await openCampaignWorker({...initial, nativeWorkerLifecycle:true, authoredCenterTemplates:true}, "campaign", binary);
let seq = resume?.policy.seq ?? 0, state = JSON.parse(initial.snapshot);
console.log("PROVENANCE", JSON.stringify({
  output, seed: 712, biome: "sabana", culture: "mapungubwe", node: process.version,
  wasm: wasmPath, sha256: sha256(binary), authorityBundleSha256: worker.authorityBundleSha256,
  start: resume ? "resume" : "fresh", initialSnapshotSha256: sha256(initial.snapshot),
  resumePath: resumePath || null, checkpointSha256: checkpoint ? sha256(checkpoint) : null,
  day: state.day, completed: state.completedNights, elapsed: state.elapsed, previousCommands: seq
}));
const tracker = createMechanicsTracker(resume?.metrics);
const run = async (c) => {
  seq++;
  tracker.begin(c);
  let r;
  try { r = await worker.submit(c); }
  catch (error) {
    tracker.error(c);
    throw error;
  }
  const before = state;
  if (r.snapshot) state = JSON.parse(r.snapshot);
  tracker.result(c, r, before, state);
  console.log(JSON.stringify({ seq, command: c, value: r.value, rejection: r.rejection, time: state.time, elapsed: state.elapsed, pauses: state.pauses, events: r.events }));
  return r;
};
try {
  await run({ kind: "snapshot" });
  if (!resume) {
    const start = await run({ kind: "tutorialStart", seen: [] });
    console.log("INTRO", JSON.stringify(start.value));
    if (start.value?.presentation) await run({ kind: "tutorialCommand", action: "dismiss", automatic: false, messageId: start.value.presentation.id, variant: start.value.presentation.variant ?? null });
    const p = state.villages[0].center;
    console.log("CENTER", JSON.stringify(p));
    let r = await run({ kind: "placeStructure", id: "campaign-center", structure: { kind: "center", x: p.x, z: p.z, yaw: 0 } });
    if (!r.value) throw Error("First center rejected: " + r.rejection);
    for (let z = -12; z <= 12; z += 1.5) {
      let done = false;
      for (let x = -12; x <= 12; x += 1.5) {
        r = await run({ kind: "plant", id: "campaign-plant-" + seq, species: "mijo", x: p.x + x, z: p.z + z });
        if (r.value) {
          done = true;
          break;
        }
      }
      if (done) break;
    }
    if (!state.plants.length) throw Error("First seed not placed");
    await run({ kind: "openInitialHiring" });
    const cash = Number(state.ledger.balance.n) / Number(state.ledger.balance.d);
    const initialStaff = affordableOpening({ cash, living: 1, wage: 30, seedCost: 5, plantsPerWorker: 6 }).staff;
    const hired = await run({ kind: "hire", id: "campaign-hire-1", selection: { olderFemale: initialStaff } });
    if (!hired.events.some(e => e.type === "HiringConfirmed")) throw new Error("Initial hiring did not settle");
  }
  const p = state.villages[0].center;
  const money = () => Number(state.ledger.balance.n) / Number(state.ledger.balance.d);
  let staff = resume?.policy.staff ?? state.workers.filter(w => w.status !== "gone").length;
  const coords = [];
  for (let dz = -30; dz <= 30; dz += 1.5) for (let dx = -30; dx <= 30; dx += 1.5) coords.push({ x: p.x + dx, z: p.z + dz });
  coords.sort((a2, b) => Math.hypot(a2.x - p.x, a2.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z) || a2.z - b.z || a2.x - b.x);
  let cursor = resume?.policy.cursor ?? 0, lastDay = state.day;
  let lastDefense = resume?.policy.lastDefense ?? -Infinity;
  let previousBounds = resume?.policy.previousBounds ?? null;
  let plantedSequence = resume?.policy.plantedSequence ?? 1, lastCut = -Infinity;
  const maxAdvances = Number(process.env.WG_CAMPAIGN_MAX_ADVANCES ?? 100000);
  if (!Number.isSafeInteger(maxAdvances) || maxAdvances < 1) throw new Error("Invalid advance limit");
  for (let i = 0; i < maxAdvances && !state.result; i++) {
    if (state.pauses.includes("hiring")) {
      staff = dawnCrew(state, money());
      if (!staff) throw Error('Unaffordable hiring pause at dawn');
      const hired = await run({ kind: "hire", id: "campaign-hire-" + seq, selection: { olderFemale: staff } });
      if (!hired.events.some(e => e.type === "HiringConfirmed")) throw Error("Dawn hiring failed: " + hired.rejection);
      continue;
    }
    if (state.pauses.length) {
      console.log("PAUSED", JSON.stringify({ time: state.time, day: state.day, pauses: state.pauses }));
      break;
    }
    if (state.elapsed - lastCut >= 30) {
      lastCut = state.elapsed;
      const cut = await run({ kind: "snapshot", visualTerrain: true, nativeAuthorityCheckpoint: true, physicsCheckpoint: "encoded" });
      const saved = prepareWorkerCheckpoint(cut, { slotId: state.slotId, policy: { nativeAuthority: true, physics: true }, savedAt: 1 });
      if (saved.saved) {
        writeFileSync(resolve(output, "checkpoint.json"), JSON.stringify({
          version: 1, state: saved.state, metrics: tracker.snapshot(),
          policy: { seq, staff, cursor, lastDefense, previousBounds, plantedSequence }
        }));
        console.log("CHECKPOINT", JSON.stringify({ elapsed: state.elapsed, saved: true, physics: !!saved.state.workerPhysicsCheckpoint }));
      } else console.log("CHECKPOINT", JSON.stringify({ elapsed: state.elapsed, saved: false, reason: saved.reason }));
    }
    if (!state.raid && state.time < 280 && permission(state, "plant")) {
      const desired = desiredCrew(state), extra = desired - staff, center = state.structures.find((c) => c.kind === "center" && c.status === "intact");
      if (extra > 0 && center) {
        const selection = { olderFemale: extra }, cost = Number(hiringCost(selection, { time: state.time }));
        if (money() >= cost + campaignReserve(state, desired)) {
          const hire = await run({ kind: "hireAdditional", id: "campaign-extra-" + seq, selection, centerId: center.id });
          if (hire.events.some((e) => e.type === "HiringConfirmed")) staff += extra;
        }
      }
    }
    if (!state.raid && state.time < 280 && permission(state, "plant")) {
      const species = state.day >= 10 && money() > 1e3 ? ["mijo", "girasol", "sorgo", "maiz", "batata", "algodon", "yuca", "platano"][plantedSequence % 8] : "mijo";
      const price = Number(cropSpec(species).plant_cost);
      if (money() >= campaignReserve(state, staff, 1) + price) {
        let bought = false;
        for (const source of state.plants.filter((p2) => p2.alive && p2.blessing)) {
          for (const [dx, dz] of [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5], [1.4, 1.4], [-1.4, 1.4], [1.4, -1.4], [-1.4, -1.4]]) {
            const q = { x: source.x + dx, z: source.z + dz };
            if (state.plants.some((p2) => p2.alive && Math.hypot(p2.x - q.x, p2.z - q.z) < 1.2)) continue;
            const r3 = await run({ kind: "plant", id: "campaign-plant-" + seq, species, ...q });
            if (r3.value) {
              bought = true;
              break;
            }
          }
          if (bought) break;
        }
        for (let j = 0; !bought && j < 8 && cursor < coords.length; j++) {
          const q = coords[cursor++], r3 = await run({ kind: "plant", id: "campaign-plant-" + seq, species, ...q });
          bought = !!r3.value;
        }
        if (bought) plantedSequence++;
      }
    }
    if (!state.raid && state.day >= 2 && permission(state, "wall") && state.elapsed - lastDefense >= 30) {
      lastDefense = state.elapsed;
      const land = [...state.plants.filter((p2) => p2.alive), ...state.structures.filter((c) => c.kind === "center" && c.status === "intact").flatMap((c) => centerFootprint(c, state).footprint)];
      if (land.length) {
        const raw = land.reduce((b, p2) => [Math.min(b[0], p2.x), Math.min(b[1], p2.z), Math.max(b[2], p2.x), Math.max(b[3], p2.z)], [Infinity, Infinity, -Infinity, -Infinity]);
        let bounds = [Math.floor((raw[0] - 3) / 6) * 6, Math.floor((raw[1] - 3) / 6) * 6, Math.ceil((raw[2] + 3) / 6) * 6, Math.ceil((raw[3] + 3) / 6) * 6];
        if (previousBounds) bounds = [Math.min(bounds[0], previousBounds[0]), Math.min(bounds[1], previousBounds[1]), Math.max(bounds[2], previousBounds[2]), Math.max(bounds[3], previousBounds[3])];
        let [x0, z0, x1, z1] = bounds, points = [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], options = { smooth: false, snap: false };
        let slots = wallStroke(points, state.structures, options);
        if (slots.length && money() >= campaignReserve(state, staff) + slots.length * Number(wallSpec("zarzas").cost)) {
          let order = await run({ kind: "buildWallChain", id: "campaign-wall-" + seq, material: "zarzas", points, options });
          if (order.value) previousBounds = bounds;
        }
      }
    }
    if (!state.raid && permission(state, "plant")) {
      for (const c of state.structures.filter((x) => x.kind === "center" && x.status === "intact" && x.hp < 600)) if (!state.tasks.some((t) => t.kind === "repair" && t.targetId === c.id)) await run({ kind: "requestRepair", id: "campaign-repair-" + seq, targetId: c.id });
      for (const kind of ["multiply", "growth"]) if (state.day >= (kind === "multiply" ? 5 : 3) && state.cooldowns[kind] === 0) {
        const target = state.plants.find(plant => plant.alive && !plant.blessing &&
          (kind === "multiply" ? !plant.multiplyHarvest : plant.water.every(w => w.status !== "due")) &&
          previewSpell(state,kind,plant.x,plant.z,null,plant.id).valid);
        if (target) await run({kind:"castAgricultural", id:"campaign-" + kind + "-" + seq,
          spell:kind, selection:{targetId:target.id}, x:target.x, z:target.z});
      }
    }
    const blessing = chooseAwakening(state, "campaign-bless-" + seq);
    if (blessing) await run(blessing);
    const attack = chooseGuardianAttack(state, "campaign-attack-" + seq);
    if (attack) await run(attack);
    if (state.raid && state.cooldowns.shield === 0 && permission(state, "shield")) {
      const threats = state.raid.animals.filter((a2) => a2.hitsRemaining > 0).map((a2) => ({ a: a2, target: [...state.plants, ...state.structures].find((t) => t.id === a2.targetId) })).sort((a2, b) => Number(b.target?.kind === "center") - Number(a2.target?.kind === "center"));
      for (const { a: a2, target } of threats) if (target && Math.hypot(a2.x - target.x, a2.z - target.z) < 8 && !state.spells.some((x) => x.kind === "shield" && Math.hypot(x.x - target.x, x.z - target.z) < x.radius)) {
        let cast = await run({ kind: "castShield", id: "campaign-shield-" + seq, x: target.x, z: target.z });
        if (cast.value) break;
      }
    }
    const r2 = await run({ kind: "advance", seconds: 0.1, steps: 10, nightFastForward: true });
    if (r2.residency.missing.length) {
      // Navigation data is demanded by the authority even without a viewer.
      // Resume decisions at the current cut, never repeat the executed steps.
      for (const key of r2.residency.missing) await run({kind:"addChunk",key});
    } else if (r2.stepsExecuted !== 10 && !state.pauses.length && !state.result) {
      throw Error("Unexpected partial advance: "+r2.stepsExecuted);
    }
    if (state.day !== lastDay) {
      lastDay = state.day;
      console.log("DAY", JSON.stringify({ day: state.day, time: state.time, money: state.ledger.balance, plants: state.plants.filter((p2) => p2.alive).length, completed: state.completedNights }));
    }
    if (state.completedNights >= 100) break;
  }
  const metrics = tracker.snapshot();
  const resultKind = campaignResultKind(tracker, state, !!resume);
  if (resultKind === "incomplete") {
    throw new Error("Campaign incomplete: requires 100 nights and verified guardian attack and awakening");
  }
  console.log(resultKind === "certified" ? "CAMPAIGN_SUCCESS" : "CAMPAIGN_DIAGNOSTIC_RESUME", JSON.stringify({ nights: state.completedNights, metrics, resumePath: resumePath ?? null }));
} catch (e) {
  console.error("BLOCK", e.stack);
  writeFileSync(resolve(output, "failure.json"), JSON.stringify({ error: e.stack, sequence: seq, day: state.day, time: state.time, elapsed: state.elapsed, pauses: state.pauses }, null, 2));
  process.exitCode = 1;
} finally {
  worker.dispose();
  writeFileSync(resolve(output, "metrics.json"), JSON.stringify(tracker.snapshot(), null, 2));
  writeFileSync(resolve(output, "last-observation.json"), JSON.stringify(state));
}
