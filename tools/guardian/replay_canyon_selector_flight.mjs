import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {constants, setPriority} from 'node:os';
import {MessageChannel} from 'node:worker_threads';
import {floorFloat32} from '../../src/float32-time.js';
import {deserialize,serialize} from '../../src/persistence/snapshots.js';
import {prepareWorkerCheckpoint} from '../../src/persistence/prepare-worker-checkpoint.js';
import {prepareSavedWorkerCheckpoint} from '../../src/simulation/repair-saved-village.js';
import {publishSettledMixedFlightStartup,publishShelteredCenterStrikeStartup,publishShelteredGateRouteStartup,settledMixedFlightStartup,shelteredCenterStrikeStartup,shelteredGateRouteStartup} from '../../src/app/webgpu-native-startup.js';
import {prepareFreshWorkerBootstrapFromOptions} from '../../src/simulation/fresh-worker-bootstrap.js';
import {createTerrainPublication} from '../../src/simulation/terrain-publication.js';
import {createConfirmedTerrainReceiver} from '../../src/rendering/confirmed-terrain-receiver.js';
import {reconcileNativeWorldResources} from '../../src/world/native-world-boundary.js';
import {nativeProductionAuthority} from '../../tests/helpers/native-production-authority.js';
import {fixture,flush,preparedWorldDraw} from '../../tests/helpers/remote-webgpu-fixture.js';
import {nativeClockResourceEnd} from '../../src/rendering/native-clock-resource-end.js';
import {captureNativeRoutePickFrame} from '../../src/rendering/native-route-pick-frame.js';
import {copyNativeRecoveryGroup} from '../../src/world/native-worker-route-recovery.js';
import {createSpatialGameSession} from '../../src/world/wild-engine/spatial-game-session.js';
import {createSpatialNavigationMovement} from '../../src/world/wild-engine/spatial-navigation-movement.js';
import {tick} from '../../src/simulation/game.js';

setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
const desertGateLoss = process.argv.includes('--desert-gate-loss');
const desertGateCollapse = process.argv.includes('--desert-gate-collapse');
const desertTwoGates = process.argv.includes('--desert-two-gates');
const desertGate = desertTwoGates || desertGateLoss || desertGateCollapse || process.argv.includes('--desert-gate');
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
let savedFlight;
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
async function settle(value,runtime=authority) {
  if (typeof value?.then !== 'function') return value;
  let settled = false;
  const result = value.finally(() => { settled = true; });
  result.catch(() => {});
  for (let i = 0; i < 2000 && !settled; i++) {
    await runtime.present();
    const fault = runtime.errors[0]??runtime.faults[0];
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
async function presentRetreatAbsence(runtime,current) {
  const {client, host, clock} = runtime, previous = host.inspect().nativeRouteFrame;
  assert(previous?.bindings.some(row => row.nativeAnimalCrop?.purpose === 'retreat'));
  const nativeWorldBoundary = client.requiredNativeWorldBoundary();
  client.beginFrame({nativeWorldBoundary});
  const encoder = client.device.createCommandEncoder();
  encoder.beginRenderPass({colorAttachments:[{view:client.context.getCurrentTexture().createView(), loadOp:'clear', storeOp:'store'}]}).end();
  client.device.queue.submit([encoder.finish()]);
  await settle(client.endFrame({nativeWorldBoundary, clock:{...clock, elapsed:current.elapsed, safeUntil:current.elapsed, segments:[], paused:true}}),runtime);
  const frame = host.inspect().nativeRouteFrame;
  assert(frame.sequence > previous.sequence && frame.clockElapsed === current.elapsed);
  assert(frame.bindings.every(row => !row.nativeAnimalCrop));
  return frame;
}

function recordRetreatAbsence(frame){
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
  let gateReady,releaseGateReady,retreatReady,releaseRetreatReady;
  const firstGateReady=new Promise(resolve=>{releaseGateReady=resolve;});
  const firstRetreatReady=new Promise(resolve=>{releaseRetreatReady=resolve;});
  authority = await nativeProductionAuthority(state, {attach:false, chunkKeys:initial.chunkKeys, nativeWorkerLifecycle:true, drawFarmGate:true,
    emptyBeastPhysics:true, onTerrainChunk:(chunk,time)=>producer.stage(chunk,time),
    getTerrainManifest:producer.manifest, prepareNativeTerrainResources:producer.prepareNativeWorldResources,
    async onReady(record){
      if(desertGate&&!gateReady&&record.kind==='animal-crop-route'&&record.resources.reference.purpose==='gate'){
        gateReady=record;
        await firstGateReady;
      }
      if(desertGate&&!retreatReady&&record.kind==='animal-crop-route'&&record.resources.reference.purpose==='retreat'){
        retreatReady=record;
        await firstRetreatReady;
      }
    }});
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
  if(desertTwoGates){
    await structure({kind:'placeStructure',id:'desert-peer-gate',
      structure:{kind:'wall',material:'zarzas',gate:true,x:87,z:0,yaw:Math.PI/2}});
  }
  await advanceTo(5.95);
  await command({kind:'openInitialHiring'});
  let paused=null,dualGateHome,firstGatedApproach;
  const retreatCuts=new Map();
  const rates=[],shared=[],gateStrikes=new Map(),gateApproaches=new Map();
  for (let turn=0; turn<12000 && state.day===1 && !state.result; turn++) {
    if (state.pauses.includes('hiring')) {
      const hire = await command({kind:'hire', id:'enclosed-day-'+state.day, selection:{olderFemale:1}});
      assert.equal(hire.events.find(row=>row.type==='HiringConfirmed')?.count,1,hire.rejection);
      assert.equal(state.workers.length, 1);
    }
    const frame=authority.host.inspect().nativeRouteFrame;
    const home=frame?.bindings.find(row=>row.nativeHome?.sourceRequest.raidSpawnSequence);
    const animal=frame?.bindings.find(row=>row.nativeAnimalCrop?.kind===26);
    if(desertTwoGates&&!dualGateHome&&!state.raid){
      const civil=frame?.bindings.find(row=>row.nativeHome);
      const gates=frame?.bindings.flatMap(row=>row.nativeGate?[row.nativeGate.gateId]:[]).sort((a,b)=>a-b);
      if(civil&&gates?.length===2)
        dualGateHome={frame:frame.sequence,at:frame.clockElapsed,body:civil.nativeHome.bodyId,gates};
    }
    if(desert&&!desertGate&&!savedFlight&&shared.length&&state.workers[0]?.status==='fleeing'&&state.elapsed>shared[0].elapsed+.05){
      const region=await command({kind:'addChunk',key:'5,1',visualTerrain:true,visualRecoveryOnly:true});
      assert.equal(region.value,true,region.rejection);
      const [terrain]=region.nativeWorldResources;
      assert.equal(terrain.kind,6);
      const {home,animal}=shared[0];
      assert(terrain.worldBoundary.ticket>Math.max(home.nativeHome.worldBoundary.ticket,animal.nativeAnimalCrop.worldBoundary.ticket));
      const checkpoint=await command({kind:'snapshot',nativeAuthorityCheckpoint:true});
      const disk=prepareWorkerCheckpoint(checkpoint,{slotId:scenario.slotId,policy:{nativeAuthority:true},savedAt:0});
      assert(disk.saved,disk.reason);
      assert(disk.state.workerNativeAuthorityCheckpoint.raidFlight);
      savedFlight={snapshot:serialize(disk.state),terrain:terrain.worldBoundary,at:checkpoint.elapsed};
    }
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
    if(desertGate){
      const current=state.raid?.animals[0];
      if(gateReady&&!gateApproaches.has('pending')){
        const checkpoint=await command({kind:'snapshot',nativeAuthorityCheckpoint:true});
        const disk=prepareWorkerCheckpoint(checkpoint,{slotId:scenario.slotId,policy:{nativeAuthority:true},savedAt:0});
        assert(disk.saved,disk.reason);
        assert.equal(gateReady.committed,false);
        assert.equal(authority.host.inspect().nativeRouteFrame?.bindings.some(row=>row.nativeAnimalCrop?.purpose==='gate')??false,false);
        assert(disk.state.raid.animals[0].path.length);
        gateApproaches.set('pending',{snapshot:serialize(disk.state),epoch:gateReady.resources.reference.worldBoundary.authorityEpoch,approach:true});
        releaseGateReady();
      }
      const route=frame?.bindings.find(row=>row.nativeAnimalCrop?.kind===26&&row.nativeAnimalCrop.purpose==='gate');
      if(desertTwoGates&&route&&!firstGatedApproach){
        assert.equal(state.workers[0].status,'home');
        firstGatedApproach={frame:frame.sequence,at:frame.clockElapsed,body:route.nativeAnimalCrop.bodyId};
      }
      const retreatBinding=frame?.bindings.find(row=>row.nativeAnimalCrop?.purpose==='retreat');
      const retreatStage=retreatReady&&!retreatCuts.has('pending-retreat')?'pending-retreat':
        current?.status==='retreating'&&retreatBinding?.relativeTime>.4&&!retreatCuts.has('retreat')?'retreat':null;
      if(retreatStage){
        const checkpoint=await command({kind:'snapshot',nativeAuthorityCheckpoint:true});
        const disk=prepareWorkerCheckpoint(checkpoint,{slotId:scenario.slotId,policy:{nativeAuthority:true},savedAt:0});
        assert(disk.saved,disk.reason);
        assert(disk.state.raid.animals[0].path.length);
        if(retreatStage==='pending-retreat'){
          assert(!retreatReady.committed);
          assert.equal(retreatBinding,undefined);
          releaseRetreatReady();
        }
        const epoch=(retreatBinding?.nativeAnimalCrop??retreatReady.resources.reference).worldBoundary.authorityEpoch;
        const snapshot=serialize(disk.state);
        retreatCuts.set(retreatStage,{snapshot,epoch,retreat:true});
      }

      if(route?.relativeTime>.4&&['entering','walking'].includes(current?.status)&&!gateApproaches.has(current.status)){
        const checkpoint=await command({kind:'snapshot',nativeAuthorityCheckpoint:true});
        const disk=prepareWorkerCheckpoint(checkpoint,{slotId:scenario.slotId,policy:{nativeAuthority:true},savedAt:0});
        assert(disk.saved,disk.reason);
        assert(disk.state.raid.animals[0].path.length);
        gateApproaches.set(current.status,{snapshot:serialize(disk.state),epoch:route.nativeAnimalCrop.worldBoundary.authorityEpoch,approach:true});
      }
      if(current?.status==='attacking'&&current.attackDuration-current.attackRemaining>.4&&!gateStrikes.has(current.attackId)){
        const checkpoint=await command({kind:'snapshot',nativeAuthorityCheckpoint:true});
        const disk=prepareWorkerCheckpoint(checkpoint,{slotId:scenario.slotId,policy:{nativeAuthority:true},savedAt:0});
        assert(disk.saved,disk.reason);
        const binding=authority.host.inspect().nativeRouteFrame?.bindings.find(row=>row.nativeAnimalCrop?.purpose==='gate');
        assert.equal(binding?.nativeAnimalCrop.kind,27);
        assert.equal(state.workers[0].status,'home');
        gateStrikes.set(current.attackId,{snapshot:serialize(disk.state),epoch:binding.nativeAnimalCrop.worldBoundary.authorityEpoch});
      }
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
      recordRetreatAbsence(await presentRetreatAbsence(authority,state));
    }
    if (absences.length) break;
  }
  assert.equal(absences.length,1);
  if(desertGate){
    assert(!paused,'gate approach overlapped civil Home');
    assert.equal(gateStrikes.size,2);
    assert.equal(gateApproaches.size,3);
    assert.deepEqual(events.filter(e=>e.type==='StructureHit').map(e=>[e.targetId,e.structureHit.hp]),[['structure-5',40],['structure-5',20]]);
    assert.equal(new Set(events.filter(e=>e.type==='AnimalLogicalHit').map(e=>e.attackId)).size,2);
    if(desertTwoGates){
      assert.deepEqual(dualGateHome?.gates,[5,6]);
      assert.equal(dualGateHome.body,1);
      assert.equal(firstGatedApproach?.body,2);
      const peer=state.structures.find(s=>s.id==='structure-6');
      assert.equal(peer?.kind,'wall');
      assert.equal(peer.gate,true);
      assert.equal(peer.status,'intact');
      assert.equal(peer.hp,60);
      boundaries.push({dualGateHome,firstGatedApproach,peer:{id:peer.id,hp:peer.hp}});
    }
  }else assert(paused,'no concurrent flight and approach submit');
  if(desert&&!desertGate)assert(savedFlight,'no public checkpoint during concurrent flight');
  assert.deepEqual(rates.map(row=>row.rate),[1,5,1,5]);
  if(!desertGate)assert.deepEqual(events.filter(e=>e.type==='StructureHit').map(e=>e.structureHit.hp),[580,560]);
  assert.equal((await authority.client.disposeAsync()).disposed,true);
  const cold=savedFlight?await verifySavedFlight(savedFlight):null;
  const restoredGateStrikes=[];
  for(const entry of gateStrikes.values())restoredGateStrikes.push(await verifySavedGateMotion(entry));
  const restoredGateApproaches=[];
  for(const entry of gateApproaches.values())restoredGateApproaches.push(await verifySavedGateMotion(entry));
  if(desertGate)assert.equal(retreatCuts.size,2);
  const restoredGateRetreats=[];
  for(const entry of retreatCuts.values())restoredGateRetreats.push(await verifySavedGateMotion(entry));
  if(desertGateLoss){
    const cuts=[gateApproaches.get('walking'),gateStrikes.values().next().value,retreatCuts.get('retreat')];
    for(const entry of cuts)boundaries.push({drawReplacement:await verifySavedGateMotion(entry,true)});
  }
  if(desertGateCollapse){
    const firstStrike=gateStrikes.values().next().value;
    boundaries.push({gateCollapseSuccessorSelection:verifyGateCollapseSuccessorSelection(firstStrike)});
    const strike=Array.from(gateStrikes.values()).at(-1),state=deserialize(strike.snapshot);
    assert.equal(state.raid.animals[0].hitsRemaining,1);
    state.structures.find(s=>s.id==='structure-5').hp=20;
    const lethal={...strike,snapshot:serialize(state),lethal:true};
    boundaries.push({gateCollapse:await verifySavedGateMotion(lethal)});
    boundaries.push({gateCollapseHeldRetreat:await verifySavedGateMotion({...lethal,holdRetreat:true})});
    boundaries.push({gateCollapseDrawReplacement:await verifySavedGateMotion({...lethal,loseDrawAtGate:'collapsing'})});
    boundaries.push({gateRuinDrawReplacement:await verifySavedGateMotion({...lethal,loseDrawAtGate:'ruined'})});
    for(const phase of ['READY','fence']){
      boundaries.push({gateRuinInterrupted:await verifySavedGateMotion({...lethal,interruptRuinAt:phase,holdRetreat:phase==='READY'})});
    }
  }
  boundaries.push({rates,paused,shared,drained:true,restoredGateRetreats,...(cold&&{cold}),...(desertGate&&{restoredGateStrikes,restoredGateApproaches})});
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

function verifyGateCollapseSuccessorSelection({snapshot}){
  const saved=deserialize(snapshot),actor=saved.raid.animals[0],gateId=actor.targetId;
  assert.equal(actor.hitsRemaining,2);
  saved.structures.find(s=>s.id===gateId).hp=20;
  const {initial}=prepareSavedWorkerCheckpoint(serialize(saved),catalog,{module:wasm,normalizeForStart:true});
  const state=deserialize(initial.snapshot),from=state.events.length,loaded=new Map();
  const engine=createSpatialGameSession(wasm,state,{loaded:()=>loaded,onData:data=>loaded.set(`${data.cx},${data.cz}`,data)});
  try{
    for(const key of initial.chunkKeys){
      const [x,z]=key.split(',').map(Number);
      if(engine.core.selectChunk(x,z)<0)engine.core.addChunk(x,z);
      loaded.set(key,engine.core.chunkPayload());
    }
    const nav=createSpatialNavigationMovement(engine,state),{bounds,eye,target}=initial.navigationView;
    nav.setActiveBounds(bounds);nav.setRaidView(eye,target);
    let successor=null;
    for(let i=0;i<3200&&state.raid;i++){
      tick(state,.025,nav);
      const animal=state.raid?.animals[0],gate=state.structures.find(s=>s.id===gateId);
      if(!successor&&animal?.targetId&&animal.targetId!==gateId){
        assert.equal(gate.status,'collapsing');
        assert.equal(animal.id,actor.id);
        assert.equal(animal.hitsRemaining,1);
        assert.equal(state.raid.reservations[animal.reservation],actor.id);
        assert(animal.path?.length);
        successor={at:state.elapsed,target:animal.targetId,quota:animal.hitsRemaining,position:[animal.x,animal.z]};
      }
    }
    assert.equal(state.raid,null);
    assert.equal(successor?.target,state.workers[0].centerId);
    const events=state.events.slice(from);
    const ruins=events.filter(event=>event.type==='StructureRuined');
    const hits=events.filter(event=>event.type==='AnimalLogicalHit');
    const damage=events.filter(event=>event.type==='StructureHit');
    assert.deepEqual(ruins.map(event=>event.targetId),[gateId]);
    assert.deepEqual(damage.map(e=>[e.targetId,e.structureHit.hp]),[[gateId,0],[successor.target,580]]);
    assert.deepEqual(hits.map(e=>e.targetId),[gateId,successor.target]);
    assert.equal(hits[0].attackId,actor.attackId);
    assert.notEqual(hits[0].attackId,hits[1].attackId);
    assert(hits[0].simulationTime<successor.at&&successor.at<ruins[0].simulationTime&&ruins[0].simulationTime<hits[1].simulationTime);
    return {successor,ruinedAt:ruins[0].simulationTime,hits:hits.map(event=>({at:event.simulationTime,target:event.targetId,attack:event.attackId}))};
  }finally{engine.dispose();}
}

async function verifySavedGateMotion({snapshot,epoch,approach=false,retreat=false,lethal=false,holdRetreat=false,loseDrawAtGate=null,interruptRuinAt=null},loseDraw=false){
  const {initial}=prepareSavedWorkerCheckpoint(snapshot,catalog,{module:wasm,normalizeForStart:true});
  const saved=deserialize(initial.snapshot),before=saved.raid.animals[0];
  const cut=approach||retreat?shelteredGateRouteStartup(saved):shelteredCenterStrikeStartup(saved);
  assert(cut);
  if(approach){
    const changed=structuredClone(saved);
    changed.raid.reservations[before.reservation]='animal-999';
    assert.equal(shelteredGateRouteStartup(changed),null);
  }else if(retreat){
    const changed=structuredClone(saved);
    changed.events=changed.events.filter(event=>event.type!=='AnimalLogicalHit'||event.attackId!==before.attackId);
    assert.equal(shelteredGateRouteStartup(changed),null);
  }
  saved.pauses.push('loading-reveal');
  let heldRetreat,readyRetreat,abandonedRuin,releaseRuinReady,finishRuinFence,ruinRelease;
  const restored=await nativeProductionAuthority(saved,{...initial,emptyBeastPhysics:true,onReady(record){
    if(holdRetreat&&record.kind==='animal-crop-route'&&!heldRetreat){
      heldRetreat=record;
      return new Promise(resolve=>{readyRetreat=resolve;});
    }
    if(interruptRuinAt&&record.resources.nativeBarrierAddition?.version===11&&!abandonedRuin){
      abandonedRuin=record;
      if(interruptRuinAt==='READY')return new Promise(resolve=>{releaseRuinReady=resolve;});
    }
  }});
  try{
    const publish=approach||retreat?publishShelteredGateRouteStartup:publishShelteredCenterStrikeStartup;
    const startup=await publish({
      cut,isCurrent:()=>true,
      runtime:{async submit(command){const result=await restored.command(command);await restored.present();return result;}},
      client:{async inspect(){await restored.present();return {drawExecution:{consumer:restored.host.inspect()}};}}
    });
    const reference=startup.animal.nativeAnimalCrop;
    const clipAge=approach||retreat?null:reference.restore.duration-reference.restore.remaining;
    assert.notEqual(reference.worldBoundary.authorityEpoch,epoch);
    if(!approach&&!retreat){
      assert.equal(clipAge,before.attackDuration-before.attackRemaining);
      assert.equal(reference.restore.attackId,cut.strike.attackId);
    }
    assert.deepEqual([reference.x,reference.z,reference.yaw,reference.phase],[before.x,before.z,before.heading,before.motionPhase]);
    assert.equal((await restored.command({kind:'resume',reason:'loading-reveal'})).elapsed,cut.at);
    if(loseDraw)return await verifyGateDrawReplacement(restored,{strike:!approach&&!retreat,retreat});
    if(interruptRuinAt==='fence'){
      const send=restored.controlPort.postMessage;
      restored.controlPort.postMessage=message=>{
        if(message.type==='IntentMutationQuiesce'&&message.preparedBarrierAdditionTemplate?.version===11&&!finishRuinFence){
          const queue=restored.gpu.device.queue,wait=queue.onSubmittedWorkDone;
          queue.onSubmittedWorkDone=()=>{
            queue.onSubmittedWorkDone=wait;
            return new Promise(resolve=>{finishRuinFence=resolve;});
          };
        }
        if(message.type==='IntentMutationRelease'&&finishRuinFence&&!ruinRelease)ruinRelease=message;
        send(message);
      };
    }
    const hits=[],damage=[];
    let current=saved,checkedRetreat=false,ruinFrame=null,remaining,retreatPrelude=null;
    for(let i=0;i<(holdRetreat ? 1800 : 900)&&current.raid;i++){
      await restored.present();
      const collapse=current.structures.find(s=>s.id==='structure-5');
      if(loseDrawAtGate===collapse?.status&&(loseDrawAtGate==='ruined'||collapse.collapseRemaining>.1)&&
        restored.host.inspect().nativeRouteFrame.bindings.some(row=>row.nativeAnimalCrop?.purpose==='retreat'&&row.relativeTime>.1)){
        assert.deepEqual(damage,[['structure-5',0]]);
        assert.equal(hits.length,1);
        const checkpoint=await restored.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
        assert.equal(checkpoint.saveAvailable,false);
        return await verifyGateDrawReplacement(restored,{strike:false,retreat:true,gateState:loseDrawAtGate});
      }
      const priorAt=current.elapsed,seconds=remaining??(holdRetreat ? .01 : .05);
      const advance=restored.command({kind:'advance',seconds,steps:1,nightFastForward:true});
      const gate=readyRetreat&&current.structures.find(s=>s.id==='structure-5');
      if(gate?.status==='collapsing'&&!heldRetreat.committed&&gate.collapseRemaining<=seconds+1e-9){
        await flush();
        readyRetreat();
        readyRetreat=null;
      }
      if(interruptRuinAt){
        let finished=false;
        Promise.resolve(advance).then(()=>{finished=true;},()=>{finished=true;});
        const reachedCut=()=>interruptRuinAt==='READY'?!!releaseRuinReady:!!finishRuinFence;
        await presentUntil(restored,()=>finished||reachedCut());
        if(reachedCut()){
          const settleOldDraw=async()=>{
            if(finishRuinFence){
              finishRuinFence();
              await presentUntil(restored,()=>!!ruinRelease);
              assert.equal(ruinRelease.committed,false);
            }
          };
          return await verifyGateDrawReplacement(restored,{strike:false,retreat:true,gateState:'collapsing',
            interruption:{phase:interruptRuinAt,advance,record:abandonedRuin,settleOldDraw,releaseReady:releaseRuinReady}});
        }
      }
      const result=await advance;
      if(result.centerMotionPublication?.kind===26&&holdRetreat){
        assert.equal(result.elapsed,priorAt);
        assert.equal(retreatPrelude,null);
        retreatPrelude=result.centerMotionPublication;
      }
      remaining=result.centerMotionPublication?.remainingSeconds||undefined;
      current=JSON.parse(result.snapshot);
      for(const key of result.residency?.missing??[])await restored.command({kind:'addChunk',key});
      hits.push(...result.events.filter(event=>event.type==='AnimalLogicalHit'));
      damage.push(...result.events.filter(event=>event.type==='StructureHit').map(e=>[e.targetId,e.structureHit.hp]));
      if(lethal&&result.events.some(e=>e.type==='StructureRuined'&&e.targetId==='structure-5')){
        assert.equal(ruinFrame,null);
        const record=restored.records.find(row=>row.kind==='barrier-addition'&&row.resources.nativeBarrierAddition.version===11);
        assert(record?.packet);
        const template=record.resources.nativeBarrierAddition;
        await restored.present();
        await record.packet.presented;
        const frame=restored.host.inspect().nativeRouteFrame;
        assert.equal(frame.clockElapsed,template.collapse.end);
        assert.deepEqual(frame.worldBoundary,{...template.worldBoundary,effectiveTime:template.collapse.end});
        assert(frame.bindings.some(row=>row.nativeAnimalCrop?.purpose==='retreat'&&
          row.nativeAnimalCrop.bodyId===template.retreat.reference.bodyId));
        assert(!frame.bindings.some(row=>row.nativeGate?.gateId===5));
        ruinFrame={sequence:frame.sequence,elapsed:frame.clockElapsed,worldBoundary:frame.worldBoundary};
      }
      if(!lethal&&!checkedRetreat&&current.raid?.animals[0].status==='retreating'){
        const checkpoint=await restored.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
        assert.equal(checkpoint.saveAvailable,true);
        checkedRetreat=true;
      }
      if(!approach&&!retreat&&!hits.length){
        const animal=current.raid.animals[0];
        assert.equal(animal.attackId,before.attackId);
        assert.equal(animal.hitsRemaining,before.hitsRemaining);
        assert.equal(current.rng,saved.rng);
      }
    }
    assert.equal(current.raid,null);
    assert(!loseDrawAtGate&&!interruptRuinAt,'Requested gate loss cut was never reached');
    assert(lethal?ruinFrame:checkedRetreat||retreat);
    if(holdRetreat)assert(retreatPrelude&&heldRetreat.committed);
    assert.equal(current.workers[0].status,'home');
    assert.deepEqual(current.ledger,saved.ledger);
    if(!approach&&!retreat)assert.equal(hits[0].attackId,before.attackId);
    assert.equal(new Set(hits.map(e=>e.attackId)).size,before.hitsRemaining);
    assert(hits.every(hit=>hit.targetId==='structure-5'));
    assert.deepEqual(damage,lethal?[['structure-5',0]]:retreat?[]:before.hitsRemaining===2?[['structure-5',40],['structure-5',20]]:[['structure-5',20]]);
    const absence=await presentRetreatAbsence(restored,current);
    assert.deepEqual([...restored.faults,...restored.errors],[]);
    assert.equal((await restored.client.disposeAsync()).disposed,true);
    return {elapsed:cut.at,clipAge,attack:before.attackId,damage,absence:absence.sequence,drained:true,...(lethal&&{ruinFrame}),...(holdRetreat&&{retreatPrelude})};
  }finally{readyRetreat?.();releaseRuinReady?.();await restored.close();}
}

async function presentUntil(restored,condition){
  const deadline=Date.now()+15000;
  while(!condition()){
    assert(Date.now()<deadline,'Missing gate ruin preparation transition');
    await restored.present();
  }
}

async function verifyGateDrawReplacement(restored,{strike,retreat,gateState=null,interruption=null}){
  for(let i=0;i<(gateState?0:10);i++){
    await restored.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
    await restored.present();
  }
  const purpose=retreat?'retreat':'gate',kind=strike?27:26;
  const lastFrame=restored.host.inspect().nativeRouteFrame;
  const last=lastFrame.bindings.find(row=>row.nativeAnimalCrop?.purpose===purpose);
  assert.equal(last.nativeAnimalCrop.kind,kind);
  assert(last.relativeTime>.1||interruption&&last.relativeTime>=0);
  const recoveryHold=30,loss={forLostDraw:true,lossHoldId:recoveryHold};
  const template=interruption?.record.resources.nativeBarrierAddition;
  const before=interruption?null:restored.snapshot();
  const losing=interruption?restored.authority.quiesceNativeIntentProduction(loss):null;
  losing?.catch(()=>{});
  await interruption?.settleOldDraw();
  restored.gpu.device.destroy();
  restored.retireResourceEndpoint();
  interruption?.releaseReady?.();
  const hold=await (losing??restored.authority.quiesceNativeIntentProduction(loss));
  const retired=await restored.authority.flushNativeResourcePreparation({...loss,allowRetired:true});
  assert(retired.terminal&&retired.callbacksSettled);
  const stopped=interruption&&await interruption.advance,resumeCut=stopped?.pendingRuinRecoveryCut;
  if(interruption){
    assert(resumeCut&&!interruption.record.committed&&!stopped.events.some(event=>event.type==='StructureRuined'));
    assert.equal(stopped.elapsed,template.collapse.at);
    assert.deepEqual(resumeCut.worldBoundary,template.collapse.previous);
  }
  const frozen=before??JSON.parse(stopped.snapshot);
  const route=await restored.authority.terminalWorkerRoute(loss);
  if(!interruption)assert.deepEqual(restored.snapshot().raid.animals,frozen.raid.animals);
  const ruined=gateState==='ruined',member={kind,actorId:last.nativeAnimalCrop.actorId};
  assert.deepEqual(route,ruined?{version:2,retainedFixedGate:true,members:[member]}:member);

  const {port1,port2}=new MessageChannel();
  const session='production-control';
  let replacement;
  try{
    replacement=await fixture({capabilities:{nativeAnimalCropVersion:1,
      ...(interruption?{nativeBarrierAdditionVersion:1,nativeBarrierAdditionClockVersion:1}:{})}},
      {intentControl:{port:port2,session,recoveryHold}});
    const {recoveredWorkerRoute:recovery}=await restored.authority.attachHeldWorkerRoute(port1,session,recoveryHold,hold,route)
      .catch(error=>{throw new Error(replacement.host.inspect().errors.join('\n')||error.message,{cause:error});});
    const source=ruined?recovery.members[0]:recovery;
    const proof=source.resources[strike?'nativeAnimalCropStrikeBinding':'nativeAnimalCropRouteBinding'];
    const reference=proof.reference,epoch=reference.worldBoundary.effectiveTime;
    const committed=restored.records.find(record=>record.kind===(strike?'animal-crop-strike':'animal-crop-route')&&record.committed);
    assert.deepEqual(reference,committed.cropBinding.reference);
    assert.deepEqual(proof.preparedReference,last.nativeAnimalCrop);
    assert.equal(source.execution.executedThrough,frozen.elapsed);
    const boundary=ruined?recovery.worldBoundary:reference.worldBoundary;
    if(ruined){
      assert.deepEqual(boundary,lastFrame.worldBoundary);
      assert.deepEqual(recovery.retainedFixedGate.previous,reference.worldBoundary);
      assert(!lastFrame.bindings.some(row=>row.nativeGate?.gateId===5));
      const evidence={...recovery,members:[{kind,proof}]};
      assert.throws(()=>copyNativeRecoveryGroup(evidence,reference.worldBoundary),/differs from the committed gate ruin/);
      assert.throws(()=>copyNativeRecoveryGroup({...evidence,members:[{kind,proof:{...proof,assignmentSequence:proof.assignmentSequence+1}}]},boundary),
        /differs from the committed gate ruin/);
    }
    replacement.client.registerClockBinding(replacement.buffer,{byteOffset:0,epoch,semantic:'relative',
      nativeAnimalCrop:reference,resourceEnd:strike?reference.endTime:nativeClockResourceEnd(epoch,reference.endTime)});
    await assert.rejects(restored.authority.checkHeldDraw(recoveryHold,hold,route),/Missing submitted/);
    const submission=replacement.frame(0,{nativeWorldBoundary:boundary,
      clock:{version:1,epoch:0,elapsed:frozen.elapsed,safeUntil:frozen.elapsed,anchorAbsoluteMs:0,paused:true,segments:[]}});
    submission.catch(()=>{});
    await flush();
    await replacement.host.idle();
    replacement.host.present();
    await submission;
    const draw=await restored.authority.checkHeldDraw(recoveryHold,hold,route);
    const age=captureNativeRoutePickFrame(replacement.host.inspect()).getAnimalCropAge(reference);
    if(interruption){
      assert.deepEqual(reference,template.retreat.reference);
      assert.equal(age,floorFloat32(frozen.elapsed-epoch));
      if(interruption.phase==='READY')assert.equal(age,0);
      const animal=frozen.raid.animals[0],{x,z,yaw,phase}=source.execution;
      assert.deepEqual([x,z,yaw,phase],[animal.x,animal.z,animal.heading,animal.motionPhase]);
    }else assert.equal(age,last.relativeTime);
    const drawn=ruined?draw.members[0]:draw;
    assert.equal(age,drawn.relativeTime);
    assert.deepEqual(drawn.nativeAnimalCrop,reference);
    if(ruined){
      assert.deepEqual(draw.worldBoundary,boundary);
      assert.equal(draw.removedGateId,5);
      assert.throws(()=>restored.authority.resumeNativeIntentProduction(hold),/held fixed gate world/);
      await restored.attachRecoveredResources(replacement);
    }
    if(interruption){
      assert.throws(()=>restored.authority.resumeNativeIntentProduction(hold),/still owns native production/);
      await restored.attachRecoveredResources(replacement,{cropGroups:[{ref:reference,group:replacement.group}]});
      assert(restored.authority.resumeNativeIntentProduction(hold));
      const replay=restored.command({kind:'advance',seconds:resumeCut.remainingSeconds,steps:1,nightFastForward:false});
      let complete=false;
      Promise.resolve(replay).then(()=>{complete=true;},()=>{complete=true;});
      await presentUntil(restored,()=>complete);
      const result=await replay;
      assert.equal(result.elapsed,template.collapse.end);
      assert.deepEqual(result.events.filter(event=>['StructureHit','AnimalLogicalHit','StructureRuined'].includes(event.type))
        .map(event=>[event.type,event.targetId]),[['StructureRuined','structure-5']]);
      const retry=restored.records.findLast(record=>record.resources.nativeBarrierAddition?.version===11);
      const actual=retry.resources.nativeBarrierAddition;
      assert(actual.worldBoundary.ticket>template.worldBoundary.ticket);
      assert.deepEqual(actual.retreat,template.retreat);
      await presentUntil(restored,()=>retry.committed&&
        replacement.host.inspect().nativeRouteFrame.worldBoundary.ticket===actual.worldBoundary.ticket);
      return {phase:interruption.phase,elapsed:frozen.elapsed,age,body:reference.bodyId,discarded:template.worldBoundary.ticket,
        acquired:actual.worldBoundary.ticket,ruinedAt:result.elapsed};
    }

    assert(restored.authority.resumeNativeIntentProduction(hold));
    const next=await restored.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
    assert(!next.events.some(event=>event.type==='StructureHit'||event.type==='AnimalLogicalHit'));
    const animal=JSON.parse(next.snapshot).raid.animals[0],previous=frozen.raid.animals[0];
    if(strike){
      assert.equal(animal.attackId,previous.attackId);
      assert(animal.attackRemaining<previous.attackRemaining);
    }else assert.notDeepEqual([animal.x,animal.z],[previous.x,previous.z]);
    return {elapsed:frozen.elapsed,age,body:reference.bodyId,target:reference.targetId,purpose,kind,
      ...(ruined?{worldTicket:boundary.ticket,routeTicket:reference.worldBoundary.ticket,removedGateId:draw.removedGateId}:{})};
  }finally{
    await replacement?.host.dispose();
    port1.close();
    port2.close();
  }
}

async function verifySavedFlight({snapshot,terrain,at}){
  const {initial}=prepareSavedWorkerCheckpoint(snapshot,catalog,{module:wasm,normalizeForStart:true});
  const state=deserialize(initial.snapshot), cut=settledMixedFlightStartup(state);
  assert.equal(cut?.at,at);
  const restored=await nativeProductionAuthority(state,{...initial,emptyBeastPhysics:true});
  try{
    const startup=await publishSettledMixedFlightStartup({
      cut,isCurrent:()=>true,
      runtime:{async submit(command){const result=await restored.command(command);await restored.present();return result;}},
      client:{async inspect(){await restored.present();return {drawExecution:{consumer:restored.host.inspect()}};}}
    });
    const home=startup.home.nativeHome, animal=startup.animal.nativeAnimalCrop;
    assert.notEqual(home.worldBoundary.authorityEpoch,terrain.authorityEpoch);
    assert.equal(startup.home.relativeTime,0);
    assert.equal(startup.animal.relativeTime,0);
    assert.equal(animal.targetId,2);
    for(const key of ['x','z','yaw','phase'])assert.equal(animal[key],cut.animalPose[key]);
    for(const key of Object.keys(cut.workerPose))assert.equal(home.sourceRequest.pose[key],cut.workerPose[key]);
    const hits=[];
    let ended, current;
    for(let i=0;i<2000&&!ended;i++){
      await restored.present();
      const result=await restored.command({kind:'advance',seconds:.05,steps:1,nightFastForward:true});
      current=JSON.parse(result.snapshot);
      for(const key of result.residency?.missing??[])await restored.command({kind:'addChunk',key});
      hits.push(...result.events.filter(event=>event.type==='StructureHit').map(event=>[event.targetId,event.structureHit.hp]));
      ended=result.events.find(event=>event.type==='RaidEnded');
    }
    assert(ended,'restored raid did not end');
    assert.equal(current.raid,null);
    assert.equal(current.workers[0].status,'home');
    assert.deepEqual(current.ledger,state.ledger);
    assert.deepEqual(hits,[['structure-2',580],['structure-2',560]]);
    assert.deepEqual(restored.faults,[]);
    assert.deepEqual(restored.errors,[]);
    const absence=await presentRetreatAbsence(restored,current);
    assert.equal((await restored.client.disposeAsync()).disposed,true);
    return {elapsed:cut.at,terrainTicket:terrain.ticket,frame:startup.frame,
      homeTicket:home.worldBoundary.ticket,animalTicket:animal.worldBoundary.ticket,
      hits,refuge:current.workers[0].status,endedAt:ended.simulationTime,absenceFrame:absence.sequence,drained:true};
  }finally{await restored.close();}
}
