import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {WebGPURenderer} from 'three/webgpu';
import {uniform,float} from 'three/tsl';
import {createWebGpuGrassOwner,grassPresentationTrackedKeys} from '../src/rendering/webgpu-grass-owner.js';
import {approvedVisualSearch} from '../src/rendering/approved-visual-profile.js';
import {globalNightLight} from '../src/rendering/global-visual-lighting.js';

for(const biome of ['sabana','gran-rio'])test(`${biome} admits and invalidates confirmed grass with the approved night gain`,async()=>{
 const modules=JSON.parse(await readFile(new URL('../public/assets/visual-lab/continuous-grass/modules.json',import.meta.url),'utf8')),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),atlas=new THREE.Texture(),mask=new Uint8Array(35*35*4);for(let i=0;i<mask.length;i+=4)mask.set([255,128,255,0],i);
 const positions=new Float32Array(49*49*3);for(let z=0;z<49;z++)for(let x=0;x<49;x++){const i=(z*49+x)*3;positions[i]=x-24;positions[i+2]=z-24;}const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));const terrain=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());terrain.userData.checkpointGroundMask=mask;const terrainGroup=new THREE.Group();terrainGroup.add(terrain);scene.add(terrainGroup);let current=terrain,leases=0;const ground={acquireGrassResources(){return {atlas,seed:uniform(new THREE.Vector2()),scale:uniform(.1),night:uniform(0),nightLight:uniform(1),exposure:uniform(1),sunDirection:uniform(new THREE.Vector3(0,1,0)),shadowVisibility:float(1),release(){leases++;}};}},jobs=[],admission={prepareAndPublish(group,{signal},publish){return new Promise(resolve=>jobs.push({signal,finish(){if(!signal.aborted)publish();resolve();}}));},deferRelease(_group,fn){fn();},deferCompilations(fn){fn();}},state={seed:123,structures:[],villages:[],plants:[]},errors=[];
 const owner=createWebGpuGrassOwner({scene,camera,residency:{getVisible:()=>current},biome,state,ground,clock:uniform(0),admission,quality:'baja',fetchImpl:async()=>({ok:true,json:async()=>structuredClone(modules)}),onError:error=>errors.push(error)}),flush=()=>new Promise(resolve=>setImmediate(resolve));
 const lighting=()=>{
  const mesh=scene.children.find(object=>object!==terrainGroup&&object.visible).children[0];
  const uniforms=new Set();
  mesh.material.colorNode.traverse(node=>{if(node.isUniformNode)uniforms.add(node.value);});
  const search=new URLSearchParams(approvedVisualSearch(biome));
  const approvedNight=globalNightLight(search.get('visualLab')==='global-lighting',biome);
  assert.ok(uniforms.has(approvedNight));
 };
 try{owner.syncState();owner.syncChunk('0,0');await owner.ready;await flush();assert.equal(jobs.length,1);assert.equal(owner.status().visible,0);jobs[0].finish();await flush();assert.equal(owner.status().visible,1);lighting();owner.syncChunk('0,0');assert.equal(scene.children.some(object=>object!==terrainGroup&&object.visible),false,'previous grass must hide during terrain or water replacement');await flush();assert.equal(jobs.length,2);jobs[1].finish();await flush();owner.syncState();await flush();assert.equal(jobs.length,2,'unchanged occupancy must not trigger admission');assert.equal(owner.occupancyChanged(),false);state.plants.push({x:1,z:1,alive:true});assert.equal(owner.occupancyChanged(),true);owner.syncState();assert.equal(owner.occupancyChanged(),false);Object.assign(state.plants[0],{growth:.8,water:.3,hp:4});assert.equal(owner.occupancyChanged(),false);state.plants[0].x=2;assert.equal(owner.occupancyChanged(),true);state.plants[0].x=1;await flush();assert.equal(jobs.length,3);assert.equal(owner.status().visible,0);assert.equal(owner.status().retained,1);assert.equal(jobs[1].signal.aborted,false);assert.equal(scene.children.some(object=>object!==terrainGroup&&object.visible),false,'old grass must hide while occupancy changes');current=null;owner.removeChunk('0,0');assert.equal(jobs[2].signal.aborted,true);jobs[2].finish();await flush();assert.equal(owner.status().visible,0);assert.deepEqual(errors,[]);}finally{owner.dispose();geometry.dispose();terrain.material.dispose();atlas.dispose();}assert.equal(leases,1);
});

test('grass enables village and culture invalidation without requiring building contacts',()=>{
 assert.deepEqual(grassPresentationTrackedKeys(false,false),['suppressed','crates','plants','structures']);
 for(const args of [[false,true],[true,false],[true,true]])assert.deepEqual(grassPresentationTrackedKeys(...args),['suppressed','crates','plants','structures','villages','culture']);
});

test('fetch failure reports an optional resource failure and releases the ground lease',async()=>{
 let released=0;const errors=[],atlas=new THREE.Texture(),owner=createWebGpuGrassOwner({scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),residency:{getVisible:()=>null},biome:'sabana',state:{seed:1,structures:[],villages:[],plants:[]},ground:{acquireGrassResources:()=>({atlas,release(){released++;}})},clock:uniform(0),admission:{prepareAndPublish(){throw Error('must not prepare');}},fetchImpl:async()=>({ok:false}),onError:error=>errors.push(error.message)});
 await owner.ready;assert.deepEqual(errors,['Grass geometry unavailable']);assert.equal(owner.status().visible,0);owner.dispose();owner.dispose();assert.equal(released,1);atlas.dispose();
});

test('a rejected admission reports an error and never publishes the candidate',async()=>{
 const modules=JSON.parse(await readFile(new URL('../public/assets/visual-lab/continuous-grass/modules.json',import.meta.url),'utf8')),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),atlas=new THREE.Texture(),mask=new Uint8Array(35*35*4);for(let i=0;i<mask.length;i+=4)mask.set([255,128,255,0],i);const positions=new Float32Array(49*49*3);for(let z=0;z<49;z++)for(let x=0;x<49;x++){const i=(z*49+x)*3;positions[i]=x-24;positions[i+2]=z-24;}const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));const terrain=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());terrain.userData.checkpointGroundMask=mask;scene.add(terrain);let released=0;const errors=[],ground={acquireGrassResources:()=>({atlas,seed:uniform(new THREE.Vector2()),scale:uniform(.1),night:uniform(0),nightLight:uniform(1),exposure:uniform(1),sunDirection:uniform(new THREE.Vector3(0,1,0)),shadowVisibility:float(1),release(){released++;}})},owner=createWebGpuGrassOwner({scene,camera,residency:{getVisible:()=>terrain},biome:'sabana',state:{seed:1,structures:[],villages:[],plants:[]},ground,clock:uniform(0),admission:{prepareAndPublish(){return Promise.reject(Error('admission failed'));}},fetchImpl:async()=>({ok:true,json:async()=>structuredClone(modules)}),onError:error=>errors.push(error.message)});
 try{owner.syncState();owner.syncChunk('0,0');await owner.ready;await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(errors,['admission failed']);assert.equal(owner.status().visible,0);assert.equal(owner.status().pending,0);}finally{owner.dispose();geometry.dispose();terrain.material.dispose();atlas.dispose();}assert.equal(released,1);
});

test('mangrove owner admits real islands geometry and excludes confirmed water',async()=>{
 const {readFileSync}=await import('node:fs'),{createSpatialWorld}=await import('../src/world/wild-engine/spatial-world.js'),{grassChunkFromConfirmedPayload}=await import('../src/rendering/grass-terrain-sampling.js'),{indexConfirmedGrassWater,nearGrassWater}=await import('../src/rendering/grass-water.js');
 const wasm=new WebAssembly.Module(readFileSync(new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url))),core=createSpatialWorld(wasm);core.generate(123,0,0,'mangrove',{mangroveNetwork:true});assert.equal(core.terrainState().mangroveNetwork,true);const before=core.snapshot(),payload=core.chunkPayload(),chunk=Object.assign(grassChunkFromConfirmedPayload(payload),indexConfirmedGrassWater(payload,.6)),chunks=new Map([['0,0',chunk]]),modules=JSON.parse(await readFile(new URL('../public/assets/visual-lab/mangrove-leaf-fill-20261021/modules.json',import.meta.url),'utf8'));
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),terrainGeometry=new THREE.BufferGeometry(),terrainMaterial=new THREE.MeshBasicMaterial(),terrain=new THREE.Mesh(terrainGeometry,terrainMaterial),terrainGroup=new THREE.Group(),atlas=new THREE.Texture();terrainGeometry.setAttribute('position',new THREE.BufferAttribute(payload.terrain.positions,3));terrain.userData.checkpointGroundMask=payload.groundMask;terrainGroup.add(terrain);let waterGeometry,waterMaterial;if(payload.water.length){waterGeometry=new THREE.BufferGeometry();waterGeometry.setAttribute('position',new THREE.BufferAttribute(payload.water,3));waterMaterial=new THREE.MeshBasicMaterial();const water=new THREE.Mesh(waterGeometry,waterMaterial);water.userData.nativeFluid='chunk';terrainGroup.add(water);}scene.add(terrainGroup);
 const jobs=[],errors=[],ground={acquireGrassResources:()=>({atlas,seed:uniform(new THREE.Vector2()),scale:uniform(.1),night:uniform(0),nightLight:uniform(1),exposure:uniform(1),sunDirection:uniform(new THREE.Vector3(0,1,0)),shadowVisibility:float(1),release(){}})},admission={prepareAndPublish(group,{signal},publish){return new Promise(resolve=>jobs.push({group,signal,finish(){if(!signal.aborted)publish();resolve();}}));}},state={seed:123,structures:[],villages:[],plants:[]},requested=[];
 const owner=createWebGpuGrassOwner({scene,camera,residency:{getVisible:()=>terrain},biome:'manglares',state,ground,clock:uniform(0),admission,quality:'baja',fetchImpl:async url=>{requested.push(url);return {ok:true,json:async()=>structuredClone(modules)};},onError:error=>errors.push(error.message)});
 try{owner.syncState();owner.syncChunk('0,0');await owner.ready;await new Promise(resolve=>setImmediate(resolve));assert.ok(requested[0].includes('mangrove-leaf-fill-20261021'));assert.equal(jobs.length,1);const mesh=jobs[0].group.children[0],anchors=mesh.geometry.getAttribute('coverageAnchor');assert.ok(anchors.count>0);for(let i=0;i<anchors.count;i++)assert.equal(nearGrassWater(chunks,chunk,anchors.getX(i),anchors.getZ(i),.6),false,`instance ${i} overlaps confirmed water`);jobs[0].finish();await new Promise(resolve=>setImmediate(resolve));assert.equal(owner.status().visible,1);assert.equal(mesh.material.isNodeMaterial,true);assert.deepEqual(core.snapshot(),before);assert.deepEqual(errors,[]);}finally{owner.dispose();terrainGeometry.dispose();terrainMaterial.dispose();waterGeometry?.dispose();waterMaterial?.dispose();atlas.dispose();}
});

test('Holly admits both representations and keeps each clump in the same footprint and one shadow path',async()=>{
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),atlas=new THREE.Texture(),mask=new Uint8Array(35*35*4);for(let i=0;i<mask.length;i+=4)mask.set([255,128,255,0],i);const positions=new Float32Array(49*49*3);for(let z=0;z<49;z++)for(let x=0;x<49;x++){const i=(z*49+x)*3;positions[i]=x-24;positions[i+2]=z-24;}const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));const terrainMaterial=new THREE.MeshBasicMaterial(),terrain=new THREE.Mesh(geometry,terrainMaterial);terrain.userData.checkpointGroundMask=mask;scene.add(terrain);
 const flush=()=>new Promise(resolve=>setImmediate(resolve)),night=uniform(0);
 const images=[],uploads=[],jobs=[],errors=[],renderer={domElement:{height:800},backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:()=>Promise.resolve()}}},initTexture(texture){uploads.push(texture);}},ground={acquireGrassResources:()=>({atlas,seed:uniform(new THREE.Vector2()),scale:uniform(.1),night,nightLight:uniform(1),exposure:uniform(1),sunDirection:uniform(new THREE.Vector3(0,1,0)),shadowVisibility:float(1),release(){}})},owner=createWebGpuGrassOwner({scene,camera,residency:{getVisible:()=>terrain},biome:'manglares',state:{seed:123,structures:[],villages:[],plants:[]},ground,clock:uniform(0),admission:{prepareAndPublish(group,{signal,include},publish){return new Promise(resolve=>jobs.push({group,include,signal,finish(){if(!signal.aborted)publish();resolve();}}));}},fern:true,renderer,imageLoader:async url=>{const image={url,closed:0,close(){this.closed++;}};images.push(image);return image;},onError:error=>errors.push(error.message)});
 try{
  owner.syncState();owner.syncChunk('0,0');await owner.ready;await flush();
  assert.deepEqual(images.map(i=>i.url.split('/').at(-1)),['color.png','normal.png','fern-day.png','fern-night.png','shadow-solar.png']);
  assert.deepEqual(uploads.map(t=>t.colorSpace),[THREE.SRGBColorSpace,THREE.NoColorSpace,THREE.SRGBColorSpace,THREE.SRGBColorSpace,THREE.NoColorSpace]);
  assert.equal(jobs.length,1);
  const [mesh,crown,shadow]=jobs[0].group.children;
  assert.deepEqual(jobs[0].include,[mesh,crown,shadow]);
  assert.equal(mesh.castShadow,true);
  assert.equal(crown.castShadow,false);
  assert.equal(shadow.castShadow,false);
  assert.equal(shadow.material.depthWrite,false);
  assert.equal(crown.geometry.index.count,24);
  assert.equal(shadow.geometry.index.count,6);
  assert.ok(mesh.geometry.getAttribute('cardUv'));assert.ok(mesh.geometry.getAttribute('frondAngle'));assert.ok(mesh.geometry.getAttribute('frondSlope'));assert.ok(mesh.material.castShadowNode);
  const search=new URLSearchParams(approvedVisualSearch('manglares'));
  const approvedNight=globalNightLight(search.get('visualLab')==='global-lighting','manglares');
  const uniforms=new Set();
  mesh.material.colorNode.traverse(node=>{if(node.isUniformNode)uniforms.add(node.value);});
  assert.ok(uniforms.has(approvedNight),'Holly uses the approved nighttime gain in the color graph');
  const anchors=mesh.geometry.getAttribute('coverageAnchor'),choices=mesh.geometry.getAttribute('fernDetailed');
  const original=anchors.array.slice();
  for(const instance of [mesh,crown,shadow]){
   assert.equal(instance.geometry.instanceCount,anchors.count);
   assert.equal(instance.geometry.getAttribute('coverageAnchor'),anchors);
   assert.equal(instance.geometry.getAttribute('fernDetailed'),choices);
  }
  const graphTextures=material=>{
   const textures=new Set();
   material.colorNode.traverse(node=>{if(node.isTextureNode)textures.add(node.value);});
   return [...textures];
  };
  assert.deepEqual(graphTextures(crown.material),uploads.slice(2,4));
  assert.deepEqual(graphTextures(shadow.material),uploads.slice(4));
  const nodeRenderer=new WebGPURenderer({canvas:{width:800,height:800}});
  nodeRenderer.outputColorSpace=THREE.LinearSRGBColorSpace;
  nodeRenderer.hasFeature=()=>false;
  const compile=instance=>{
   const builder=nodeRenderer.backend.createNodeBuilder(instance,nodeRenderer);
   builder.scene=scene;builder.camera=camera;builder.build();
   return builder.fragmentShader;
  };
  assert.match(compile(crown),/sRGBTransferOETF/);
  assert.doesNotMatch(compile(shadow),/sRGBTransferOETF/);
  for(const variant of [crown,shadow]){
   let observesNight=false;
   variant.material.colorNode.traverse(node=>{if(node===night)observesNight=true;});
   assert.equal(observesNight,true);
  }
  const move=pixels=>{
   camera.position.set(anchors.getX(0),anchors.getY(0)+2,anchors.getZ(0)+renderer.domElement.height*camera.projectionMatrix.elements[5]/pixels);
   camera.updateMatrixWorld(true);
   owner.updateCamera();
   owner.updateFernLod();
  };
  move(64.1);
  jobs[0].finish();await flush();assert.equal(owner.status().visible,1);
  assert.equal(choices.getX(0),1,'bootstrap uses the 64 px boundary');
  for(const [pixels,expected] of [[61,1],[59,0],[64,0],[68.1,1],[62,1]]){
   move(pixels);
   assert.equal(choices.getX(0),expected,`clump selection at ${pixels} pixels`);
  }
  const unchangedVersion=choices.version;
  move(62);
  assert.equal(choices.version,unchangedVersion);
  renderer.domElement.height=700;
  owner.updateFernLod();
  assert.equal(choices.getX(0),0,'resize changes projected size without a camera message');
  renderer.domElement.height=800;
  owner.updateFernLod();
  assert.equal(choices.getX(0),0,'returning to the previous height remains inside hysteresis');
  assert.deepEqual(anchors.array,original);
  assert.equal(jobs.length,1,'camera movement should use the existing admission');
  owner.setQuality('baja');await flush();assert.equal(jobs.length,2);
  jobs[1].finish();await flush();
  const [lowNear,lowCrown,lowShadow]=jobs[1].group.children;
  move(100);
  assert.equal(lowNear.visible,false);
  assert.equal(lowCrown.visible,true);assert.equal(lowShadow.visible,true);
  assert.ok(lowNear.geometry.getAttribute('fernDetailed').array.every(detail=>detail===0));
  assert.equal(lowNear.geometry.instanceCount,lowCrown.geometry.instanceCount);
  assert.ok(lowNear.geometry.instanceCount<anchors.count);
  assert.deepEqual(errors,[]);
 }finally{owner.dispose();await flush();geometry.dispose();terrainMaterial.dispose();atlas.dispose();}
 assert.deepEqual(images.map(i=>i.closed),[1,1,1,1,1]);
});

test('optional fern texture failure releases a previously uploaded bitmap',async()=>{
 const atlas=new THREE.Texture(),images=[],errors=[],renderer={backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:()=>Promise.resolve()}}},initTexture(){}},owner=createWebGpuGrassOwner({scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),residency:{getVisible:()=>null},biome:'manglares',state:{seed:1,structures:[],villages:[],plants:[]},ground:{acquireGrassResources:()=>({atlas,release(){}})},clock:uniform(0),admission:{prepareAndPublish(){throw Error('unexpected');}},fern:true,renderer,imageLoader:async url=>{if(url.endsWith('normal.png'))throw Error('normal unavailable');const image={closed:0,close(){this.closed++;}};images.push(image);return image;},onError:error=>errors.push(error.message)});
 try{await owner.ready;await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(errors,['normal unavailable']);assert.equal(images[0].closed,1);assert.equal(owner.status().visible,0);}finally{owner.dispose();await new Promise(resolve=>setImmediate(resolve));atlas.dispose();}assert.equal(images[0].closed,1);
});

test('fern cancellation waits for in-flight upload before freeing the bitmap',async()=>{
 let complete;const queue=new Promise(resolve=>{complete=resolve;}),atlas=new THREE.Texture(),images=[];let leaseReleased=0;const renderer={backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:()=>queue}}},initTexture(){}},owner=createWebGpuGrassOwner({scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),residency:{getVisible:()=>null},biome:'manglares',state:{seed:1,structures:[],villages:[],plants:[]},ground:{acquireGrassResources:()=>({atlas,release(){leaseReleased++;}})},clock:uniform(0),admission:{prepareAndPublish(){throw Error('unexpected');}},fern:true,renderer,imageLoader:async()=>{const image={closed:0,close(){this.closed++;}};images.push(image);return image;},onError:()=>assert.fail('cancellation should not report a resource failure')});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(images.length,1);owner.dispose();await owner.ready;assert.equal(images[0].closed,0);assert.equal(leaseReleased,0);complete();await new Promise(resolve=>setImmediate(resolve));assert.equal(images[0].closed,1);assert.equal(leaseReleased,1);atlas.dispose();
});

test('temporal suspension discards stale admissions and retires chunks removed before recovery',async()=>{
 const modules=JSON.parse(await readFile(new URL('../public/assets/visual-lab/continuous-grass/modules.json',import.meta.url),'utf8')),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),atlas=new THREE.Texture(),mask=new Uint8Array(35*35*4);for(let i=0;i<mask.length;i+=4)mask.set([255,128,255,0],i);
 const positions=new Float32Array(49*49*3);for(let z=0;z<49;z++)for(let x=0;x<49;x++){const i=(z*49+x)*3;positions[i]=x-24;positions[i+2]=z-24;}const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());mesh.userData.checkpointGroundMask=mask;scene.add(mesh);
 let resident=mesh,revision=1,epoch='one',released=0;const jobs=[],errors=[],ground={acquireGrassResources:()=>({atlas,seed:uniform(new THREE.Vector2()),scale:uniform(.1),night:uniform(0),nightLight:uniform(1),exposure:uniform(1),sunDirection:uniform(new THREE.Vector3(0,1,0)),shadowVisibility:float(1),release(){}})},residency={getVisible:(x,z)=>x===0&&z===0?resident:null,revisionAt:(x,z)=>x===0&&z===0&&resident?{cx:x,cz:z,revision,epoch}:null,forEachVisibleGround(visit){if(resident)visit(resident,'0,0');}},admission={prepareAndPublish(group,{signal},publish){return new Promise(resolve=>jobs.push({signal,publish,finish(){publish();resolve();}}));},deferRelease(_group,release){released++;release();}};
 const state={seed:123,structures:[],villages:[],plants:[]},owner=createWebGpuGrassOwner({scene,camera,residency,biome:'sabana',state,ground,clock:uniform(0),admission,quality:'baja',initiallySuspended:true,requireTerrainRevision:true,fetchImpl:async()=>({ok:true,json:async()=>structuredClone(modules)}),onError:error=>errors.push(error.message)}),flush=()=>new Promise(resolve=>setImmediate(resolve));
 try{owner.syncChunk('0,0');await owner.ready;await flush();assert.equal(jobs.length,0);assert.equal(owner.resume(),true);await flush();assert.equal(jobs.length,1);revision=2;jobs[0].finish();await flush();assert.equal(owner.status().visible,0);assert.equal(owner.status().pending,0);owner.syncChunk('0,0');await flush();assert.equal(jobs.length,2);jobs[1].finish();await flush();assert.equal(owner.status().visible,1);owner.syncChunk('0,0');await flush();assert.equal(jobs.length,3);assert.equal(owner.suspend(),true);assert.equal(jobs[2].signal.aborted,true);epoch='two';revision=1;resident=null;owner.removeChunk('0,0');jobs[2].finish();await flush();assert.equal(owner.status().visible,0);assert.equal(owner.resume(),true);await flush();assert.equal(owner.status().retained,0);assert.equal(owner.status().chunks,0);assert.ok(released>=3);assert.deepEqual(errors,[]);}finally{owner.dispose();geometry.dispose();mesh.material.dispose();atlas.dispose();}
});

test('temporal candidates reject changes to a neighbouring water chunk epoch',async()=>{
 const modules=JSON.parse(await readFile(new URL('../public/assets/visual-lab/continuous-grass/modules.json',import.meta.url),'utf8')),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),atlas=new THREE.Texture(),mask=new Uint8Array(35*35*4);for(let i=0;i<mask.length;i+=4)mask.set([255,128,255,0],i);
 const positions=new Float32Array(49*49*3);for(let z=0;z<49;z++)for(let x=0;x<49;x++){const i=(z*49+x)*3;positions[i]=x-24;positions[i+2]=z-24;}const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));const material=new THREE.MeshBasicMaterial(),meshes=[new THREE.Mesh(geometry,material),new THREE.Mesh(geometry,material)];for(const mesh of meshes){mesh.userData.checkpointGroundMask=mask;scene.add(mesh);}let neighborEpoch='a';const jobs=[],errors=[],ground={acquireGrassResources:()=>({atlas,seed:uniform(new THREE.Vector2()),scale:uniform(.1),night:uniform(0),nightLight:uniform(1),exposure:uniform(1),sunDirection:uniform(new THREE.Vector3(0,1,0)),shadowVisibility:float(1),release(){}})},residency={getVisible:(x,z)=>z===0&&(x===0||x===1)?meshes[x]:null,revisionAt:(x,z)=>z===0&&(x===0||x===1)?{cx:x,cz:z,epoch:x===1?neighborEpoch:'a',revision:1}:null,forEachVisibleGround(visit){visit(meshes[0],'0,0');visit(meshes[1],'1,0');}},admission={prepareAndPublish(group,{signal},publish){return new Promise(resolve=>jobs.push({signal,finish(){publish();resolve();}}));},deferRelease(_group,release){release();}};
 const owner=createWebGpuGrassOwner({scene,camera,residency,biome:'sabana',state:{seed:123,structures:[],villages:[],plants:[]},ground,clock:uniform(0),admission,quality:'baja',initiallySuspended:true,requireTerrainRevision:true,fetchImpl:async()=>({ok:true,json:async()=>structuredClone(modules)}),onError:error=>errors.push(error.message)}),flush=()=>new Promise(resolve=>setImmediate(resolve));
 try{await owner.ready;owner.resume();await flush();assert.equal(jobs.length,2);neighborEpoch='b';jobs[0].finish();jobs[1].finish();await flush();assert.equal(owner.status().visible,0);assert.equal(owner.status().pending,0);owner.syncChunk('1,0');await flush();assert.equal(jobs.length,4);jobs[2].finish();jobs[3].finish();await flush();assert.equal(owner.status().visible,2);const replacement=new THREE.Mesh(geometry,material);replacement.userData.checkpointGroundMask=mask;scene.add(replacement);meshes[1]=replacement;neighborEpoch='c';owner.syncChunk('0,0');await flush();assert.equal(jobs.length,4,'an unsynchronised neighbour must not certify stale water');assert.equal(owner.status().visible,0);owner.syncChunk('1,0');await flush();assert.equal(jobs.length,6);jobs[4].finish();jobs[5].finish();await flush();assert.equal(owner.status().visible,2);assert.deepEqual(errors,[]);}finally{owner.dispose();geometry.dispose();material.dispose();atlas.dispose();}
});

test('temporal resume reuses unaffected grass and rebuilds only changed dependencies',async()=>{
 const modules=JSON.parse(await readFile(new URL('../public/assets/visual-lab/continuous-grass/modules.json',import.meta.url),'utf8')),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),atlas=new THREE.Texture(),mask=new Uint8Array(35*35*4);camera.position.x=48;for(let i=0;i<mask.length;i+=4)mask.set([255,128,255,0],i);
 const positions=new Float32Array(49*49*3);for(let z=0;z<49;z++)for(let x=0;x<49;x++){const i=(z*49+x)*3;positions[i]=x-24;positions[i+2]=z-24;}const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));const material=new THREE.MeshBasicMaterial(),meshes=new Map();for(const key of ['0,0','2,0']){const mesh=new THREE.Mesh(geometry,material);mesh.userData.checkpointGroundMask=mask;scene.add(mesh);meshes.set(key,mesh);}const versions=new Map([['0,0',1],['2,0',1]]),residency={getVisible:(x,z)=>meshes.get(`${x},${z}`)??null,revisionAt:(x,z)=>versions.has(`${x},${z}`)?{epoch:'e',revision:versions.get(`${x},${z}`)}:null,forEachVisibleGround:fn=>{for(const [key,mesh] of meshes)fn(mesh,key);}},jobs=[],errors=[],ground={acquireGrassResources:()=>({atlas,seed:uniform(new THREE.Vector2()),scale:uniform(.1),night:uniform(0),nightLight:uniform(1),exposure:uniform(1),sunDirection:uniform(new THREE.Vector3(0,1,0)),shadowVisibility:float(1),release(){}})},admission={prepareAndPublish(group,{signal},publish){return new Promise(resolve=>jobs.push({group,signal,finish(){if(!signal.aborted)publish();resolve();}}));},deferRelease(_group,fn){fn();},deferCompilations(fn){fn();}},state={seed:123,structures:[],villages:[],plants:[]},owner=createWebGpuGrassOwner({scene,camera,residency,state,ground,clock:uniform(0),admission,biome:'sabana',quality:'baja',initiallySuspended:true,requireTerrainRevision:true,fetchImpl:async()=>({ok:true,json:async()=>structuredClone(modules)}),onError:error=>errors.push(error)}),flush=()=>new Promise(resolve=>setImmediate(resolve));
 try{owner.syncChunk('0,0');owner.syncChunk('2,0');await owner.ready;owner.resume();await flush();assert.equal(jobs.length,2);jobs[0].finish();jobs[1].finish();await flush();assert.equal(owner.status().visible,2);owner.suspend();assert.equal(owner.status().visible,0);owner.resume();await flush();assert.equal(jobs.length,2,'unchanged chunks reuse their geometry');assert.equal(owner.status().visible,2);owner.suspend();owner.syncChunk('0,0');owner.resume();await flush();assert.equal(jobs.length,2,'unchanged biome data do not rebuild grass');assert.equal(owner.status().visible,2);owner.suspend();versions.set('0,0',2);owner.syncChunk('0,0');owner.resume();await flush();assert.equal(jobs.length,3,'only the invalidated chunk is rebuilt');assert.equal(owner.status().visible,1,'distant grass is immediately restored');jobs[2].finish();await flush();assert.equal(owner.status().visible,2);owner.suspend();versions.set('2,0',2);owner.resume();await flush();assert.equal(jobs.length,4,'unannounced revision changes are rebuilt');assert.equal(owner.status().visible,1);jobs[3].finish();await flush();assert.equal(owner.status().visible,2);const waterGeometry=new THREE.BoxGeometry(2,1,2),water=new THREE.Mesh(waterGeometry,material);water.userData.nativeFluid='asset';water.userData.spatialChunk='0,0';scene.add(water);owner.suspend();owner.syncChunk('0,0');owner.resume();await flush();assert.equal(jobs.length,5,'water changes invalidate the nearby chunk');assert.equal(owner.status().visible,1);jobs[4].finish();await flush();assert.equal(owner.status().visible,2);owner.suspend();owner.setQuality('media');owner.resume();await flush();assert.equal(jobs.length,7,'quality changes rebuild both chunks');assert.equal(owner.status().visible,0);jobs[5].finish();jobs[6].finish();await flush();assert.equal(owner.status().visible,2);scene.remove(water);waterGeometry.dispose();assert.deepEqual(errors,[]);}finally{owner.dispose();geometry.dispose();material.dispose();atlas.dispose();}
});


test('auxiliary grass generation admits only current terrain and occupancy results',async()=>{
 const {generateGrassChunkData}=await import('../src/rendering/grass-chunk-data.js');
 const modules=JSON.parse(await readFile(new URL('../public/assets/visual-lab/continuous-grass/modules.json',import.meta.url),'utf8')),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),atlas=new THREE.Texture(),mask=new Uint8Array(35*35*4);for(let i=0;i<mask.length;i+=4)mask.set([255,128,255,0],i);
 const positions=new Float32Array(49*49*3);for(let z=0;z<49;z++)for(let x=0;x<49;x++){const i=(z*49+x)*3;positions[i]=x-24;positions[i+2]=z-24;}const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));const terrain=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());terrain.userData.checkpointGroundMask=mask;scene.add(terrain);const generated=[],admissions=[],cancelled=[],errors=[],state={seed:123,structures:[],villages:[],plants:[]};
 const queue={submit(key,request){return new Promise(resolve=>generated.push({key,request,resolve}));},cancel(key){cancelled.push(key);},dispose(){this.disposed=true;}},ground={acquireGrassResources(){return {atlas,seed:uniform(new THREE.Vector2()),scale:uniform(.1),night:uniform(0),nightLight:uniform(1),exposure:uniform(1),sunDirection:uniform(new THREE.Vector3(0,1,0)),shadowVisibility:float(1),release(){}};}},owner=createWebGpuGrassOwner({scene,camera,residency:{getVisible:()=>terrain,forEachVisibleGround:fn=>fn(terrain,'0,0')},biome:'sabana',state,ground,clock:uniform(0),generationQueue:queue,admission:{prepareAndPublish(group,{signal},publish){admissions.push({signal,publish});return Promise.resolve();}},quality:'baja',fetchImpl:async()=>({ok:true,json:async()=>structuredClone(modules)}),onError:error=>errors.push(error)}),flush=()=>new Promise(resolve=>setImmediate(resolve));
 try{
  owner.syncState();owner.syncChunk('0,0');await owner.ready;await flush();assert.equal(generated.length,1);assert.equal(generated[0].request.chunks.get('0,0').sourceMesh,undefined);
  state.plants.push({x:2,z:2,alive:true});owner.syncState();await flush();assert.equal(generated.length,2);assert.ok(cancelled.includes('0,0'));
  generated[0].resolve(generateGrassChunkData(generated[0].request));await flush();assert.equal(admissions.length,0,'obsolete occupancy must never be admitted');
  generated[1].resolve(generateGrassChunkData(generated[1].request));await flush();assert.equal(admissions.length,1);admissions[0].publish();assert.equal(owner.status().visible,1);
  owner.syncChunk('0,0');await flush();assert.equal(generated.length,3);owner.suspend();generated[2].resolve(generateGrassChunkData(generated[2].request));await flush();assert.equal(admissions.length,1,'suspended generation must not publish');owner.resume();await flush();assert.equal(generated.length,4);owner.removeChunk('0,0');generated[3].resolve(generateGrassChunkData(generated[3].request));await flush();assert.equal(admissions.length,1,'evicted terrain must not publish');assert.equal(owner.status().visible,0);assert.deepEqual(errors,[]);
 }finally{owner.dispose();geometry.dispose();terrain.material.dispose();atlas.dispose();}assert.equal(queue.disposed,true);
});

for(const fault of ['invalid-result','null-result','worker-error'])test(`auxiliary ${fault} falls back to the existing generator`,async()=>{
 const modules=JSON.parse(await readFile(new URL('../public/assets/visual-lab/continuous-grass/modules.json',import.meta.url),'utf8')),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),atlas=new THREE.Texture(),mask=new Uint8Array(35*35*4);for(let i=0;i<mask.length;i+=4)mask.set([255,128,255,0],i);
 const positions=new Float32Array(49*49*3);for(let z=0;z<49;z++)for(let x=0;x<49;x++){const i=(z*49+x)*3;positions[i]=x-24;positions[i+2]=z-24;}const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));const terrain=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());terrain.userData.checkpointGroundMask=mask;scene.add(terrain);
 const errors=[],admissions=[],queue={submit(){return fault==='worker-error'?Promise.reject(Error('worker failed')):Promise.resolve(fault==='null-result'?null:{count:1,anchors:new Float32Array(1),values:new Float32Array(4),slopes:new Float32Array(2)});},cancel(){},dispose(){this.disposed=true;}},ground={acquireGrassResources(){return {atlas,seed:uniform(new THREE.Vector2()),scale:uniform(.1),night:uniform(0),nightLight:uniform(1),exposure:uniform(1),sunDirection:uniform(new THREE.Vector3(0,1,0)),shadowVisibility:float(1),release(){}};}},owner=createWebGpuGrassOwner({scene,camera,residency:{getVisible:()=>terrain},biome:'sabana',state:{seed:123,structures:[],villages:[],plants:[]},ground,clock:uniform(0),generationQueue:queue,admission:{prepareAndPublish(group,options,publish){admissions.push(options);publish();return Promise.resolve();}},quality:'baja',fetchImpl:async()=>({ok:true,json:async()=>structuredClone(modules)}),onError:error=>errors.push(error.message)});
 try{owner.syncState();owner.syncChunk('0,0');await owner.ready;await new Promise(resolve=>setTimeout(resolve,50));assert.deepEqual(errors,[fault==='worker-error'?'worker failed':'Invalid grass worker result']);assert.equal(queue.disposed,true);assert.equal(owner.status().visible,1);assert.equal(owner.status().generationBackend,'local');assert.equal(admissions[0].priority,undefined);}finally{owner.dispose();geometry.dispose();terrain.material.dispose();atlas.dispose();}
});
