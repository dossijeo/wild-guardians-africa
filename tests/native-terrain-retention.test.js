import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {createSpatialWorld} from '../src/world/wild-engine/spatial-world.js';
import {createWebGpuTerrainResidency} from '../src/rendering/webgpu-terrain-residency.js';
import {createChunkPublicationCoordinator} from '../src/rendering/webgpu-chunk-publication.js';
import {createWebGpuPipelineAdmission} from '../src/rendering/webgpu-pipeline-admission.js';
import {prepareWebGpuTemporalTerrain} from '../src/rendering/webgpu-temporal-terrain.js';
import {createConfirmedTerrainSupport} from '../src/rendering/confirmed-terrain-support.js';
import {nativeFarmArrivalGraphicsFixture} from './helpers/native-farm-arrival-route-graphics.js';

const module=new WebAssembly.Module(readFileSync(new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
function payload(){const native=createSpatialWorld(module);native.generate(712,0,0,'savanna');const value=native.chunkPayload();value.instances=Array.from({length:20},()=>[]);return value;}
async function fixture(options={}){
 const {initialPayload=payload(),initialMudGeometry=null,scene=new THREE.Scene(),...residencyOptions}=options;
 const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),published=[],disposed=[],tickets=[];
 const admission={prepare(){},async prepareManyAndPublish(){throw Error('unexpected legacy admission');},async prepareTicket(object){tickets.push(object);return {valid:()=>true,validAfterAttach:()=>true};},deferRelease(_object,release){release();}};
 const coordinator=createChunkPublicationCoordinator({admission}),residency=createWebGpuTerrainResidency({scene,material,waterMaterial:material,mudMaterial:material,pipelineAdmission:admission,coordinator,onPublished:(_key,id)=>published.push(id),...residencyOptions});
 const first=residency.prepareRevision(initialPayload,1,'e',{publicationOrder:1,mudGeometry:initialMudGeometry,mudPrepared:!!initialMudGeometry}),part=first.participant();part.activate();part.attach();const result=part.finalize();result.retire();result.notify();
 const mesh=residency.get(0,0);mesh.geometry.addEventListener('dispose',()=>disposed.push(mesh.geometry));
 let props=null,failFinalize=false,order=1;
 const biome={ready:Promise.resolve(true),requestSlots:async()=>{},prepareRevision(p,revision,_metadata,opts){const group=new THREE.Group(),old=props;let attached=false,finalized=false;return {abort(){group.removeFromParent();},participant(){return {key:'0,0',epoch:'e',revision,publicationOrder:opts.publicationOrder,side:'biome',object:group,signal:new AbortController().signal,eventRoots:()=>old?[group,old]:[group],presentation:()=>({show:[group],hide:old?[old]:[]}),activate:()=>true,attach(){scene.add(group);attached=true;},rollback(){if(attached)group.removeFromParent();},finalize(){props=group;finalized=true;if(failFinalize)throw Error('props finalization failed');return {retire(){old?.removeFromParent();},notify(){}};},rollbackFinalized(){if(finalized)props=old;},cancel(){group.removeFromParent();}};}};}};
 return {scene,material,residency,coordinator,mesh,published,disposed,tickets,admission,
  fail(){failFinalize=true;},
  async prepare(p=payload(),extra={}){return prepareWebGpuTemporalTerrain([{payload:p,revision:2,sequence:2,epoch:'e'}],{scene,residency,biome,coordinator,publicationEpoch:e=>e,publicationOrder:()=>++order,validateInstances(){},suppressed:[],...extra});},
  close(){residency.dispose();coordinator.dispose();material.dispose();}};
}

test('props publication retains terrain attributes, canonical sampling and leases through final disposal',async()=>{
 const f=await fixture();try{
  const {mesh}=f,attributes={...mesh.geometry.attributes},versions=Object.fromEntries(Object.entries(mesh.geometry.attributes).map(([name,a])=>[name,a.version])),height=f.residency.canonicalSurface(0,0,mesh),next=payload();next.instances[0].push({id:'changed-prop'});
  const batch=await f.prepare(next);assert.equal(f.residency.revisionAt(0,0).revision,1);assert.equal(mesh.parent.parent,f.scene);assert.equal(batch.commit(),true);
  assert.equal(f.residency.getVisible(0,0),mesh);assert.equal(f.residency.revisionAt(0,0).revision,2);assert.equal(f.residency.matchesCheckpoint(next,{revision:2,epoch:'e'}),true);assert.equal(f.residency.canonicalSurface(0,0,mesh),height);
  for(const [name,attribute] of Object.entries(attributes)){assert.equal(mesh.geometry.attributes[name],attribute);assert.equal(attribute.version,versions[name]);}
  assert.equal(f.tickets[0],mesh.parent);assert.deepEqual(f.disposed,[]);assert.deepEqual(f.published.at(-1),{epoch:'e',revision:2,publicationOrder:2});
 }finally{f.close();}assert.deepEqual(f.disposed,[f.mesh.geometry]);
});

test('a late props finalization failure restores terrain revision without retiring its buffers',async()=>{
 const f=await fixture();try{const batch=await f.prepare();f.fail();assert.throws(()=>batch.commit(),/props finalization failed/);assert.equal(f.residency.getVisible(0,0),f.mesh);assert.equal(f.residency.revisionAt(0,0).revision,1);assert.equal(f.mesh.userData.spatialTerrainRevision,1);assert.equal(f.mesh.parent.parent,f.scene);assert.deepEqual(f.disposed,[]);assert.equal(f.published.length,1);}finally{f.close();}
});

test('cancelling prepared or blocked admission never disposes visible retained terrain',async()=>{
 for(const blocked of [false,true]){const f=await fixture();try{const controller=new AbortController();let release,started;const ready=new Promise(resolve=>started=resolve);if(blocked)f.admission.prepareTicket=async()=>{started();await new Promise(resolve=>release=resolve);return {valid:()=>true};};const preparing=f.prepare(payload(),{signal:controller.signal});if(blocked){await ready;controller.abort();release();await assert.rejects(preparing,{name:'AbortError'});}else{const batch=await preparing;controller.abort();assert.equal(batch.valid(),false);}
  assert.equal(f.residency.revisionAt(0,0).revision,1);assert.equal(f.residency.getVisible(0,0),f.mesh);assert.equal(f.mesh.parent.parent,f.scene);assert.deepEqual(f.disposed,[]);
 }finally{f.close();}}
});

test('changed terrain streams, mask, water, mud or epoch conservatively prepare a replacement',async()=>{
 for(const change of [p=>p.terrain.positions[1]++,p=>p.terrain.colors[0]+=.1,p=>p.terrain.indices[0]++,p=>p.groundMask=new Uint8Array(35*35*4),p=>p.water=new Float32Array(9),p=>p.mudInputs={changed:true}]){
  const f=await fixture();try{const next=payload();change(next);assert.equal(f.residency.prepareRetainedRevision(next,2,'e',{publicationOrder:2}),null);assert.equal(f.residency.getVisible(0,0),f.mesh);assert.deepEqual(f.disposed,[]);}finally{f.close();}
 }
 const f=await fixture();try{assert.equal(f.residency.prepareRetainedRevision(payload(),2,'other',{publicationOrder:2}),null);}finally{f.close();}
});

test('unknown custom material factories cannot reuse terrain based only on canonical data',async()=>{
 const f=await fixture({materialFactory:()=>new THREE.MeshBasicMaterial()});try{assert.equal(f.residency.prepareRetainedRevision(payload(),2,'e',{publicationOrder:2}),null);}finally{f.close();}
});

test('in-place payload change after preparation rejects commit and preserves the old surface',async()=>{
 const f=await fixture();try{const next=payload(),batch=await f.prepare(next);next.terrain.positions[1]++;assert.throws(()=>batch.commit(),/stale/);assert.equal(f.residency.revisionAt(0,0).revision,1);assert.equal(f.residency.getVisible(0,0),f.mesh);assert.deepEqual(f.disposed,[]);}finally{f.close();}
});

test('pipeline tickets accept unchanged already-attached terrain and still reject changed inputs or parent',async()=>{
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),group=new THREE.Group(),mesh=new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial());group.add(mesh);scene.add(group);
 const renderer={backend:{isWebGPUBackend:true},compileAsync:async()=>{}},admission=createWebGpuPipelineAdmission({renderer,scene,camera});
 try{const ticket=await admission.prepareTicket(group);assert.equal(ticket.valid(),true);assert.equal(ticket.validAfterAttach(),true);mesh.material.side=THREE.DoubleSide;assert.equal(ticket.validAfterAttach(),false);mesh.material.side=THREE.FrontSide;assert.equal(ticket.validAfterAttach(),true);const other=new THREE.Group();scene.add(other);other.add(group);assert.equal(ticket.validAfterAttach(),false);}finally{admission.dispose();mesh.geometry.dispose();mesh.material.dispose();}
});

test('unchanged water and recorded mud survive props publication without running the mud preparer again',async()=>{
 const first=payload();first.water=new Float32Array([0,0,0,1,0,0,0,0,1]);first.mudInputs={version:1,triangles:[1,2,3]};
 const mud=new THREE.PlaneGeometry(),f=await fixture({initialPayload:first,initialMudGeometry:mud,materialFactory:()=>new THREE.MeshBasicMaterial(),materialUsesCanonicalTerrainOnly:true});
 let mudDisposals=0;mud.addEventListener('dispose',()=>mudDisposals++);
 try{const water=f.residency.getWater(0,0),waterGeometry=water.geometry,group=f.mesh.parent,next=structuredClone(first);next.instances[0].push({id:'prop'});
  const batch=await f.prepare(next,{mudPreparer:{prepare(){throw Error('unchanged mud must not be regenerated');}}});assert.equal(batch.commit(),true);assert.equal(f.residency.getWater(0,0),water);assert.equal(water.geometry,waterGeometry);assert.equal(water.userData.spatialTerrainRevision,2);assert.equal(f.mesh.parent,group);assert.equal(group.children[2].geometry,mud);assert.equal(mudDisposals,0);
 }finally{f.close();}assert.equal(mudDisposals,1);
});

test('a changed height takes the real replacement path and retires the old geometry once',async()=>{
 const f=await fixture();try{const next=payload();next.terrain.positions[1]+=2;const batch=await f.prepare(next);assert.equal(f.residency.getVisible(0,0),f.mesh);assert.equal(batch.commit(),true);assert.notEqual(f.residency.getVisible(0,0),f.mesh);assert.equal(f.residency.surface(-24,-24),next.terrain.positions[1]);assert.deepEqual(f.disposed,[f.mesh.geometry]);}finally{f.close();}assert.equal(f.disposed.length,1);
});

test('WebGPU-promoted Uint32 indices still represent the same canonical native topology',async()=>{
 const f=await fixture();try{f.mesh.geometry.index.array=new Uint32Array(f.mesh.geometry.index.array);const index=f.mesh.geometry.index,batch=await f.prepare();assert.equal(batch.commit(),true);assert.equal(f.residency.getVisible(0,0),f.mesh);assert.equal(f.mesh.geometry.index,index);assert(index.array instanceof Uint32Array);assert.notEqual(f.residency.canonicalSurface(0,0,f.mesh),null);}finally{f.close();}
});

for(const wet of [false,true])test(`the original Farm rig transfers ${wet?'ground and water':'ground'} support only with an equivalent published terrain batch`,async()=>{
 const farm=await nativeFarmArrivalGraphicsFixture(),core=farm.session.core;
 const wetRectangle=(x0,z0,x1,z1)=>[x0,20,z0,x0,20,z1,x1,20,z0,x1,20,z0,x0,20,z1,x1,20,z1];
 let terrain,support,armed;
 try{
  assert.ok(core.selectChunk(0,0)>=0);
  const original=core.chunkPayload();original.instances=Array.from({length:20},()=>[]);
  if(wet)original.water=new Float32Array(wetRectangle(-24,-24,24,24));
  terrain=await fixture({initialPayload:original,scene:farm.scene});
  support=createConfirmedTerrainSupport({residency:terrain.residency,biome:wet?'gran-canon':'desierto'});
  const proof=support.prepareNativeFarmArrivalProposal(farm.proposal,{terrainManifest:{epoch:'e',chunks:[{cx:0,cz:0,revision:1}]}});
  assert.ok(proof?.valid());
  armed=await farm.roster.prepareNativeFarmArrivalProposal(proof,{getPickTime:farm.getPickTime});
  armed.activate();const commit=farm.commitFarm();armed.finalize(commit);farm.sync();
  const actor=farm.roster.get(farm.actor),root=actor.root,body=farm.body(1),motion=farm.registry.status().owned.filter(entry=>entry.namespace==='native-gpu-motion');
  const valid=()=>farm.roster.nativeRouteCurrent(farm.actor,commit.nativeRoute);
  const prepare=(value,latePart=null)=>terrain.prepare(value,{prepareDependents(view){
   const parts=farm.roster.prepareNativeTerrainRetention(view);
   if(latePart)parts.push(latePart);
   return parts;
  }});
  const raised=structuredClone(original);
  const interior=proof.actor.segments[Math.floor(proof.actor.segments.length/2)];
  const ix=Math.floor((interior.x0+interior.x1)/2)+24,iz=Math.floor((interior.z0+interior.z1)/2)+24;
  for(const z of [iz,iz+1])for(const x of [ix,ix+1])raised.terrain.positions[(z*49+x)*3+1]+=1;
  await assert.rejects(prepare(raised),/changes an admitted route support/);
  assert.ok(valid());
  if(wet){
   assert.equal(proof.actor.startHeight,19.9);
   const loweredWater=structuredClone(original);
   for(let i=1;i<loweredWater.water.length;i+=3)loweredWater.water[i]-=.5;
   await assert.rejects(prepare(loweredWater),/changes an admitted route support/);
   // The endpoints stay wet, but the candidate opens a dry band inside one
   // terrain piece. A check of only endpoint heights would admit it.
   const a=interior.x0,b=interior.x1;
   assert.notEqual(a,b);
   const left=Math.min(a,b)+Math.abs(b-a)*.4,right=Math.min(a,b)+Math.abs(b-a)*.6;
   const gapped=structuredClone(original);
   gapped.water=new Float32Array([...wetRectangle(-24,-24,left,24),...wetRectangle(right,-24,24,24)]);
   await assert.rejects(prepare(gapped),/changes an admitted route support/);
   assert.ok(valid());
  }

  const equivalent=structuredClone(original);equivalent.terrain.positions[1]+=2;
  if(wet){
   assert.ok(proof.actor.segments.every(part=>Math.min(part.x0,part.x1)>-23));
   equivalent.water=new Float32Array(wetRectangle(-23,-24,24,24));
   assert.notDeepEqual(equivalent.water,original.water);
  }
  // Replicate the backend's promotion during ticket compilation, after the
  // dependency has certified the unpublished mesh.
  terrain.admission.prepareTicket=async object=>{
   const mesh=object.children.find(child=>child.userData.ground);
   if(mesh)mesh.geometry.index.array=new Uint32Array(mesh.geometry.index.array);
   return {valid:()=>true,validAfterAttach:()=>true};
  };
  const aborted=await prepare(equivalent);
  assert.throws(()=>aborted.capturePresentation(()=>{
   assert.equal(terrain.mesh.parent.visible,false);assert.ok(valid());
   const restore=actor.preparePick();restore();
   throw Error('recording cancelled');
  }),/recording cancelled/);
  assert.ok(valid());assert.equal(terrain.residency.getVisible(0,0),terrain.mesh);

  const sentinel=new THREE.Group();farm.scene.add(sentinel);
  const rejected=await prepare(equivalent,{object:sentinel,signal:new AbortController().signal,valid:()=>true,
   eventRoots:()=>[sentinel],presentation:()=>({show:[],hide:[]}),activate:()=>true,attach(){},rollback(){},
   finalize(){assert.ok(valid());throw Error('late owner rejected terrain');},rollbackFinalized(){},cancel(){}});
  assert.throws(()=>rejected.commit(),/late owner rejected terrain/);
  assert.ok(valid());assert.equal(terrain.residency.getVisible(0,0),terrain.mesh);

  const accepted=await prepare(equivalent);
  accepted.capturePresentation(()=>{assert.ok(valid());assert.equal(terrain.mesh.parent.visible,false);});
  assert.strictEqual(terrain.residency.getVisible(0,0),terrain.mesh);
  assert.equal(accepted.commit(),true);
  assert.notEqual(terrain.residency.getVisible(0,0),terrain.mesh);
  assert.equal(terrain.residency.revisionAt(0,0).revision,2);
  assert.ok(valid());assert.deepEqual(farm.body(1),body);
  assert.strictEqual(farm.roster.get(farm.actor).root,root);
  assert.deepEqual(farm.registry.status().owned.filter(entry=>entry.namespace==='native-gpu-motion'),motion);
  farm.advance(.2);farm.setPickTime(farm.proposal.startTime+.2);farm.sync();
  assert.ok(valid());assert.notDeepEqual(farm.body(1),body);
  terrain.residency.getVisible(0,0).geometry.attributes.position.needsUpdate=true;
  assert.equal(valid(),false);
 }finally{armed?.cancel();support?.dispose();terrain?.close();farm.close();}
});
