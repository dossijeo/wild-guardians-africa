import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createSpatialGameSession} from '../src/world/wild-engine/spatial-game-session.js';
import {createWebGpuTerrainResidency} from '../src/rendering/webgpu-terrain-residency.js';
import {createActorTerrainSampler} from '../src/rendering/webgpu-actor-terrain.js';
import {createConfirmedTerrainSupport} from '../src/rendering/confirmed-terrain-support.js';
import {createConfirmedMotionFeed} from '../src/rendering/confirmed-motion-feed.js';
import {prepareAnimalCropGpuTable} from '../src/rendering/native-route-gpu-table.js';
import {nativeAnimalMotionAges} from '../src/world/native-presentation-samples.js';
import {nativeMotionPresentationMatches} from '../src/world/native-motion-presentation-match.js';

function chunk(cx=0,cz=0){const positions=new Float32Array(49*49*3),colors=new Float32Array(positions.length),indices=new Uint16Array(48*48*6);for(let z=0;z<49;z++)for(let x=0;x<49;x++){const i=(z*49+x)*3;positions.set([x-24,Math.sin((x+cx*48)*.4)*Math.cos((z+cz*48)*.3)*2,z-24],i);}for(let z=0;z<48;z++)for(let x=0;x<48;x++){const a=z*49+x,k=(z*48+x)*6;indices.set([a,a+49,a+1,a+1,a+49,a+50],k);}return {authority:'spatial-wasm',cx,cz,terrain:{positions,colors,indices}};}
function preview(x0=.2,z0=.1,x1=2.7,z1=1.7){return {sequence:1,start:0,end:2,safeForAutonomousPlayback:false,reasons:['visual-time-and-support-unverified'],trace:{start:0,end:2,terrainManifest:{epoch:'e',chunks:[{cx:0,cz:0,revision:1}]},actors:[{actorId:'a',continuous:true,timed:true,start:{at:0,x:x0,z:z0},end:{at:2,x:x1,z:z1},segments:[{t0:.25,t1:1.75,x0,z0,x1,z1}]}]}};}
function setup(options={}){const scene=new THREE.Scene(),material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),residency=createWebGpuTerrainResidency({scene,material});residency.replace(chunk(),1,'e');const support=createConfirmedTerrainSupport({residency,...options});return {scene,material,residency,support,close(){support.dispose();residency.dispose();material.dispose();}};}

for(const {startTime,endTime,far,near=[2.299999952316284,-3.122849275568831e-16],tile=null} of [
 {startTime:72.05000000000224,endTime:74.01880668983479,far:[3.7712690830230713,2.5606281757354736]},
 {startTime:131.79999999999993,endTime:133.67803335544738,far:[5.069764137268066,.5139817595481873]},
 {startTime:3664.607999997592,endTime:3673.838823648457,near:[85.1,-21.1],far:[77.60531616210938,-9.457493782043457],
  tile:[[85,-22,7.409917831420898],[85,-21,7.350892066955566],[86,-22,7.402607440948486],[86,-21,7.345178604125977]]},
])test(`native crop routes retain exact endpoints when an edge cut rounds to ${startTime}`,()=>{
 const f=setup();
 const worldBoundary={version:1,authorityEpoch:'test',nativeSession:1,ticket:55,effectiveTime:startTime};
 const cx=tile?2:0,terrainManifest={epoch:'e',chunks:[{cx,cz:0,revision:1}]};
 if(tile){
  const ground=chunk(cx);
  for(const [x,z,height] of tile)ground.terrain.positions[((z+24)*49+x-(cx*48-24))*3+1]=height;
  f.residency.replace(ground,1,'e');
 }
 function offer(start,end,arrival=endTime){
  const [x,z]=start,distance=Math.hypot(end[0]-x,end[1]-z),radius=1.1;
  const reference={version:1,kind:26,worldBoundary,endTime:arrival,sourceControlSequence:52,actorId:68,bodyId:6,
   targetId:43,centerId:2,requestSequence:49,slot:8,generation:107,radius,x,z,phase:0,yaw:0,
   targetX:8,targetZ:2,centerX:-12,centerZ:0};
  return {version:1,kind:'native-animal-crop-route-proposal',worldBoundary,reference,startTime,endTime:arrival,
   rowWidth:16,motionMode:'animal',motionFlags:0,radius,profile:0,authorizedAutonomy:false,gates:[],
   rows:Float64Array.of(startTime,...start,0,0,0,0,0,0,0,0,0,0,0,0,1.5,
    arrival,...end,distance,distance/1.5,0,1,1,0,0,0,0,distance,0,0,0)};
 }
 try{
  for(const [start,end] of [[near,far],[far,near]]){
   const proposal=offer(start,end),proof=f.support.prepareAnimalCrop(proposal,{terrainManifest});
   assert.ok(proof?.valid());
   const pieces=proof.actor.segments;
   assert.deepEqual([pieces[0].x0,pieces[0].z0],[...start]);
   assert.deepEqual([pieces.at(-1).x1,pieces.at(-1).z1],[...end]);
   assert.equal(pieces[0].t0,startTime);
   assert.equal(pieces.at(-1).t1,endTime);
   for(const [i,p] of pieces.entries()){
    assert.ok(p.t0<p.t1);
    if(i)assert.deepEqual([p.t0,p.x0,p.z0],[pieces[i-1].t1,pieces[i-1].x1,pieces[i-1].z1]);
    assert.ok(Math.abs(f.residency.surface((p.x0+p.x1)/2,(p.z0+p.z1)/2)-(p.y0+p.y1)/2)<1e-6);
   }
   assert.equal(prepareAnimalCropGpuTable(proof).count,pieces.length+1);
  }
  assert.equal(f.support.prepareAnimalCrop(offer(near,far,startTime+Number.EPSILON*startTime),{terrainManifest}),null);
  f.residency.get(cx,0).visible=false;
  assert.equal(f.support.prepareAnimalCrop(offer(near,far),{terrainManifest}),null);
 }finally{f.close();}
});

test('a translated crop route retains the same terrain support and packed motion',()=>{
 const f=setup(),terrainManifest={epoch:'e',chunks:[{cx:0,cz:0,revision:1}]};
 function offer(startTime,ticket){
  const turnDistance=17.625000000000004,endDistance=20.25;
  const worldBoundary={version:1,authorityEpoch:'test',nativeSession:1,ticket,effectiveTime:startTime};
  const endTime=startTime+endDistance/1.5,radius=1.1;
  const rows=Float64Array.of(
    startTime,.2,.1,0,0,0,0,0,0,0,0,0,0,0,0,1.5,
    startTime+turnDistance/1.5,17.825,.1,turnDistance,turnDistance/1.5,0,1,0,0,0,0,0,turnDistance,0,0,1.5,
    endTime,17.825,2.725,endDistance,endDistance/1.5,0,2,1,0,0,0,0,endDistance,0,0,0);
  const reference={version:1,kind:26,worldBoundary,endTime,sourceControlSequence:52,actorId:68,bodyId:6,
    targetId:43,centerId:2,requestSequence:49,slot:8,generation:107,radius,x:.2,z:.1,phase:0,yaw:0,
    targetX:19,targetZ:3,centerX:-12,centerZ:0};
  return {version:1,kind:'native-animal-crop-route-proposal',worldBoundary,reference,startTime,endTime,
    rowWidth:16,motionMode:'animal',motionFlags:0,radius,profile:0,authorizedAutonomy:false,gates:[],rows,
    motionAges:nativeAnimalMotionAges(rows,1.5,0,0)};
 }
 try{
  const prepared=offer(.05,1),acquired=offer(4.949999999999974,2);
  assert.equal(nativeMotionPresentationMatches({...prepared,motionAges:undefined},{...acquired,motionAges:undefined},[]),false);
  assert.equal(nativeMotionPresentationMatches(prepared,acquired,[]),true);
  const a=f.support.prepareAnimalCrop(prepared,{terrainManifest}),b=f.support.prepareAnimalCrop(acquired,{terrainManifest});
  assert.deepEqual(a.actor.segments,b.actor.segments);
  assert(a.actor.segments.length>20);
  const old=prepareAnimalCropGpuTable(a),current=prepareAnimalCropGpuTable(b);
  assert.deepEqual(old.data,current.data);
  assert.equal(current.epoch,acquired.startTime);
  assert.equal(current.end.at,acquired.endTime);

  const detour={...acquired,rows:acquired.rows.slice()};
  detour.rows[18]+=.25;
  assert.equal(nativeMotionPresentationMatches(prepared,detour,[]),false);
  acquired.motionAges[1]+=.001;
  assert.equal(nativeMotionPresentationMatches(prepared,acquired,[]),false);
  assert.throws(()=>f.support.prepareAnimalCrop(acquired,{terrainManifest}),/ages differ/);
 }finally{f.close();}
});

test('grid intersections preserve exact chunk-plane coordinates and source endpoints without rounding into the wrong mesh',()=>{
 const f=setup();try{f.residency.replace(chunk(0,1),1,'e');const input=preview(-11.75,-17.8,-11.75,32.20000076293945);input.trace.terrainManifest.chunks.push({cx:0,cz:1,revision:1});const result=f.support.prepare(input);assert(result?.valid());const pieces=result.actors[0].segments;assert(pieces.some(piece=>piece.z1===24));assert(pieces.some(piece=>piece.z0===24));assert.equal(pieces[0].z0,-17.8);assert.equal(pieces.at(-1).z1,32.20000076293945);assert.equal(pieces.at(-1).t1,input.end);for(let i=1;i<pieces.length;i++){assert.equal(pieces[i].x0,pieces[i-1].x1);assert.equal(pieces[i].z0,pieces[i-1].z1);assert.equal(pieces[i].t0,pieces[i-1].t1);}for(const piece of pieces){const x=(piece.x0+piece.x1)*.5,z=(piece.z0+piece.z1)*.5;assert(Math.abs(f.residency.surface(x,z)-(piece.y0+piece.y1)*.5)<1e-6);}}finally{f.close();}
});

test('confirmed support follows the real piecewise triangular terrain including stationary intervals',()=>{
 const f=setup();try{const result=f.support.prepare(preview());assert.ok(result);assert.equal(result.valid(),true);const actor=result.actors[0],sample=createActorTerrainSampler(f.residency);assert.ok(actor.segments.length>3);assert.equal(actor.segments[0].t0,0);assert.equal(actor.segments.at(-1).t1,2);for(const part of actor.segments){assert.ok(part.t1>part.t0);for(const fraction of [.15,.5,.85]){const x=part.x0+(part.x1-part.x0)*fraction,z=part.z0+(part.z1-part.z0)*fraction,y=part.y0+(part.y1-part.y0)*fraction;assert.ok(Math.abs(y-sample(x,z))<.0001);}}}finally{f.close();}
});

test('wet worker support splits the water floor crossing and retains the exact published triangle buffer',()=>{
 const scene=new THREE.Scene(),material=new THREE.MeshBasicMaterial(),residency=createWebGpuTerrainResidency({scene,material,waterMaterial:material});
 const support=createConfirmedTerrainSupport({residency,biome:'gran-canon'}),ground=chunk();
 const level=Math.fround(3.28),floor=level-.10;
 const water=(left,right)=>new Float32Array([left,level,-2,left,level,2,right,level,-2,right,level,-2,left,level,2,right,level,2]);
 for(let i=0;i<ground.terrain.positions.length;i+=3)ground.terrain.positions[i+1]=2+ground.terrain.positions[i];
 ground.water=water(-2,3);
 const input=preview(.1,.3,1.8,.3);
 input.trace.actors[0].actorId='worker-1';
 try{
  residency.replace(ground,1,'e');
  const actorSampler=createActorTerrainSampler(residency,{workerBiome:'gran-canon'});
  const accepted=support.prepare(input);
  assert.ok(accepted?.valid());
  const actor=accepted.actors[0],parts=actor.segments;
  assert.equal(actor.startHeight,floor);
  assert.equal(actor.endHeight,residency.surface(1.8,.3));
  assert(parts.some(part=>part.y1===floor&&Math.abs(part.x1-(floor-2))<1e-9));
  for(const part of parts){
   const x=(part.x0+part.x1)*.5;
   assert.ok(Math.abs((part.y0+part.y1)*.5-actorSampler(x,.3))<1e-9);
  }
  const position=residency.getWater(0,0).geometry.getAttribute('position');
  position.needsUpdate=true;
  assert.equal(accepted.valid(),false);
  assert.ok(support.prepare(input)?.valid());

  const low=chunk();
  for(let i=1;i<low.terrain.positions.length;i+=3)low.terrain.positions[i]=2;
  low.water=water(.25,.7);
  residency.replace(low,2,'e');
  const shore=preview(.05,.05,.9,.05);
  shore.trace.terrainManifest.chunks[0].revision=2;
  shore.trace.actors[0].actorId='worker-1';
  assert.equal(actorSampler(.05,.05),2);
  assert.equal(actorSampler(.50,.05),floor);
  assert.equal(actorSampler(.90,.05),2);
  assert.equal(support.prepare(shore),null,'an interior wet band cannot be crossed by interpolating between dry endpoints');
  shore.trace.actors[0].actorId='animal-1';
  assert.ok(support.prepare(shore)?.valid(),'the worker floor does not alter animal support');
 }finally{support.dispose();residency.dispose();material.dispose();}
});

test('integer grid lines split once at each shared axis and diagonal crossing',()=>{
 const f=setup();
 try{
  const a=5.7,b=Math.fround(4.6),start=10.599999999999918,end=11.618518606821613;
  for(const [x0,z0,x1,z1] of [[-14,a,-14,b],[-14,b,-14,a],[a,-14,b,-14],[b,-14,a,-14]]){
   const input=preview(x0,z0,x1,z1),actor=input.trace.actors[0];
   input.trace.start=input.start=actor.start.at=actor.segments[0].t0=start;
   input.trace.end=input.end=actor.end.at=actor.segments[0].t1=end;
   const support=f.support.prepare(input);
   assert(support?.valid());
   const [first,second,...extra]=support.actors[0].segments;
   assert.equal(extra.length,0);
   assert.deepEqual([first.t0,first.x0,first.z0],[start,x0,z0]);
   assert.deepEqual([second.t1,second.x1,second.z1],[end,x1,z1]);
   assert.deepEqual([first.t1,first.x1,first.z1],[second.t0,second.x0,second.z0]);
   assert.deepEqual([first.x1,first.z1],x0===x1?[-14,5]:[5,-14]);
   assert(first.t0<first.t1&&first.t1<second.t1);
  }
 }finally{f.close();}
});
test('support rejects missing geometry, noncanonical topology, chunk crossings and unrelated safety failures',()=>{
 const f=setup({maxPieces:1});try{assert.equal(f.support.prepare(preview()),null);const large=createConfirmedTerrainSupport({residency:f.residency});try{assert.equal(large.prepare(preview(23.5,0,24.5,0)),null);const unsafe=preview();unsafe.reasons.push('physics');assert.equal(large.prepare(unsafe),null);const mismatched=preview();mismatched.trace.terrainManifest.epoch='old';assert.equal(large.prepare(mismatched),null);f.residency.get(0,0).geometry.index.array[0]=9;f.residency.get(0,0).geometry.index.needsUpdate=true;assert.equal(large.prepare(preview()),null);}finally{large.dispose();}}finally{f.close();}
});
test('support validity expires on revisions, changed buffers and disposal',()=>{
 const f=setup();try{const first=f.support.prepare(preview());assert.ok(first);f.residency.get(0,0).geometry.attributes.position.needsUpdate=true;assert.equal(first.valid(),false);const second=f.support.prepare(preview());assert.ok(second);f.residency.replace(chunk(),2,'e');assert.equal(second.valid(),false);}finally{f.close();}
});
test('physical support retains all collider-bound terrain chunks without inventing a movement segment',()=>{
 const f=setup();try{const value=preview(),actor=value.trace.actors[0];actor.continuous=false;actor.segments=[];value.trace.physicalIsolationEvidence={version:1,start:0,end:2,actors:1,actorId:'a'};value.trace.physicsPoseSamples={complete:true,samples:[{poses:[{actorId:'a',root:[.2,0,.1]}],bounds:[{actorId:'a',minX:-1,maxX:1,minZ:-1,maxZ:1}]},{poses:[{actorId:'a',root:[2.7,0,1.7]}],bounds:[{actorId:'a',minX:1,maxX:3,minZ:0,maxZ:2}]}]};const result=f.support.prepare(value);assert.equal(result?.actors[0].physical,true);assert.deepEqual(result.actors[0].segments,[]);assert.equal(result.valid(),true);value.trace.physicsPoseSamples.samples[1].bounds[0].maxX=25;assert.equal(f.support.prepare(value),null);f.residency.replace(chunk(),2,'e');assert.equal(result.valid(),false);}finally{f.close();}
});
test('support crosses a matching chunk seam and rejects a discontinuous or missing side',()=>{
 const f=setup();try{const crossing=preview(23.5,.1,24.5,1.7);crossing.trace.terrainManifest.chunks.push({cx:1,cz:0,revision:1});assert.equal(f.support.prepare(crossing),null);f.residency.replace(chunk(1,0),1,'e');const result=f.support.prepare(crossing);assert.ok(result);const sampler=createActorTerrainSampler(f.residency);for(const segment of result.actors[0].segments){const x=(segment.x0+segment.x1)*.5,z=(segment.z0+segment.z1)*.5;assert.ok(Math.abs((segment.y0+segment.y1)*.5-sampler(x,z))<.0001);}const positions=f.residency.get(0,0).geometry.attributes.position;for(let z=0;z<49;z++)positions.array[(z*49+48)*3+1]+=1;positions.needsUpdate=true;assert.equal(result.valid(),false);assert.equal(f.support.prepare(crossing),null);}finally{f.close();}
});
test('motion preview exposes support only while the confirmed terrain is unchanged',()=>{
 const f=setup(),feed=createConfirmedMotionFeed({prepareTerrainSupport:value=>f.support.prepare(value)});try{feed.offerPreview(preview(),{sequence:0,lastElapsed:0});assert.equal(feed.getPreview().safeForAutonomousPlayback,false);assert.ok(feed.getPreviewSupport()?.valid());f.residency.replace(chunk(),2,'e');assert.equal(feed.getPreviewSupport(),null);feed.offerPreview(null,{sequence:0,lastElapsed:0});assert.equal(feed.getPreview(),null);}finally{feed.dispose();f.close();}
});
test('support can prepare one selected actor without scanning unsupported distant actors',()=>{
 const f=setup();try{const value=preview(),distant=structuredClone(value.trace.actors[0]);distant.actorId='far';distant.start.x=50;distant.end.x=51;distant.segments[0].x0=50;distant.segments[0].x1=51;value.trace.actors.push(distant);assert.equal(f.support.prepare(value),null);const result=f.support.prepare(value,{actorIds:['a']});assert.ok(result);assert.deepEqual(result.actors.map(actor=>actor.actorId),['a']);assert.equal(f.support.prepare(value,{actorIds:['missing']}),null);}finally{f.close();}
});
test('support accepts and follows an actual Wild Engine terrain chunk',()=>{
 const wasm=new WebAssembly.Module(readFileSync('src/world/wild-engine/spatial-savanna.wasm')),state=JSON.parse(gunzipSync(readFileSync('tests/fixtures/manglares-123-d10-raid-state.json.gz')).toString()),session=createSpatialGameSession(wasm,state,{loaded:()=>new Map(),onData(){}}),scene=new THREE.Scene(),material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),residency=createWebGpuTerrainResidency({scene,material,waterMaterial:material});try{if(session.core.selectChunk(0,0)<0)session.core.addChunk(0,0);residency.replace(session.core.chunkPayload(),1,'e');if(session.core.selectChunk(1,0)<0)session.core.addChunk(1,0);residency.replace(session.core.chunkPayload(),1,'e');const support=createConfirmedTerrainSupport({residency});try{const crossing=preview(23.5,.1,24.5,1.7);crossing.trace.terrainManifest.chunks.push({cx:1,cz:0,revision:1});assert.ok(support.prepare(crossing),'native adjacent chunks should agree at seam');const sampler=createActorTerrainSampler(residency);let seed=11;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};for(let i=0;i<24;i++){const args=i?[...Array(4)].map(()=>random()*20-10):[.2,.1,2.7,1.7],result=support.prepare(preview(...args));assert.ok(result,'native terrain must have supported topology');for(const segment of result.actors[0].segments){const x=(segment.x0+segment.x1)*.5,z=(segment.z0+segment.z1)*.5;assert.ok(Math.abs((segment.y0+segment.y1)*.5-sampler(x,z))<.0001);}}}finally{support.dispose();}}finally{residency.dispose();material.dispose();session.dispose();}
});

test('terrain diagnostic identifies missing or noncanonical endpoint chunks without admitting support',()=>{const f=setup();try{const missing=preview(23.5,0,24.5,0),audit=f.support.audit(missing);assert.equal(audit.manifestMatches,true);assert.deepEqual(audit.chunks.map(({cx,manifest,resident,visible,canonical})=>({cx,manifest,resident,visible,canonical})),[{cx:0,manifest:true,resident:true,visible:true,canonical:true},{cx:1,manifest:false,resident:false,visible:false,canonical:false}]);assert.equal(f.support.prepare(missing),null);f.residency.get(0,0).geometry.index.array[0]=9;f.residency.get(0,0).geometry.index.needsUpdate=true;assert.equal(f.support.audit(preview()).chunks[0].canonical,false);}finally{f.close();}});

test('captured islet preview uses exact native chunks and the actual mangrove material',async()=>{const {createWebGpuMangroveGround}=await import('../src/rendering/webgpu-mangrove-ground.js'),saved=JSON.parse(readFileSync('tests/fixtures/islet-historical-preview-524.json')),snapshot=JSON.parse(readFileSync('docs/qa/mangrove-magic-20261026/hydraulic-v2-raid/fixture.json')).snapshot,state=JSON.parse(snapshot),wasm=new WebAssembly.Module(readFileSync('src/world/wild-engine/spatial-savanna.wasm')),session=createSpatialGameSession(wasm,state,{loaded:()=>new Map(),onData(){}}),scene=new THREE.Scene(),ground=await createWebGpuMangroveGround({fetchImpl:async()=>({ok:true,json:async()=>JSON.parse(readFileSync('public/content/ground-materials.json'))}),imageLoader:async()=>({width:1,height:1,close(){}})}),residency=createWebGpuTerrainResidency({scene,material:ground.sharedMaterial,waterMaterial:ground.sharedMaterial});try{for(const {cx,cz,revision} of saved.trace.terrainManifest.chunks){if(session.core.selectChunk(cx,cz)<0)session.core.addChunk(cx,cz);residency.replace(session.core.chunkPayload(),revision,saved.trace.terrainManifest.epoch);const mesh=residency.get(cx,cz),index=mesh.geometry.index;index.array=new Uint32Array(index.array);}const support=createConfirmedTerrainSupport({residency});try{assert.ok(support.prepare(saved));assert.ok(support.audit(saved).chunks.every(chunk=>chunk.canonical));}finally{support.dispose();}}finally{residency.dispose();ground.dispose();session.dispose();}});

test('32-bit terrain indices receive the same topology and lifetime checks',()=>{const f=setup();try{const mesh=f.residency.get(0,0),old=mesh.geometry.index;mesh.geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(old.array),1));const accepted=f.support.prepare(preview());assert.ok(accepted);assert.equal(accepted.valid(),true);mesh.geometry.index.array[0]=9;mesh.geometry.index.needsUpdate=true;assert.equal(accepted.valid(),false);assert.equal(f.support.prepare(preview()),null);mesh.geometry.index.array[0]=0;mesh.geometry.index.needsUpdate=true;const restored=f.support.prepare(preview());assert.ok(restored);mesh.geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(mesh.geometry.index.array),1));assert.equal(restored.valid(),false);assert.ok(f.support.prepare(preview()));mesh.geometry.setIndex(new THREE.BufferAttribute(new Int32Array(mesh.geometry.index.array),1));assert.equal(f.support.prepare(preview()),null);}finally{f.close();}});
