import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Matrix4,PerspectiveCamera,Scene} from 'three';
import {createWebGpuBiomeProps} from '../src/rendering/webgpu-biome-props.js';
import {createSpatialWorld} from '../src/world/wild-engine/spatial-world.js';

test('the authentic seasonal pool changes solid LOD while preserving its clipped water instances',async()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url));
 const eye=[76,28.668869972229004,23];
 const save=JSON.parse(gunzipSync(read('docs/qa/visual-parity-20261203/saves/sabana-fases.json.gz')));
 const core=createSpatialWorld(new WebAssembly.Module(read('src/world/wild-engine/spatial-savanna.wasm')));
 core.restoreState(save.workerNativeAuthorityCheckpoint.spatialState,0,0);
 if(core.selectChunk(0,-1)<0)core.addChunk(0,-1);
 const {instances}=core.chunkPayload(),pool=instances[19].find(item=>item.id==='spatial:6:21:-39');
 assert(pool);
 const lists=Array.from({length:20},(_,i)=>i===19?[pool]:[]);
 const manifest=JSON.parse(read('public/content/biome-savanna.json')),lods=manifest.assets[19].lods;
 const scene=new Scene(),camera=new PerspectiveCamera(),offers=[],errors=[];
 const state={biome:'sabana',suppressed:[]};
 const props=createWebGpuBiomeProps({scene,state,biomePack:manifest,initialSlots:[19],pipelineAdmission:{prepare(){}},
  coordinator:{offer(value){offers.push(value);return ()=>{};}},onError:e=>errors.push(e.message),
  byteLoader:async url=>{const bytes=read('public'+url);return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);},
  imageLoader:async()=>({close(){}})
 });
 const turn=()=>new Promise(resolve=>setImmediate(resolve));
 function publish(offer){offer.attach();offer.finalize()();}
 function pair(){
  const all=scene.children.flatMap(group=>group.children);
  assert.equal(all.length,2);
  const water=all.find(mesh=>mesh.userData.nativeFluid==='asset');
  return {water,solid:all.find(mesh=>mesh!==water)};
 }
 function placement(mesh){const m=new Matrix4();mesh.getMatrixAt(0,m);return m.toArray();}
 try{
  camera.position.fromArray(eye);props.updateCamera(camera);
  props.replace({cx:0,cz:-1,instances:lists},1,{epoch:'pond',sequence:1});
  assert(await props.ready);await turn();publish(offers[0]);await turn();
  const far=pair();assert.equal(far.solid.geometry.index.count,lods[2].index.count);
  const expectedWater=placement(far.water),farClip=far.water.geometry.attributes.wgChunkClip.array.slice();
  assert.deepEqual(placement(far.solid),expectedWater);
  assert.equal(far.water.count,1);
  camera.position.set(pool.x,pool.y+7,pool.z);props.updateCamera(camera);await turn();
  assert.equal(pair().solid,far.solid,'waiting for the next solid must preserve the admitted pair');
  publish(offers[1]);await turn();
  const near=pair();assert.equal(near.solid.geometry.index.count,lods[0].index.count);
  assert.deepEqual(placement(near.water),expectedWater);
  assert.deepEqual(placement(near.solid),expectedWater);
  assert.equal(near.water.count,1);
  assert.equal(near.water.material,far.water.material);
  assert.deepEqual(near.water.geometry.attributes.wgChunkClip.array,farClip);
  camera.position.fromArray(eye);props.updateCamera(camera);await turn();publish(offers[2]);await turn();
  const returned=pair();
  assert.equal(returned.solid.geometry.index.count,lods[2].index.count);
  assert.deepEqual(placement(returned.water),expectedWater);
  const retained=props.prepareRevision({cx:0,cz:-1,instances:structuredClone(lists)},2,{epoch:'pond',sequence:2},
   {publicationOrder:2,retainUnchangedSlots:true}).participant();
  assert.equal(retained.object.children.length,0);
  assert(retained.preparationObjects().includes(returned.water.parent));
  retained.activate();retained.attach();const effects=retained.finalize();effects.retire();effects.notify();
  assert.deepEqual(pair(),returned);
  state.suppressed=[pool.id];props.sync(3);await turn();
  assert.deepEqual(errors,[]);
  assert.equal(pair().water.count,0);
  assert.equal(pair().solid.count,0);
 }finally{props.dispose();}
});
