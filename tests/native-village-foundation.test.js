import {createRiverGroundDerivation} from '../src/rendering/river-ground-derivation.js';
import {createRiverYardSites,riverYardIslands} from '../src/rendering/river-yard-islands.js';
import {riverBankMask} from '../src/rendering/river-bank-mask.js';
import {createSpatialTerrainView} from '../src/world/wild-engine/spatial-terrain-view.js';
import {regionalGroundRecipe,riverGroundRecipe} from '../src/world/river-ground-recipe.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setImmediate as yieldTask} from 'node:timers/promises';
import {MessageChannel} from 'node:worker_threads';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {prepareFreshWorkerBootstrapFromOptions} from '../src/simulation/fresh-worker-bootstrap.js';
import {createTerrainPublication} from '../src/simulation/terrain-publication.js';
import {createConfirmedTerrainReceiver} from '../src/rendering/confirmed-terrain-receiver.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {preparedWorldDraw} from './helpers/remote-webgpu-fixture.js';
import {createSpatialGameSession} from '../src/world/wild-engine/spatial-game-session.js';
import {applySpatialState} from '../src/world/wild-engine/spatial-state.js';
import {createSpatialWorld} from '../src/world/wild-engine/spatial-world.js';
import {usesWadingWorkerTerrain} from '../src/world/wild-engine/spatial-movement-profiles.js';
import {NATIVE_ROUTE_PRESENTATION_WIDTH} from '../src/world/native-route-presentation.js';
import {createSpatialCampaignOpening} from '../tools/experiments/spatial-campaign-opening.mjs';

const load = path => readFileSync(new URL(path, import.meta.url));
const module=new WebAssembly.Module(readFileSync(process.env.QA_BARRIER_WASM??new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));

for(const {biome,cold,site,missingKey,moving,seed=712,wadingBounds,competitiveFrontier} of [
  {biome:'desierto',cold:false,site:[95,44]},
  {biome:'desierto',cold:true,site:[95,44],missingKey:'2,1'},
  {biome:'sabana',cold:false,site:[138,-66]},
  {biome:'sabana',cold:false,site:[138,-66],moving:true},
  {biome:'volcanes',cold:false,site:[53,30],moving:true},
  {biome:'gran-rio',cold:false,site:[43,-20],moving:true},
  {biome:'gran-canon',cold:false,site:[-121,131],moving:true,wadingBounds:[-216,24,120,216]},
  {biome:'gran-canon',cold:false,site:[-94,164],moving:true,wadingBounds:[-216,24,120,312],competitiveFrontier:true},
  {biome:'manglares',cold:false,site:[34,-4],moving:true,seed:123,wadingBounds:[-24,-72,168,72]},
])test(`a paid native village uses the retained batch in ${biome} from ${cold?'cold':'resident'} terrain${moving?' during Farm arrival':''}${competitiveFrontier?' with a noncompetitive frontier':''}`, async t => {
  const payload = JSON.parse(load('../public/content/villages.json')).find(row => row.id === 'mapungubwe');
  const session = 'village-preview-residency';
  const wading=usesWadingWorkerTerrain(biome),inland=biome==='volcanes'||biome==='gran-rio';
  let initial;
  if(wading){
    const opening=await createSpatialCampaignOpening({seed,biome,culture:payload.id,slotId:session,
      ...(biome==='manglares'?{mangroveNetwork:true,mangroveSettlementVersion:2}:{})});
    try{
      const {state,nav,session}=opening,{x,z}=state.villages[0].entry;
      const bounds=wadingBounds;
      nav.setActiveBounds(bounds);
      initial={snapshot:serialize(state),chunkKeys:session.core.captureResidentChunks().keys,
        navigationView:{bounds,eye:{x:x+4,z:z+10},target:{x,z}}};
    }finally{await opening.dispose();}
  }else ({initial}=await prepareFreshWorkerBootstrapFromOptions(module,
    {seed, biome, culture:payload.id, slotId:session}, payload));
  const residents=competitiveFrontier?Array.from({length:42},(_,i)=>`${i%7-4},${Math.floor(i/7)+1}`):
    biome==='sabana'||inland?Array.from({length:49},(_,i)=>`${i%7-(inland?1:0)},${Math.floor(i/7)-3}`):initial.chunkKeys;
  const {port1, port2} = new MessageChannel();
  const producer = createTerrainPublication({port:port1, session, epoch:session, retainRevisions:true});
  const errors = [],liveTerrain=new Map();
  let authority, failVillage=true, proposal, preparedVillagePacket, farmBinding;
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
      attach:false, chunkKeys:cold?residents.filter(key=>key!==missingKey):residents, nativeWorkerLifecycle:true,
      onTerrainChunk:(chunk, at)=>{liveTerrain.set(`${chunk.cx},${chunk.cz}`,chunk);producer.stage(chunk, at);}, getTerrainManifest:producer.manifest,
      prepareNativeTerrainResources:producer.prepareNativeWorldResources,
      onCommit(record,data){if(record.kind==='farm-arrival')farmBinding=data.nativeFarmArrivalBinding;}
    });
    producer.commit(0);
    await authority.attach();
    await publish(1, state.elapsed);
    const bounds=inland?[-72,-168,264,168]:biome==='sabana'?[-24,-120,300,168]:initial.navigationView.bounds;
    await command({kind:'setNavigationView',view:{...initial.navigationView,bounds}});
    for (let i=0; i<26; i++) await command({kind:'advance', seconds:.05, steps:1, nightFastForward:false});
    if(!wading){
      const placement = {kind:'placeStructure', id:'village-query-source-center',
        structure:{kind:'center', x:83.00000011278749, z:2.0645394727125677e-7, yaw:0}};
      await settle(authority.authority.prepareNativeStructureCommand(placement));
      const paid = await settle(authority.structureCommand(placement));
      assert.equal(paid.value, true, paid.rejection);
      await settle(authority.authority.finishNativeStructureCommand(placement));
      await apply(paid);
    }

    const terrain={visualTerrain:true,visualRecoveryOnly:true};
    const advance=()=>command({kind:'advance',seconds:.05,steps:1,nightFastForward:false,...terrain});
    if(moving){
      await command({kind:'pause',reason:'hiring'});
      const hired=await command({kind:'hire',id:'village-farm-hire',selection:{olderFemale:1}});
      assert.ok(hired.events.some(event=>event.type==='HiringConfirmed'),hired.rejection);
      for(let i=0;i<20&&!farmBinding;i++)await advance();
      assert.ok(farmBinding,'Farm has acquired its first route');
      for(let i=0;i<4;i++)await advance();
    }
    const commandSource={culture:payload.id,x:site[0],z:site[1],payload,...terrain};
    const pristine=await command({kind:'snapshot',nativeAuthorityCheckpoint:true,...terrain});
    const draft=await command({kind:'previewVillage',...commandSource});
    assert.equal(draft.value.valid,true,draft.rejection??draft.value.reason);
    assert.equal(draft.value.cost,50000);
    if(biome==='desierto')assert.deepEqual(draft.value.suppress,['spatial:2:20:6','spatial:5:1:0']);
    else if(biome==='sabana')assert.equal(draft.value.suppress.length,41);
    assert.equal(draft.snapshot,pristine.snapshot);
    const id='qualify-native-postgame-village';
    const purchase={kind:'foundVillage',id,...commandSource};
    if(cold){
      const missing=await command(purchase);
      assert.equal(missing.snapshot,pristine.snapshot);
      assert.deepEqual(missing.events,[]);
      assert.equal(missing.value,null);
      assert.equal(missing.nativeWorldResources,undefined);
      assert.ok(missing.villagePlacementRegions.includes(missingKey));
      for(const key of missing.villagePlacementRegions){
        const admitted=await command({kind:'addChunk',key,...terrain});
        assert.equal(admitted.value,true,admitted.rejection);
        assert.equal(admitted.nativeWorldResources[0].kind,6);
      }
    }
    const beforePurchase=await command({kind:'snapshot',nativeAuthorityCheckpoint:true,...terrain});
    const priorDraw=authority.host.inspect().nativeRouteFrame;
    const priorTerrain=wading?new Map(liveTerrain):null;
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
    if(competitiveFrontier){
      assert.deepEqual(after.villages.at(-1).entry,{x:-94,z:164});
      assert.equal(after.structures[0].villageId,before.villages[0].id);
    }
    assert.equal(BigInt(before.ledger.balance.n)-BigInt(after.ledger.balance.n),50000n);
    if(!moving)assert.equal(before.ledger.balance.n,'199200');
    assert.equal(nativeAfter.settlements.length,nativeBefore.settlements.length+(wading?8:1));
    assert.equal(nativeAfter.polygons.length,nativeBefore.polygons.length+8);
    assert.equal(nativeAfter.removedProps.length,nativeBefore.removedProps.length+draft.value.suppress.length);
    if(biome==='gran-rio'){
      const chunks=v=>new Map(v.terrainCheckpoint.chunks.map(c=>[c.cx+','+c.cz,c]));
      const initial=chunks(beforePurchase),failed=chunks(rejected),published=chunks(final);
      let changed=0;
      for(const {payload} of proposal.messages){
        const {cx,cz}=payload,key=cx+','+cz;
        const before=riverGroundRecipe(nativeBefore,cx,cz),after=riverGroundRecipe(nativeAfter,cx,cz);
        assert.deepEqual(initial.get(key).riverGround,before);
        assert.deepEqual(failed.get(key).riverGround,before);
        assert.deepEqual(payload.riverGround,after);
        assert.deepEqual(published.get(key).riverGround,after);
        if(after.settlements.length>before.settlements.length)changed++;
      }
      assert.ok(changed,'new village must alter the prepared ground source');
    }
    if(biome!=='desierto'){
      const canonical=createSpatialGameSession(module,after,{nativeBootstrap:final.nativeAuthorityCheckpoint,loaded:()=>new Map(),onData(){}});
      try{
        for(const key of final.nativeAuthorityCheckpoint.chunkKeys){
          const [cx,cz]=key.split(',').map(Number);
          if(canonical.core.selectChunk(cx,cz)<0)canonical.core.addChunk(cx,cz);
        }
        let waterRegions=0;
        for(const {cx,cz} of receipt.chunks){
          assert.ok(canonical.core.selectChunk(cx,cz)>=0);
          const expected=canonical.core.chunkPayload();
          if(biome==='gran-rio')expected.riverGround=riverGroundRecipe(canonical.core.terrainState(),cx,cz);
          if(biome==='sabana'&&expected.water?.length)expected.savannaWater=regionalGroundRecipe(canonical.core.terrainState(),cx,cz,'savanna');
          if(biome==='volcanes'&&expected.water?.length)expected.volcanicWater=regionalGroundRecipe(canonical.core.terrainState(),cx,cz,'volcanoes');
          if(biome==='gran-canon'&&expected.water?.length)expected.canyonWater=regionalGroundRecipe(canonical.core.terrainState(),cx,cz,'canyons');
          const {terrainRevision,...live}=liveTerrain.get(`${cx},${cz}`);
          assert.deepEqual(live,expected,`prepared chunk ${cx},${cz} differs from canonical rebuild`);
          if(expected.water?.length)waterRegions++;
        }
        if(!inland)assert(waterRegions>0,'the acquired batch must include its real water surfaces');
      }finally{canonical.dispose();}
    }
    const duplicate=await command(purchase);
    assert.equal(duplicate.value,false);
    assert.equal(duplicate.snapshot,final.snapshot);
    assert.deepEqual(duplicate.events,[]);
    if(moving){
      const farmReference=farmBinding.reference;
      const binding=frame=>frame?.bindings.find(row=>row.nativeFarmArrival?.actorId===farmReference.actorId);
      const acquiredDraw=authority.host.inspect().nativeRouteFrame;
      assert.equal(acquiredDraw.worldBoundary.ticket,receipt.worldBoundary.ticket);
      assert.deepEqual(binding(acquiredDraw)?.nativeFarmArrival,binding(priorDraw)?.nativeFarmArrival);
      assert.equal(binding(acquiredDraw)?.executionEpoch,farmReference.worldBoundary.effectiveTime);
      assert.ok(binding(acquiredDraw).relativeTime>0);
      assert.deepEqual(after.workers[0],before.workers[0]);
      const advanced=deserialize((await advance()).snapshot).workers[0];
      assert.equal(advanced.nativeRouteAdmission,'native-farm-arrival');
      assert.equal(advanced.id,after.workers[0].id);
      if(wading)assert.notDeepEqual([advanced.x,advanced.z],[after.workers[0].x,after.workers[0].z]);
      else assert.ok(advanced.x>after.workers[0].x);
      assert.ok(advanced.walkPhase>after.workers[0].walkPhase);
      assert.equal(authority.records.filter(record=>record.kind==='farm-arrival').length,1);

      if(wading){
        const {rows}=authority.records.find(record=>record.kind==='farm-arrival').resources;
        const farmChunks=new Set();
        for(let i=0;i<rows.length;i+=NATIVE_ROUTE_PRESENTATION_WIDTH)
          farmChunks.add(`${Math.floor((rows[i+1]+24)/48)},${Math.floor((rows[i+2]+24)/48)}`);
        const acquiredChunks=receipt.chunks.map(({cx,cz})=>`${cx},${cz}`);
        const common=acquiredChunks.filter(key=>farmChunks.has(key));
        assert.ok(common.length>0,'the purchase replaced resident regions used by Farm');
        const changedWater=acquiredChunks.filter(key=>{
          const a=priorTerrain.get(key)?.water,b=liveTerrain.get(key)?.water;
          return a?.length!==b?.length||a?.some((value,index)=>value!==b[index]);
        });
        if(biome==='manglares')assert.ok(changedWater.includes('0,0'),'the purchase changes the actual estuary mesh');
        assert.equal(changedWater.some(key=>farmChunks.has(key)),false);
        t.diagnostic(JSON.stringify({biome,seed,site,farmChunks:[...farmChunks],common,changedWater}));
      }
      if(inland||wading){
        let arrived=advanced;
        const steps=wading?Math.ceil((farmReference.endTime-final.elapsed)/.5)+15:85;
        for(let i=0;i<steps&&arrived.nativeRouteAdmission!=='native-idle';i++){
          const next=await command({kind:'advance',seconds:.5,steps:1,nightFastForward:false,...terrain});
          arrived=deserialize(next.snapshot).workers[0];
        }
        assert.equal(arrived.nativeRouteAdmission,'native-idle');
        assert.equal(arrived.id,after.workers[0].id);
        assert.equal(arrived.centerId,after.workers[0].centerId);
      }

      const disk=prepareWorkerCheckpoint(final,{slotId:after.slotId,policy:{nativeAuthority:true},savedAt:0});
      assert.ok(disk.saved);
      assert.deepEqual(disk.state.ledger,after.ledger);
      const options=savedNativeAuthorityOptions(serialize(disk.state));
      let restoredBinding,release;
      const hold=new Promise(resolve=>{release=resolve;});
      const restored=await nativeProductionAuthority(disk.state,{...options,onReady(record){
        if(record.kind==='farm-arrival')return hold;
      },onCommit(record,data){
        if(record.kind==='farm-arrival')restoredBinding=data.nativeFarmArrivalBinding;
      }});
      try{
        restored.authority.verifyNativeBootstrap(options.nativeBootstrap);
        await untilProduction(restored,()=>restored.records.some(record=>record.kind==='farm-arrival'&&record.packet));
        const held=restored.snapshot().workers[0],saved=after.workers[0];
        for(const field of ['x','z','heading','runPhase','walkPhase','carryPhase','runRemaining'])
          assert.equal(held[field],saved[field],field);
        assert.equal(held.nativeRouteAdmission,'pending-farm-arrival-resources');
        assert.equal(restoredBinding,undefined);
        release();
        await untilProduction(restored,()=>restoredBinding);
        assert.notEqual(restoredBinding.reference.worldBoundary.authorityEpoch,farmReference.worldBoundary.authorityEpoch);
        const continued=restored.advance().workers[0];
        assert.equal(continued.id,saved.id);
        if(wading)assert.notDeepEqual([continued.x,continued.z],[saved.x,saved.z]);
        else assert.ok(continued.x>saved.x, `Restored worker at ${continued.x}, cutoff at ${saved.x}`);
        assert.ok(continued.walkPhase>saved.walkPhase);
        if(wading)assert.ok(Math.abs(continued.heading-saved.heading)<1e-12);
        else assert.equal(continued.heading,saved.heading);
        assert.deepEqual([...restored.errors,...restored.faults],[]);
      }finally{release();await restored.close();}
    }
    assert.deepEqual([...errors,...authority.faults,...authority.errors],[]);
  } finally {
    await authority?.close();
    producer.dispose();
    receiver.dispose();
  }
});

function stageFoundation(w,site,polygon){
  const values=[...site,...polygon];
  new Float32Array(w.memory.buffer,w.spatial_world_proposal_float_ptr(values.length),values.length).set(values);
  new Int32Array(w.memory.buffer,w.spatial_world_proposal_int_ptr(2),2).set([1,polygon.length/2]);
  return w.spatial_world_proposal_stage_resources(28,1,values.length,2);
}

function worldProposal(core){
  const w=core.wasm;
  assert.equal(w.nav_intent_barrier_proposal_ticket(),1);
  const args=Array.from(new Float64Array(w.memory.buffer,w.nav_intent_barrier_proposal_ticket_ptr(),5));
  const identity={nativeSession:args[0],ticket:args[1],effectiveTime:args[3]};
  return {args,identity,proposal:core.captureNativeWorldProposalResources(identity)};
}

for(const biome of ['sabana','gran-rio','volcanes'])test(`a native ${biome} foundation commits an actual cross-chunk pond change from the prepared bytes`,()=>{
  const core=createSpatialWorld(module),w=core.wasm;
  core.generate(17,0,0,biome);
  const pond=core.props().find(p=>p.slot===19&&p.x+p.radius>24);
  assert(pond,'expected the cross-chunk pond');
  core.addChunk(1,0);
  core.buildNavigationProfile(0,1.1,false);core.buildNavigationProfile(1,.28,true);
  const before=core.captureResidentChunks().keys.map(key=>{
    const [cx,cz]=key.split(',').map(Number);core.selectChunk(cx,cz);return core.chunkPayload();
  });
  assert(before.every(chunk=>chunk.water?.some((y,i)=>i%3===1&&Math.abs(y-pond.y)<.001)));
  const derive=biome==='gran-rio'?createRiverGroundDerivation(createSpatialWorld(module)):null;
  function verifyRiverMask(chunk,projected){
    const {cx,cz,groundMask}=chunk,bounds={minX:cx*48-24,minZ:cz*48-24};
    const field=createSpatialTerrainView(core),sites=createRiverYardSites(field,{snapshot:core.terrainState})();
    const reference=riverBankMask(riverYardIslands(groundMask,bounds,field,sites),field,bounds);
    assert.deepEqual(projected,reference);
  }
  if(derive)for(const chunk of before)verifyRiverMask(chunk,derive({...chunk,riverGround:riverGroundRecipe(core.terrainState(),chunk.cx,chunk.cz)}));

  assert.notEqual(core.fluidLevelAnywhere(pond.x,pond.z),0);
  w.nav_intent_reset();assert.equal(w.nav_intent_set_time(10),1);assert.ok(w.nav_intent_clock_commit(1,1)>0);
  const {x,z}=pond;
  assert.equal(stageFoundation(w,[x+12,z,2,2,6],[x+11,z-1,x+13,z-1,x+13,z+1,x+11,z+1]),1);
  const {args,identity,proposal}=worldProposal(core);
  assert.notEqual(core.fluidLevelAnywhere(pond.x,pond.z),0,'READY leaves the resident pond intact');
  assert.equal(proposal.chunks.length,2);
  assert(proposal.chunks.every(chunk=>!chunk.water?.some((y,i)=>i%3===1&&Math.abs(y-pond.y)<.001)));
  const future={...core.terrainState(),settlements:[...core.terrainState().settlements,{x:Math.fround(x+12),z:Math.fround(z),hx:2,hz:2}]};
  const proposedMasks=derive&&proposal.chunks.map(chunk=>derive({...chunk,riverGround:riverGroundRecipe(future,chunk.cx,chunk.cz)}));
  assert.equal(w.spatial_world_proposal_commit(...args),1);
  assert.deepEqual(core.captureNativeWorldResources(identity).chunks,proposal.chunks);
  assert.equal(core.fluidLevelAnywhere(pond.x,pond.z),0);
  if(derive)proposal.chunks.forEach((chunk,i)=>verifyRiverMask(chunk,proposedMasks[i]));
  const rebuilt=createSpatialWorld(module);
  rebuilt.restoreState(core.snapshot(),0,0);rebuilt.addChunk(1,0);
  rebuilt.buildNavigationProfile(0,1.1,false);rebuilt.buildNavigationProfile(1,.28,true);
  for(const profile of [0,1]){
    core.wasm.spatial_select_nav_profile_index(profile);rebuilt.wasm.spatial_select_nav_profile_index(profile);
    for(let row=-24;row<24;row++)for(let column=-24;column<71;column++){
      assert.equal(core.walkable(column,row),rebuilt.walkable(column,row),`water/terrain cell ${profile}:${column},${row}`);
      assert.equal(core.edge(column,row,column+1,row),rebuilt.edge(column,row,column+1,row),`water/terrain edge ${profile}:${column},${row}`);
    }
  }
});

for(const {biome,options} of [
  {biome:'manglares',options:{}},
  {biome:'manglares',options:{mangroveChannels:true}},
  {biome:'manglares',options:{mangroveNetwork:true}},
  {biome:'gran-canon',options:{}},
  {biome:'gran-canon',options:{canyonOpenRight:true}},
])test(`a native foundation preserves the canonical water recipe in ${biome}/${Object.keys(options)[0]??'original'}`,()=>{
  const core=createSpatialWorld(module),w=core.wasm,canyon=biome==='gran-canon';
  core.generate(712,0,0,biome,options);
  core.addChunk(-1,0);core.addChunk(1,0);
  core.buildNavigationProfile(0,1.1,false);core.buildNavigationProfile(1,.28,true);
  const wet=Array.from({length:41*33},(_,i)=>({x:i%41-20,z:Math.floor(i/41)-16}))
    .find(({x,z})=>core.fluidLevelAnywhere(x,z)>0);
  assert.ok(wet,'expected a sample in the wetland or river');
  const {x,z}=wet,level=core.fluidLevelAnywhere(x,z),height=core.surfaceAnywhere(x,z);
  const prior=core.snapshot();
  w.nav_intent_reset();assert.equal(w.nav_intent_set_time(10),1);assert.ok(w.nav_intent_clock_commit(1,1)>0);
  const site=[x,z,2,2,1],polygon=[x+1,z+1,x+2,z+1,x+2,z+2,x+1,z+2];
  assert.equal(stageFoundation(w,site,polygon),1);
  const cancelled=worldProposal(core);
  assert.equal(w.nav_intent_barrier_proposal_cancel(cancelled.args[0],cancelled.args[1]),1);
  assert.deepEqual(core.snapshot(),prior);
  assert.equal(core.fluidLevelAnywhere(x,z),level);
  assert.equal(stageFoundation(w,site,polygon),1);
  const {args,identity,proposal}=worldProposal(core);
  assert.equal(core.fluidLevelAnywhere(x,z),level);
  assert.equal(w.spatial_world_proposal_commit(...args),1);
  assert.equal(core.surfaceAnywhere(x,z),height);
  assert.equal(core.fluidLevelAnywhere(x,z),canyon?level:0);
  assert.deepEqual(core.captureNativeWorldResources(identity).chunks,proposal.chunks);
  const rebuilt=createSpatialWorld(module);
  rebuilt.generate(712,0,0,biome,options);
  applySpatialState(rebuilt.wasm,core.snapshot());
  rebuilt.addChunk(-1,0);rebuilt.addChunk(1,0);
  rebuilt.buildNavigationProfile(0,1.1,false);rebuilt.buildNavigationProfile(1,.28,true);
  for(const {cx,cz} of proposal.chunks){
    core.selectChunk(cx,cz);rebuilt.selectChunk(cx,cz);
    assert.deepEqual(core.chunkPayload(),rebuilt.chunkPayload());
  }
  for(const profile of [0,1]){
    w.spatial_select_nav_profile_index(profile);rebuilt.wasm.spatial_select_nav_profile_index(profile);
    for(let row=z-5;row<=z+5;row++)for(let column=x-5;column<=x+5;column++){
      assert.equal(core.walkable(column,row),rebuilt.walkable(column,row));
      assert.equal(core.edge(column,row,column+1,row),rebuilt.edge(column,row,column+1,row));
    }
  }
});
