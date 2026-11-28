import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setImmediate as yieldTask} from 'node:timers/promises';
import {MessageChannel} from 'node:worker_threads';
import {deserialize} from '../src/persistence/snapshots.js';
import {prepareFreshWorkerBootstrapFromOptions} from '../src/simulation/fresh-worker-bootstrap.js';
import {createTerrainPublication} from '../src/simulation/terrain-publication.js';
import {createConfirmedTerrainReceiver} from '../src/rendering/confirmed-terrain-receiver.js';
import {nativeProductionAuthority} from './helpers/native-production-authority.js';
import {preparedWorldDraw} from './helpers/remote-webgpu-fixture.js';

const load = path => readFileSync(new URL(path, import.meta.url));

for(const cold of [false,true])test(`a paid native village uses the retained batch from ${cold?'cold':'resident'} terrain`, async () => {
  const module = new WebAssembly.Module(readFileSync(process.env.QA_BARRIER_WASM??new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
  const payload = JSON.parse(load('../public/content/villages.json')).find(row => row.id === 'mapungubwe');
  const session = 'village-preview-residency';
  const {initial} = await prepareFreshWorkerBootstrapFromOptions(module,
    {seed:712, biome:'desierto', culture:payload.id, slotId:session}, payload);
  const {port1, port2} = new MessageChannel();
  const producer = createTerrainPublication({port:port1, session, epoch:session, retainRevisions:true});
  const errors = [];
  let authority, failVillage=true, proposal, preparedVillagePacket;
  const receiver = createConfirmedTerrainReceiver({
    port:port2, session, confirmedElapsed:0, retainRevisions:true, autoBootstrap:true,
    residency:{replace(){}, remove(){}}, validateRevision(){}, onError:error=>errors.push(error),
    prepareGraphicalBatch:()=>({valid:()=>true, commit:()=>true, abort(){}}),
    async prepareGraphicalProposal(_messages, options){
      const village=options.nativeVillageFoundation;
      if(village){
        proposal={village,messages:_messages};
        if(failVillage)throw Error('the village participant rejected preparation');
      }
      const boundary = options.proposedWorldBoundary;
      const at = boundary.effectiveTime;
      const packet = await preparedWorldDraw({...authority,
        clock:{...authority.clock, elapsed:at, safeUntil:at, paused:true, segments:[]}}, boundary, 0, options.signal);
      packet.presented.catch(() => {}); if(village)preparedVillagePacket=packet;
      return {canonicalPropsUnmasked:true, preparedWorldBoundary:packet.preparedWorldBoundary,...(village?{nativeVillageFoundation:village}:{}),
        valid:packet.valid, abort:packet.abort, commit:proof=>packet.commit(proof?.worldBoundary??boundary)};
    }
  });
  const publish = async (sequence, elapsed) => {
    producer.commit(sequence);
    for (let i=0; i<2000 && !receiver.ready(sequence); i++) await yieldTask();
    assert(receiver.ready(sequence));
    receiver.confirm(sequence, elapsed);
  };
  const settle = async value => {
    if (!value?.then) return value;
    let settled = false;
    const result = value.finally(() => { settled = true; });
    result.catch(() => {});
    for (let i=0; i<2000 && !settled; i++) await authority.present();
    assert(settled, 'native resource preparation did not settle');
    return result;
  };
  const apply = async value => {
    const result = await settle(value);
    await publish(result.sequence, result.elapsed);
    await authority.present();
    return result;
  };
  const command = request => apply(authority.command(request));
  try {
    const state = deserialize(initial.snapshot);
    state.day=101;state.completedNights=100;state.postgame=true;state.initialPreparation=false;
    state.tutorial.step='done';state.pauses=[];state.ledger.balance={n:'200000',d:'1'};
    authority = await nativeProductionAuthority(state, {
      attach:false, chunkKeys:cold?initial.chunkKeys.filter(key=>key!=='2,1'):initial.chunkKeys, nativeWorkerLifecycle:true,
      onTerrainChunk:(chunk, at)=>producer.stage(chunk, at), getTerrainManifest:producer.manifest,
      prepareNativeTerrainResources:producer.prepareNativeWorldResources
    });
    producer.commit(0);
    await authority.attach();
    await publish(1, state.elapsed);
    await command({kind:'setNavigationView', view:initial.navigationView});
    for (let i=0; i<26; i++) await command({kind:'advance', seconds:.05, steps:1, nightFastForward:false});
    const placement = {kind:'placeStructure', id:'village-query-source-center',
      structure:{kind:'center', x:83.00000011278749, z:2.0645394727125677e-7, yaw:0}};
    await settle(authority.authority.prepareNativeStructureCommand(placement));
    const paid = await settle(authority.structureCommand(placement));
    assert.equal(paid.value, true, paid.rejection);
    await settle(authority.authority.finishNativeStructureCommand(placement));
    await apply(paid);

    const terrain={visualTerrain:true,visualRecoveryOnly:true};
    const commandSource={culture:payload.id,x:95,z:44,payload,...terrain};
    const pristine=await command({kind:'snapshot',nativeAuthorityCheckpoint:true,...terrain});
    const draft=await command({kind:'previewVillage',...commandSource});
    assert.equal(draft.value.valid,true,draft.rejection??draft.value.reason);
    assert.equal(draft.value.cost,50000);
    assert.deepEqual(draft.value.suppress,['spatial:2:20:6','spatial:5:1:0']);
    assert.equal(draft.snapshot,pristine.snapshot);
    const id='qualify-native-postgame-village';
    const purchase={kind:'foundVillage',id,...commandSource};
    if(cold){
      const missing=await command(purchase);
      assert.equal(missing.snapshot,pristine.snapshot);
      assert.deepEqual(missing.events,[]);
      assert.equal(missing.value,null);
      assert.equal(missing.nativeWorldResources,undefined);
      assert.ok(missing.villagePlacementRegions.includes('2,1'));
      for(const key of missing.villagePlacementRegions){
        const admitted=await command({kind:'addChunk',key,...terrain});
        assert.equal(admitted.value,true,admitted.rejection);
        assert.equal(admitted.nativeWorldResources[0].kind,6);
      }
    }
    const beforePurchase=await command({kind:'snapshot',nativeAuthorityCheckpoint:true,...terrain});
    const rejected=await command(purchase);
    assert.equal(rejected.value,false);
    assert.match(rejected.rejection,/participant rejected/);
    assert.equal(rejected.snapshot,pristine.snapshot);
    assert.equal(rejected.nativeWorldResources,undefined);
    assert.deepEqual(rejected.events,[]);
    assert.deepEqual(rejected.terrainCheckpoint.nativeWorldBoundary,beforePurchase.terrainCheckpoint.nativeWorldBoundary);

    failVillage=false;
    const result=await command(purchase);
    assert.equal(result.value,true,result.rejection);
    assert.equal(result.events.length,1);
    assert.equal(result.events[0].type,'VillageFounded');
    const receipt=result.nativeWorldResources[0];
    assert.equal(receipt.kind,28);
    assert.deepEqual(receipt.nativeVillageFoundation,proposal.village);
    assert.deepEqual(receipt.worldBoundary,preparedVillagePacket.preparedWorldBoundary);
    await authority.present();
    await preparedVillagePacket.presented;
    const final=await command({kind:'snapshot',nativeAuthorityCheckpoint:true,...terrain}),
      nativeBefore=pristine.nativeAuthorityCheckpoint.spatialState,nativeAfter=final.nativeAuthorityCheckpoint.spatialState;
    assert.equal(final.nativeAuthorityCheckpoint.version,4);
    const before=deserialize(pristine.snapshot),after=deserialize(final.snapshot);
    assert.equal(after.villages.length,before.villages.length+1);
    assert.equal(after.ledger.balance.n,'149200');
    assert.equal(before.ledger.balance.n,'199200');
    assert.equal(nativeAfter.settlements.length,nativeBefore.settlements.length+1);
    assert.equal(nativeAfter.polygons.length,nativeBefore.polygons.length+8);
    assert.equal(nativeAfter.removedProps.length,nativeBefore.removedProps.length+2);
    const duplicate=await command(purchase);
    assert.equal(duplicate.value,false);
    assert.equal(duplicate.snapshot,final.snapshot);
    assert.deepEqual(duplicate.events,[]);
    assert.deepEqual([...errors,...authority.faults,...authority.errors],[]);
  } finally {
    await authority?.close();
    producer.dispose();
    receiver.dispose();
  }
});
