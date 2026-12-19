import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {TerrainField} from '../src/world/terrain.js';
import {createSpatialWorld} from '../src/world/wild-engine/spatial-world.js';

test('a hillside village keeps its foundations level and releases its corners before its sides',async()=>{
 const module=await WebAssembly.compile(await readFile(new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
 const world=createSpatialWorld(module);
 world.generate(712,0,0,'savanna');
 const points=[[11,9],[15,0],[15,13],[15,14],[18,10]];
 const natural=points.map(([x,z])=>world.surface(x,z));
 const level=world.setSettlement(0,0,12,10);
 const field=Object.create(TerrainField.prototype);
 field.settlementSite={x:0,z:0,hx:12,hz:10,y:level,yaw:0};
 const blends=points.map(([x,z],i)=>{
  field.naturalHeight=()=>natural[i];
  const y=world.surface(x,z);
  assert.ok(Math.abs(y-field.height(x,z))<1e-5);
  assert.ok(Math.abs(natural[i]-level)>.1);
  return (y-natural[i])/(level-natural[i]);
 });
 assert.equal(blends[0],1);
 assert.ok(Math.abs(blends[1]-.5)<1e-5);
 assert.ok(blends[2]>0&&blends[2]<.1);
 assert.equal(Math.abs(blends[3]),0);
 assert.equal(Math.abs(blends[4]),0);
});
