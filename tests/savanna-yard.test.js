import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {villageLayout} from '../src/world/villages.js';
import {paintYard} from '../src/rendering/savanna-yard.js';
import {createYardOccupancy} from '../src/rendering/yard-occupancy.js';
import {yardTufts} from '../src/rendering/webgpu-savanna-yard.js';

const villages=JSON.parse(readFileSync('public/content/villages.json'));
const village=payload=>({x:60,z:0,buildings:villageLayout(payload,60,0)});
const sample=(f,x,z)=>{
 const i=Math.floor(((x-f.x)/f.span+.5)*f.size);
 const j=Math.floor(((z-f.z)/f.span+.5)*f.size);
 return f.pixels.slice((i+j*f.size)*4,(i+j*f.size+1)*4);
};
test('Savanna yard uses the house hulls of every culture and leaves the boundary clear',()=>{
 assert.equal(paintYard(null,0),null);
 for(const payload of villages){
  const v=village(payload),before=JSON.stringify(v);
  const f=paintYard(v,985);
  assert.equal(JSON.stringify(v),before);
  assert.ok(sample(f,v.x,v.z)[0]>200);
  assert.equal(sample(f,v.x+39.8,v.z)[3],0);
  for(const b of v.buildings.filter(b=>b.footprint?.length)){
   const corner=b.footprint[0];
   assert.ok(sample(f,corner.x,corner.z)[1]>120,payload.id+' '+b.key);
  }
 }
});

test('Meadow instances avoid traffic and walls, with no simulation or pick geometry',()=>{
 const f=paintYard(village(villages[0]),985);
 const payload={cx:1,cz:0,authority:'spatial-wasm',groundMask:new Uint8Array(4900),terrain:{positions:new Float32Array(49*49*3)}};
 const [m,accent]=yardTufts(f,payload);
 assert.ok(accent.geometry.instanceCount>0);
 assert.ok(m.geometry.instanceCount>100);
 assert.equal(m.castShadow,false);
 const roots=m.geometry.attributes.meadowRoot;
 for(let i=0;i<roots.count;i++){
  const [traffic]=sample(f,roots.getX(i)+48,roots.getZ(i));
  assert.ok(traffic<=94);
 }
 assert.deepEqual(yardTufts(f,{...payload,cx:-12}),[]);
 accent.geometry.dispose();
 accent.material.dispose();
 m.geometry.dispose();
 m.material.dispose();
});
test('Confirmed crops and buildings clear the verge until their footprint is free',()=>{
 const field=paintYard(village(villages[0]),985);
 const payload={cx:1,cz:0,authority:'spatial-wasm',groundMask:new Uint8Array(4900),terrain:{positions:new Float32Array(49*49*3)}};
 const meshes=yardTufts(field,payload),m=meshes[0];
 const roots=m.geometry.attributes.meadowRoot;
 const x=roots.getX(0)+48,z=roots.getZ(0),scale=roots.getW(0);
 const owner=createYardOccupancy();
 owner.sync({plants:[{x,z}]});
 owner.add(m,1,0);
 assert.equal(roots.getW(0),0);
 const version=roots.version;
 owner.sync({plants:[{x,z,growth:.9}]});
 assert.equal(roots.version,version);
 owner.sync({plants:[{x,z,alive:false}]});
 assert.equal(roots.getW(0),scale);
 const center={kind:'center',x,z,culture:'mapungubwe'};
 owner.sync({structures:[center]});
 assert.equal(roots.getW(0),0);
 owner.sync({structures:[{...center,status:'ruined'}]});
 assert.equal(roots.getW(0),scale);
 for(const part of meshes){part.geometry.dispose();part.material.dispose();}
 owner.sync({structures:[center]});
 assert.equal(roots.getW(0),scale);
});
test('The three grass LOD chains fit the shared binary and retain authored bounds',()=>{
 const pack=JSON.parse(readFileSync('public/content/biome-savanna.json'));
 const bytes=readFileSync('public'+pack.binary.url);
 for(const a of pack.assets){
  for(const [j,lod] of a.lods.entries()){
   for(const [field,stride] of [['position',3],['normal',3],['uv',2],['index',1]]){
    const d=lod[field];
    assert.equal(d.count%(field==='index'?3:stride),0);
    if(field!=='index')assert.equal(d.count/stride,lod.position.count/3);
    assert.ok(d.offset+d.count*(d.type==='<u2'?2:4)<=bytes.length);
   }
   if(!a.slot.startsWith('plant_'))continue;
   assert.ok(a.doubleSidedFoliage);
   assert.equal(lod.vertices,lod.position.count/3);
   assert.equal(lod.triangles,lod.index.count/3);
   assert.ok(lod.triangles<=[180,50,26][j]);
   const xyz=new Float32Array(bytes.buffer,bytes.byteOffset+lod.position.offset,lod.position.count);
   const ids=new Uint16Array(bytes.buffer,bytes.byteOffset+lod.index.offset,lod.index.count);
   assert.ok(ids.every(id=>id<lod.vertices));
   assert.ok(xyz.every((n,i)=>n>=a.min[i%3]-.00001&&n<=a.max[i%3]+.00001));
  }
 }
});
