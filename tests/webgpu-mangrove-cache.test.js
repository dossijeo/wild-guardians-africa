import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {BufferGeometry, Mesh, MeshBasicMaterial, Scene, Texture, Vector2} from 'three';
import {uniform} from 'three/tsl';
import {createMangroveCache} from '../src/rendering/webgpu-mangrove-cache.js';
import {createSpatialWorld} from '../src/world/wild-engine/spatial-world.js';
import {createMangroveBankDerivation} from '../src/rendering/mangrove-bank-derivation.js';

test('native derivation reproduces the installed bank, including its overlap with the next region', async () => {
  const read = path => readFile(new URL(path, import.meta.url));
  const module = await WebAssembly.compile(await read('../src/world/wild-engine/spatial-savanna.wasm'));
  const save = JSON.parse(gunzipSync(await read('../docs/qa/visual-parity-20261203/saves/manglares.json.gz')));
  const reference = JSON.parse(await read('../docs/qa/visual-parity-20261203/mangrove/substrate-inputs.json'));
  const core = createSpatialWorld(module);
  core.restoreState(save.workerNativeAuthorityCheckpoint.spatialState, 2, 0);
  const state = core.terrainState(), derive = createMangroveBankDerivation(createSpatialWorld(module));
  const bank = derive(state, 2, 0), neighbor = derive(state, 3, 0);
  assert.deepEqual(Buffer.from(bank), Buffer.from(reference.bank,'base64'));
  for (let z=0; z<35; z++)
    assert.deepEqual(bank.slice(z*35+32,z*35+35), neighbor.slice(z*35,z*35+3));
  const revised = {...state, settlements:[...state.settlements,{x:92,z:8,hx:10,hz:8}]};
  assert.notDeepEqual(derive(revised, 2, 0), bank);
  assert.deepEqual(derive(state, 2, 0), bank);
});

test('a discarded capture cannot complete a region bake, and an older draw cannot complete its replacement', () => {
  const atlas = new Texture(), seed = uniform(new Vector2());
  const cache = createMangroveCache({moss:atlas,soil:atlas,seed,scale:.115});
  const payload = {cx:2,cz:0,groundMask:new Uint8Array(35*35*4)}, bank=new Uint8Array(35*35);
  const first=new MeshBasicMaterial(), second=new MeshBasicMaterial();
  cache.attach(first,payload,bank);
  const scene=new Scene(), geometry=new BufferGeometry(), mesh=new Mesh(geometry,first);
  scene.add(mesh);
  const original={}, draws=[];
  let current=original;
  const renderer={getRenderTarget:()=>current,setRenderTarget:value=>{current=value;},render:()=>draws.push(current.texture)};
  cache.render(renderer,scene,4);
  cache.presented(3);
  assert.equal(cache.status().completed,0);
  cache.render(renderer,scene,5);
  assert.deepEqual(draws,[first.substrate,first.substrate]);
  cache.attach(second,payload,bank);
  assert.notEqual(first.substrate,second.substrate);
  mesh.material=second;
  cache.render(renderer,scene,6);
  cache.presented(5);
  assert.equal(cache.status().pending,2);
  first.dispose();
  cache.presented(6);
  assert.deepEqual(cache.status(),{pending:0,completed:1});
  cache.render(renderer,scene,7);
  assert.equal(draws.length,3);
  assert.equal(draws[2],second.substrate);
  assert.equal(current,original);
  second.dispose();atlas.dispose();geometry.dispose();
});
