import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Scene,MeshBasicMaterial} from 'three';
import {MeshStandardNodeMaterial} from 'three/webgpu';
import {deserialize} from '../src/persistence/snapshots.js';
import {createSpatialGameSession} from '../src/world/wild-engine/spatial-game-session.js';
import {createEventDrivenTaskPlanner} from '../src/world/wild-engine/spatial-intent-bridge.js';
import {createWebGpuAnimalRoster} from '../src/rendering/webgpu-animal-roster.js';
import {createWebGpuTerrainResidency} from '../src/rendering/webgpu-terrain-residency.js';
import {createConfirmedTerrainSupport} from '../src/rendering/confirmed-terrain-support.js';
import {copyNativeAnimalCropProposal} from '../src/world/native-animal-crop-resource.js';
import {actorAsset} from './helpers/actor-geometry.js';
import {ANIMAL_ACTIONS} from '../src/simulation/animal-actions-data.js';
import {prepareAnimalClips} from '../src/rendering/animal-actions.js';
import {createBakedWalkTexture} from '../src/rendering/webgpu-baked-walk.js';

for(const ids of [[5065,5066],[5062,5063]])test(`retiring crop rig ${ids[0]} preserves the other animal’s lease and picking`, async () => {
  const state=deserialize(gunzipSync(readFileSync(new URL('./fixtures/sabana712-d6-native-multi-reservation.json.gz',import.meta.url))).toString());
  const participants=ids.map(id=>state.raid.animals.find(a=>a.id==='animal-'+id));
  assert(participants.every(Boolean));
  // This fixture reduces the eight-member plan to the two rigs under test.
  // Project their entries together so the plan still identifies both bodies.
  state.raid.waves=[participants.map(a=>state.raid.waves[0][state.raid.animals.indexOf(a)])];
  state.raid.animals=participants;
  state.raid.reservations=Object.fromEntries(participants.map(a=>[a.reservation,a.id]));
  const chunks=new Map(), scene=new Scene(), material=new MeshBasicMaterial();
  const wasm=new WebAssembly.Module(readFileSync(new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
  const session=createSpatialGameSession(wasm,state,{loaded:()=>chunks,onData:row=>chunks.set(row.cx+','+row.cz,row)});
  const residency=createWebGpuTerrainResidency({scene,material,waterMaterial:material});
  const terrain=createConfirmedTerrainSupport({residency,biome:state.biome});
  const manifest={epoch:'saved-pair',chunks:[]}, owned=new Map(),retired=[];
  function bank(prefix){
   return {async get(species){
    const path='public/content/'+prefix+'/'+species+'/walking';
    if(!owned.has(path)){
     const bytes=readFileSync(path+'.bin');
     owned.set(path,createBakedWalkTexture(JSON.parse(readFileSync(path+'.json')),bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length)));
    }
    return owned.get(path);
   }};
  }
  const renderer={backend:{isWebGPUBackend:true},library:{fromMaterial:()=>new MeshStandardNodeMaterial()}};
  const pipelineAdmission={async prepare(){},async prepareTicket(){return {valid:()=>true};},deferRelease(_root,release){release();}};
  const assetBank={async acquire(species){
   assert(participants.some(animal=>animal.species===species));
   const asset=await actorAsset('public'+ANIMAL_ACTIONS.animals[species].url);
   return {model:asset.scene,clips:prepareAnimalClips(asset.animations),release(){}};
  },tick(){},dispose(){}};
  let roster;
  try{
   for(let z=-1;z<=2;z++)for(let x=1;x<=3;x++){
    if(session.core.selectChunk(x,z)<0)assert(session.core.addChunk(x,z)>=0);
    const chunk=session.core.chunkPayload();
    session.stream.onData(chunk);residency.replace(chunk,1,manifest.epoch);
    manifest.chunks.push({cx:x,cz:z,revision:1});
   }
   const w=session.core.wasm, planner=createEventDrivenTaskPlanner(session), center=Number(state.structures[0].id.split('-').at(-1));
   assert.equal(planner.resetFromState(state).restoredAnimalRoutes,2);
   for(const [i,a] of participants.entries()){
    assert.equal(w.spatial_body_upsert(i+1,a.x,a.z,a.radius,1,1),1);
    assert.equal(w.nav_animal_route_request(Number(a.id.split('-').at(-1)),i+1,center,1,a.heading,a.motionPhase),1);
   }
   roster=createWebGpuAnimalRoster({scene,state,residency,renderer,pipelineAdmission,assetBank,
    bakedWalkBank:bank('gpu-walk'),bakedRunBank:bank('gpu-animal-run'),
    onNativeCropStrikeRetired:(reference,raidId,fact)=>retired.push({reference,raidId,fact}),
    onError:error=>{throw error;},onBakedWalkError:(_species,error)=>{throw error;}});
   roster.sync();
   const references=[];
   for(const a of participants){
    const {actor,body,target,center,requestSequence,radius,x,z,phase,yaw,targetX,targetZ,centerX,centerZ}=planner.nativeAnimalCropState(a.id);
    const clock=planner.commitNativeCausalClock();
    assert(['committed','unchanged'].includes(clock.status));
    assert.equal(w.nav_animal_route_proposal_stage(actor,w.nav_intent_session(),requestSequence),1);
    assert.equal(w.nav_intent_barrier_proposal_ticket(),1);
    const [nativeSession,ticket,sequence,effectiveTime,clockSequence,kind]=new Float64Array(w.memory.buffer,w.nav_intent_barrier_proposal_ticket_ptr(),6);
    assert.equal(kind,26);
    const header=new Float64Array(w.memory.buffer,w.nav_animal_route_proposal_header_ptr(),24);
    const worldBoundary={version:1,authorityEpoch:planner.nativeCausalClock().authorityEpoch,nativeSession,ticket,effectiveTime};
    const rowCount=w.nav_animal_route_proposal_rows(nativeSession,ticket);
    const proposal=copyNativeAnimalCropProposal({version:1,kind:'native-animal-crop-route-proposal',
     reference:{version:1,kind,worldBoundary,actorId:actor,bodyId:body,targetId:target,centerId:center,sourceControlSequence:sequence,
      endTime:header[11],slot:header[20],generation:header[4],requestSequence,radius,x,z,phase,yaw,targetX,targetZ,centerX,centerZ},
     worldBoundary,startTime:effectiveTime,endTime:header[11],motionMode:'animal',motionFlags:0,radius,profile:header[5],
     rowWidth:16,rows:Float64Array.from(new Float64Array(w.memory.buffer,w.nav_animal_route_proposal_rows_ptr(),16*rowCount)),gates:[],authorizedAutonomy:false},26);
    const support=terrain.prepareAnimalCrop(proposal,{terrainManifest:manifest});assert(support?.valid());
    const signal=new AbortController().signal, part=await roster.prepareAnimalCrop(proposal,support,{signal,getPickAge:()=>.01});
    assert.equal(part.request.object,roster.get(a.id).root);
    assert(part.request.options.include.length>0);
    if(a.species==='warthog')assert.equal(part.request.options.include.length,4);
    const {reference}=proposal;
    assert.equal(w.nav_animal_route_proposal_commit_bound(nativeSession,ticket,sequence,effectiveTime,clockSequence,ticket),1);
    assert.equal(planner.beginNativeRouteExecution().status,'started');
    const attestation={version:1,reference,preparedReference:reference,assignmentSequence:sequence+1};
    part.activate();part.finalize({worldBoundary,nativeAnimalCropRouteBinding:attestation});
    const pick=roster.get(a.id).preparePick();assert.equal(typeof pick,'function');pick();
    references.push(reference);
   }
   const terrainRetention=roster.prepareCropTerrainRetention({changedKeys:new Set()});
   assert.equal(terrainRetention.length,2);terrainRetention.forEach(p=>{assert(p.valid());p.cancel();});
   const leaseBefore=roster.nativeCropLease(), uniqueBefore=roster.nativeCropReference();
   const survivor=roster.get(participants[1].id);
   if(ids[0]===5065){
    const actor=participants[0],targetId=actor.targetId,crop=state.plants.find(plant=>plant.id===targetId),rig=roster.get(actor.id);
    crop.alive=false;
    delete state.raid.reservations[actor.reservation];
    Object.assign(actor,{status:'waiting',targetId:null,reservation:null});
    roster.sync();
    assert.deepEqual(roster.nativeCropReference(ids[0]),references[0],'losing the Game row alone must not retire a rig');
    assert.deepEqual(retired,[]);
    const fact={type:'CropDestroyed',targetId,simulationTime:state.elapsed};
    state.events.push(fact);
    roster.sync();
    assert.equal(roster.get(actor.id),rig);
    assert.equal(roster.nativeCropReference(ids[0]),null);
    assert.deepEqual(retired,[{reference:references[0],raidId:state.raid.id,fact}]);
    assert.deepEqual(roster.nativeCropReference(ids[1]),references[1]);
   }
   state.raid.animals=participants.slice(1);
   delete state.raid.reservations[participants[0].reservation];
   roster.sync();
   assert.equal(roster.get(participants[0].id),null);
   assert.equal(roster.get(participants[1].id),survivor);
   assert.equal(roster.hasNativeCropOwner(),true,'Removing one rig must not release the remaining actor’s native ownership');
   assert.equal(uniqueBefore,null);
   assert.deepEqual(leaseBefore,{
    start:Math.max(...references.map(r=>r.worldBoundary.effectiveTime)),
    end:Math.max(...references.map(r=>r.endTime)),
   });
   assert.deepEqual(roster.nativeCropReference(),references[1]);
   assert.deepEqual(roster.nativeCropLease(),{start:references[1].worldBoundary.effectiveTime,end:references[1].endTime});
   const pick=survivor.preparePick();assert.equal(typeof pick,'function');pick();
   state.raid.animals=[];
   delete state.raid.reservations[participants[1].reservation];
   roster.sync();assert.equal(roster.hasNativeCropOwner(),false);
   assert.equal(roster.nativeCropLease(),null);
  }finally{
   roster?.dispose();for(const value of owned.values())value.dispose();
   terrain.dispose();residency.dispose();material.dispose();session.dispose();
  }
});
