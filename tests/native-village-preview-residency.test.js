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

test('a cold village draft preserves the committed native world until explicit residency', async () => {
  const module = new WebAssembly.Module(load('../src/world/wild-engine/spatial-savanna.wasm'));
  const payload = JSON.parse(load('../public/content/villages.json')).find(row => row.id === 'mapungubwe');
  const session = 'village-preview-residency';
  const {initial} = await prepareFreshWorkerBootstrapFromOptions(module,
    {seed:712, biome:'desierto', culture:payload.id, slotId:session}, payload);
  const {port1, port2} = new MessageChannel();
  const producer = createTerrainPublication({port:port1, session, epoch:session, retainRevisions:true});
  const errors = [];
  let authority;
  const receiver = createConfirmedTerrainReceiver({
    port:port2, session, confirmedElapsed:0, retainRevisions:true, autoBootstrap:true,
    residency:{replace(){}, remove(){}}, validateRevision(){}, onError:error=>errors.push(error),
    prepareGraphicalBatch:()=>({valid:()=>true, commit:()=>true, abort(){}}),
    async prepareGraphicalProposal(_messages, options){
      const boundary = options.proposedWorldBoundary;
      const at = boundary.effectiveTime;
      const packet = await preparedWorldDraw({...authority,
        clock:{...authority.clock, elapsed:at, safeUntil:at, paused:true, segments:[]}}, boundary, 0, options.signal);
      packet.presented.catch(() => {});
      return {canonicalPropsUnmasked:true, preparedWorldBoundary:packet.preparedWorldBoundary,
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
    authority = await nativeProductionAuthority(state, {
      attach:false, chunkKeys:initial.chunkKeys, nativeWorkerLifecycle:true,
      onTerrainChunk:(chunk, at)=>producer.stage(chunk, at), getTerrainManifest:producer.manifest,
      prepareNativeTerrainResources:producer.prepareNativeWorldResources
    });
    producer.commit(0);
    await authority.attach();
    await publish(1, state.elapsed);
    await command({kind:'setNavigationView', view:initial.navigationView});
    const intro = await command({kind:'tutorialStart', seen:[]});
    const {id:messageId, variant=null} = intro.value.presentation;
    await command({kind:'tutorialCommand', action:'dismiss', automatic:false, messageId, variant});
    for (let i=0; i<26; i++) await command({kind:'advance', seconds:.05, steps:1, nightFastForward:false});
    const placement = {kind:'placeStructure', id:'village-query-source-center',
      structure:{kind:'center', x:83.00000011278749, z:2.0645394727125677e-7, yaw:0}};
    await settle(authority.authority.prepareNativeStructureCommand(placement));
    const paid = await settle(authority.structureCommand(placement));
    assert.equal(paid.value, true, paid.rejection);
    await settle(authority.authority.finishNativeStructureCommand(placement));
    await apply(paid);

    const terrain = {visualTerrain:true, visualRecoveryOnly:true};
    const preview = {kind:'previewVillage', culture:payload.id, x:233.25, z:36, payload, ...terrain};
    const snapshot = {kind:'snapshot', nativeAuthorityCheckpoint:true, ...terrain};
    const stable = await command(snapshot);
    const before = stable.terrainCheckpoint.nativeWorldBoundary;
    const manifest = producer.manifest();
    assert(before.ticket > 0);
    assert(!manifest.chunks.some(chunk=>chunk.cx===5 && chunk.cz===1));
    const cold = await command(preview);
    assert.equal(cold.rejection, undefined);
    assert(cold.value.buildings.length > 0);
    assert.equal(cold.snapshot, stable.snapshot);
    assert.deepEqual(cold.events, []);
    assert.equal(cold.commandLoadedChunks, undefined);
    assert.equal(cold.nativeWorldResources, undefined);
    assert.deepEqual(cold.terrainCheckpoint.nativeWorldBoundary, before);
    assert.deepEqual(producer.manifest(), manifest);
    const afterPreview = await command(snapshot);
    assert.deepEqual(afterPreview.nativeAuthorityCheckpoint, stable.nativeAuthorityCheckpoint);

    const addition = await command({kind:'addChunk', key:'5,1', ...terrain});
    assert.equal(addition.value, true, addition.rejection);
    assert.equal(addition.nativeWorldResources[0].kind, 6);
    const warm = await command(preview);
    assert.equal(warm.rejection, undefined);
    assert.deepEqual(warm.value, cold.value);
    assert.equal(warm.snapshot, cold.snapshot);
    assert.deepEqual(warm.terrainCheckpoint.nativeWorldBoundary, addition.nativeWorldResources[0].worldBoundary);
    assert.deepEqual([...errors, ...authority.faults, ...authority.errors], []);
  } finally {
    await authority?.close();
    producer.dispose();
    receiver.dispose();
  }
});
