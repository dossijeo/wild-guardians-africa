import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {constants, setPriority} from 'node:os';
import {MessageChannel} from 'node:worker_threads';
import {deserialize} from '../../src/persistence/snapshots.js';
import {prepareFreshWorkerBootstrapFromOptions} from '../../src/simulation/fresh-worker-bootstrap.js';
import {createTerrainPublication} from '../../src/simulation/terrain-publication.js';
import {createConfirmedTerrainReceiver} from '../../src/rendering/confirmed-terrain-receiver.js';
import {reconcileNativeWorldResources} from '../../src/world/native-world-boundary.js';
import {nativeProductionAuthority} from '../../tests/helpers/native-production-authority.js';
import {preparedWorldDraw} from '../../tests/helpers/remote-webgpu-fixture.js';

setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
const desertGate = process.argv.includes('--desert-gate');
const desert = desertGate || process.argv.includes('--desert-ungated');
const scenario = desert ? {
  seed: 709, biome: 'desierto', slotId: 'desert-natural-long-flight',
  center: [95, 0], plant: [185, 4], transition: [314, 329], fastForwardAt: 320
} : {
  seed: 712, biome: 'gran-canon', slotId: 'canyon-selector-flight',
  center: [-31.136985778808594, 138.57230564951897],
  plant: [-35.136985778808594, 148.57230564951897], transition: [364, 372], fastForwardAt: 365
};
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const order = createHash('sha256');
const boundaries = [];
const wasm = new WebAssembly.Module(readFileSync(new URL('../../src/world/wild-engine/spatial-savanna.wasm', import.meta.url)));
const catalog = JSON.parse(readFileSync(new URL('../../public/content/villages.json', import.meta.url)));
const {initial} = await prepareFreshWorkerBootstrapFromOptions(
  wasm, {seed:scenario.seed, biome:scenario.biome, culture:'mapungubwe', slotId:scenario.slotId},
  catalog.find(row => row.id === 'mapungubwe')
);
const {port1, port2} = new MessageChannel();
const session = scenario.slotId, epoch = 'menu-cpu-terrain';
const producer = createTerrainPublication({port: port1, session, epoch, retainRevisions: true});
const errors = [], events = [], absences = [], centerReceipts = [];
const keep = new Set(['PlacementCommitted','CropPlaced','WallChainBuilt','HiringConfirmed','WaterSatisfied','CrateDelivered',
  'NightStarted','RaidSpawned','StructureHit','AnimalLogicalHit','CropDestroyed','StructureRuined','RaidEnded','Dawn','GameOver']);
let authority, state = deserialize(initial.snapshot), centerTicket;
const receiver = createConfirmedTerrainReceiver({
  port: port2, session, confirmedElapsed: state.elapsed, retainRevisions: true, autoBootstrap: true,
  residency: {replace(){}, remove(){}}, onError: error => errors.push(String(error)), validateRevision(){},
  prepareGraphicalBatch: async () => ({valid: () => true, commit: () => true, abort(){}}),
  async prepareGraphicalProposal(_messages, {signal, proposedWorldBoundary, nativeCenterPlacement}) {
    const time = proposedWorldBoundary.effectiveTime;
    const packet = await preparedWorldDraw({...authority,
      clock: {...authority.clock, elapsed: time, safeUntil: time, paused: true, segments: []}
    }, proposedWorldBoundary, 0, signal);
    if(nativeCenterPlacement)centerTicket=packet;
    packet.presented.catch(() => {});
    return {canonicalPropsUnmasked: true, preparedWorldBoundary: packet.preparedWorldBoundary,
      valid: packet.valid, abort: packet.abort,
      commit(proof) {
        if(nativeCenterPlacement){
          assert.equal(proof.nativeCenterPlacement.commandId, nativeCenterPlacement.commandId);
          centerReceipts.push(proof);
        }
        return packet.commit(proof?.worldBoundary??proposedWorldBoundary);
      }};
  }
});
const yieldTask = () => new Promise(resolve => setImmediate(resolve));
async function until(predicate) {
  for (let i = 0; i < 2000; i++) {
    if (predicate()) return;
    assert.deepEqual(errors, []);
    await yieldTask();
  }
  throw Error('Missing exact terrain boundary');
}
async function publish(sequence, elapsed) {
  producer.commit(sequence);
  await until(() => receiver.ready(sequence));
  receiver.confirm(sequence, elapsed);
}
async function settle(value) {
  if (typeof value?.then !== 'function') return value;
  let settled = false;
  const result = value.finally(() => { settled = true; });
  result.catch(() => {});
  for (let i = 0; i < 2000 && !settled; i++) {
    await authority.present();
    const fault = authority.errors[0]??authority.faults[0];
    if (fault) throw Error(`Draw at ${state.elapsed}: ${fault}`);
  }
  assert(settled, 'Native preparation must settle');
  return result;
}
async function apply(value) {
  const result = await settle(value);
  if (result.snapshot) state = JSON.parse(result.snapshot);
  events.push(...result.events.filter(event => keep.has(event.type)));
  await publish(result.sequence, result.elapsed);
  await authority.present();
  assert.deepEqual(authority.faults, []);
  return result;
}
const command = value => {
  order.update(JSON.stringify(value)+'\n');
  return apply(authority.command(value));
};
async function advanceTo(time) {
  while (state.elapsed + 1e-8 < time) {
    assert(!state.pauses.length, JSON.stringify(state.pauses));
    await command({kind:'advance', seconds:Math.min(.05,time-state.elapsed), steps:1, nightFastForward:false});
  }
}
async function structure(spec, commitAt) {
  order.update(JSON.stringify({kind:"structure",spec,commitAt})+"\n");
  await settle(authority.authority.prepareNativeStructureCommand(spec));
  if (commitAt !== undefined) await advanceTo(commitAt);
  const result = await settle(authority.structureCommand(spec));
  assert.equal(result.value, true, result.rejection);
  await settle(authority.authority.finishNativeStructureCommand(spec));
  return apply(result);
}
async function presentRetreatAbsence() {
  const {client, host, clock} = authority, previous = host.inspect().nativeRouteFrame;
  assert(previous?.bindings.some(row => row.nativeAnimalCrop?.purpose === 'retreat'));
  const nativeWorldBoundary = client.requiredNativeWorldBoundary();
  client.beginFrame({nativeWorldBoundary});
  const encoder = client.device.createCommandEncoder();
  encoder.beginRenderPass({colorAttachments:[{view:client.context.getCurrentTexture().createView(), loadOp:'clear', storeOp:'store'}]}).end();
  client.device.queue.submit([encoder.finish()]);
  await settle(client.endFrame({nativeWorldBoundary, clock:{...clock, elapsed:state.elapsed, safeUntil:state.elapsed, segments:[], paused:true}}));
  const frame = host.inspect().nativeRouteFrame;
  assert(frame.sequence > previous.sequence && frame.clockElapsed === state.elapsed);
  assert(frame.bindings.every(row => !row.nativeAnimalCrop));
  absences.push({day:state.day, elapsed:state.elapsed, frame:frame.sequence});
  const openings = state.structures.filter(row=>row.gate).map(({id,gateOpen})=>({id,gateOpen}));
  boundaries.push({day:state.day,elapsed:state.elapsed,openings,state:digest(state),events:digest(events),
    frame:{sequence:frame.sequence,time:frame.clockElapsed,world:frame.worldBoundary}});
}
function report(error) {
  console.log(JSON.stringify({ok:!error, error:error?.stack, initialView:initial.navigationView, chunkKeys:initial.chunkKeys,
    events, absences, centerReceipts, boundaries, commandSha256:order.copy().digest("hex"), finalStateSha256:digest(state), last:{day:state.day, elapsed:state.elapsed, time:state.time, result:state.result, pauses:state.pauses,
      nightPlan:state.nightPlan, raid:state.raid, centers:state.structures.filter(row=>row.kind==='center').map(({id,hp,status})=>({id,hp,status}))},
    ...(desert&&{preparations:authority?.records.map(({kind,resources,committed})=>({
      kind, ticket:resources.worldBoundary.ticket, at:resources.worldBoundary.effectiveTime, committed,
      gates:resources.gates?.map(gate=>({id:gate.gateId,start:gate.startTime,end:gate.endTime}))
    }))}),
    faults:authority?.faults, drawErrors:authority?.errors.map(String), errors}));
}

try {
  authority = await nativeProductionAuthority(state, {attach:false, chunkKeys:initial.chunkKeys, nativeWorkerLifecycle:true, drawFarmGate:true,
    emptyBeastPhysics:true, onTerrainChunk:(chunk,time)=>producer.stage(chunk,time),
    getTerrainManifest:producer.manifest, prepareNativeTerrainResources:producer.prepareNativeWorldResources});
  producer.commit(0);
  await authority.attach();
  await publish(1, state.elapsed);
  await command({kind:'setNavigationView', view:initial.navigationView});
  const intro = await command({kind:'tutorialStart', seen:[]});
  await command({kind:'tutorialCommand', action:'dismiss', automatic:false, messageId:intro.value.presentation.id, variant:intro.value.presentation.variant??null});
  await advanceTo(1.3);
  const [centerX,centerZ] = scenario.center;
  const placement = await structure({kind:'placeStructure',
    id:desert?'desert-long-center':'enclosed-menu-center',
    structure:{kind:'center', x:centerX, z:centerZ, yaw:0}});
  const center = placement.nativeWorldResources[0];
  assert.deepEqual(reconcileNativeWorldResources({publication:placement, admitted:receiver.admittedBoundary(placement.sequence)}), center.worldBoundary);
  await centerTicket.presented;
  await advanceTo(2.5);
  const [plantX,plantZ] = scenario.plant;
  const plant={kind:'plant',id:desert?'desert-selector-plot':'canyon-selector-plot',species:'platano',x:plantX,z:plantZ};
  if(desert)assert.equal((await command({...plant,z:0})).value,false);
  const planted=await command(plant);
  assert.equal(planted.value,true,planted.rejection);
  if(desertGate){
    await structure({kind:'placeStructure',id:'desert-natural-gate',
      structure:{kind:'wall',material:'zarzas',gate:true,x:75,z:3,yaw:Math.PI/2}});
  }
  await advanceTo(5.95);
  await command({kind:'openInitialHiring'});
  let paused=null;
  const rates=[],shared=[];
  for (let turn=0; turn<12000 && state.day===1 && !state.result; turn++) {
    if (state.pauses.includes('hiring')) {
      const hire = await command({kind:'hire', id:'enclosed-day-'+state.day, selection:{olderFemale:1}});
      assert.equal(hire.events.find(row=>row.type==='HiringConfirmed')?.count,1,hire.rejection);
      assert.equal(state.workers.length, 1);
    }
    const frame=authority.host.inspect().nativeRouteFrame;
    const home=frame?.bindings.find(row=>row.nativeHome?.sourceRequest.raidSpawnSequence);
    const animal=frame?.bindings.find(row=>row.nativeAnimalCrop?.kind===26);
    if(home&&animal&&state.raid&&!shared.length){
      assert.equal(home.nativeHome.bodyId,1);
      assert.notEqual(animal.nativeAnimalCrop.bodyId,1);
      shared.push({frame:frame.sequence,elapsed:frame.clockElapsed,home,animal});
      const pose = row=>[row.x,row.z,row.heading,row.runPhase,row.walkPhase,row.carryPhase,row.motionPhase];
      const before={elapsed:state.elapsed,worker:pose(state.workers[0]),animal:pose(state.raid.animals[0])};
      await command({kind:'pause',reason:'menu'});
      await command({kind:'advance',seconds:.05,steps:2,nightFastForward:true});
      assert.deepEqual({elapsed:state.elapsed,worker:pose(state.workers[0]),animal:pose(state.raid.animals[0])},before);
      paused=before;
      await command({kind:'resume',reason:'menu'});
    }
    const before=state.time;
    const nearFlight=before>=scenario.transition[0]&&before<scenario.transition[1];
    const seconds=nearFlight||state.raid ? .05 : 1;
    const packet=await command({kind:'advance',seconds,steps:1,nightFastForward:before>=scenario.fastForwardAt,captureClockSegments:true});
    for(const segment of packet.clockSegments?.segments??[]){
      if(segment.rate!==rates.at(-1)?.rate)rates.push(segment);
    }
    for(const key of packet.residency?.missing??[]) await command({kind:'addChunk',key});
    if (packet.events.some(event=>event.type==='RaidEnded')) {
      await presentRetreatAbsence();
    }
    if (absences.length) break;
  }
  assert.equal(absences.length,1);
  assert(paused,'no concurrent flight and approach submit');
  assert.deepEqual(rates.map(row=>row.rate),[1,5,1,5]);
  assert.deepEqual(events.filter(e=>e.type==='StructureHit').map(e=>e.structureHit.hp),[580,560]);
  assert.equal((await authority.client.disposeAsync()).disposed,true);
  boundaries.push({rates,paused,shared,drained:true});
  assert.deepEqual([...authority.faults, ...authority.errors, ...errors], []);
  report();
} catch (error) {
  report(error);
  throw error;
} finally {
  await authority?.close();
  producer.dispose();
  receiver.dispose();
}
