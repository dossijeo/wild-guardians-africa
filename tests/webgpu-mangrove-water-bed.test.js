import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {DataTexture, Vector3} from 'three';
import {texture, uniform} from 'three/tsl';
import {createSpatialWorld} from '../src/world/wild-engine/spatial-world.js';
import {createMangroveBankDerivation} from '../src/rendering/mangrove-bank-derivation.js';
import {createWebGpuWaterMaterial} from '../src/rendering/webgpu-water-material.js';

test('the mud worker can rebuild the approved optical bed from the confirmed wetland recipe and water triangles',async()=>{
  const read=path=>readFile(new URL(path,import.meta.url));
  const module=await WebAssembly.compile(await read('../src/world/wild-engine/spatial-savanna.wasm'));
  const save=JSON.parse(gunzipSync(await read('../docs/qa/visual-parity-20261203/saves/manglares.json.gz')));
  const source=createSpatialWorld(module), derive=createMangroveBankDerivation(createSpatialWorld(module));
  source.restoreState(save.workerNativeAuthorityCheckpoint.spatialState,2,0);
  if(source.selectChunk(2,0)<0)source.addChunk(2,0);
  const bed=derive.waterBed(source.terrainState(),2,0,source.chunkPayload().water);
  assert.deepEqual([bed.nx,bed.nz],[60,31]);
  assert.equal(createHash('sha256').update(bed.bytes).digest('hex'),'c79946328a40fb010e5c9da9389708fb9fb84bcc35c963bfd4133db54d7248ae');
});

test('each wet region owns its optical texture while sharing the water shader and clock',()=>{
  const atlas=new DataTexture(),clockNode=uniform(0);
  const environment={day:texture(atlas),dark:texture(atlas),slope:texture(atlas),blend:uniform(1),night:uniform(0),light:uniform(new Vector3(0,1,0))};
  const source=createWebGpuWaterMaterial({color:'#479A6C',seed:123,clockNode,environment,globalSurface:true,biome:'manglares'});
  const bed={nx:2,nz:2,width:1,height:1,minX:1,minZ:2,lo:.3,span:.4,bytes:new Uint8Array(16)};
  const first=source.userData.createRegionalWater(bed), next=source.userData.createRegionalWater({...bed,minX:49});
  assert.equal(source.transparent,false);
  assert.equal(first.transparent,true);
  assert.equal(first.depthWrite,false);
  assert.equal(first.colorNode,next.colorNode);
  assert.notEqual(first.colorNode,source.colorNode);
  assert.notEqual(first.bedMap,next.bedMap);
  assert.equal(next.bedBounds.x,49);
  let released=0;first.bedMap.addEventListener('dispose',()=>released++);
  next.dispose();assert.equal(released,0);
  first.dispose();assert.equal(released,1);
  assert.throws(()=>source.userData.createRegionalWater({...bed,nx:3}),/water bed/);
  source.dispose();atlas.dispose();
});
