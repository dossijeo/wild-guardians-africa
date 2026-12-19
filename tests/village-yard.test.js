import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BufferGeometry,Mesh} from 'three';
import {float} from 'three/tsl';
import {villageLayout} from '../src/world/villages.js';
import {createVillageYard,yardProfiles} from '../src/rendering/webgpu-village-yard.js';
import {vergeShapes} from '../src/rendering/webgpu-savanna-yard.js';
import {paintYard} from '../src/rendering/savanna-yard.js';

const culture=JSON.parse(readFileSync('public/content/villages.json'))[0];
const village={x:0,z:0,buildings:villageLayout(culture,0,0)};
function payload(){
 return {authority:'spatial-wasm',cx:0,cz:0,groundMask:new Uint8Array(35*35*4),
  terrain:{positions:new Float32Array(49*49*3)}};
}
test('Pebbles share lighting across seams, keeping the three triangles per side',()=>{
 for(const profile of Object.values(yardProfiles)){
  const {p,tints}=vergeShapes(profile)[1];
  const sides=profile.flowers===false?5:6,stones=profile.flowers===false?2:3;
  const first=p.length-9*3*sides*stones;
  assert.equal(first,(profile.flowers===false?20:profile.leafSize>1?81:53)*9);
  const seen=new Map();
  for(let i=first;i<p.length;i+=3){
   const key=p.slice(i,i+3).join(','),tone=tints.slice(i,i+3);
   if(seen.has(key))assert.deepEqual(seen.get(key),tone);
   seen.set(key,tone);
  }
  assert.equal(seen.size,(sides*2+1)*stones);
 }
});
const simplified={
 savanna:[7,8,9],grand_river:[7,8],desert:[6,8],canyons:[7],mangrove:[6,7],volcanoes:[7,9]
};
for(const biome of Object.keys(yardProfiles)){
 test(biome+' uses at most two batches and clears land, water and released terrain',()=>{
  const yard=createVillageYard(biome,village,721,float(0),float(1));
  assert.equal(createVillageYard(biome,null,721,float(0),float(1)),null);
  const land=new Mesh(new BufferGeometry()),p=payload();
  yard.attach(land,p);
  assert.equal(land.children.length,2);
  const root=land.children[0].geometry.attributes.meadowRoot;
  const x=root.getX(0),z=root.getZ(0);
  assert.ok(root.getW(0)>0);
  yard.sync({plants:[{x,z}]});
  assert.equal(root.getW(0),0);
  const water=new Mesh(new BufferGeometry());
  yard.attach(water,{...p,water:new Float32Array([-24,0,-24,24,0,-24,24,0,24,-24,0,-24,24,0,24,-24,0,24])});
  assert.equal(water.children.length,0);
  let removed=0;
  land.children.forEach(m=>m.geometry.addEventListener('dispose',()=>removed++));
  land.geometry.dispose();
  assert.equal(removed,2);
  yard.sync({});
  assert.equal(root.getW(0),0);
  yard.dispose();
 });
 test(biome+' plant LODs stay inside authored bounds, retain the atlas and use valid indices',()=>{
  const pack=JSON.parse(readFileSync('public/content/biome-'+biome+'.json'));
  const bin=readFileSync('public'+pack.binary.url);
  const arrays={'<f4':Float32Array,'<u2':Uint16Array,'<u4':Uint32Array};
  function array(d){return new arrays[d.type](bin.buffer,bin.byteOffset+d.offset,d.count);}
  assert.equal(pack.assets.length,20);
  for(const [slot,a] of pack.assets.entries()){
   for(const [level,l] of a.lods.entries()){
    const points=array(l.position),count=points.length/3,indices=array(l.index);
    assert.equal(array(l.normal).length,points.length);
    assert.equal(array(l.uv).length,count*2);
    assert.ok(indices.every(i=>i<count));
    if(!simplified[biome].includes(slot))continue;
    assert.equal(a.doubleSidedFoliage,true);
    assert.equal(l.vertices,count);
    assert.equal(l.triangles,indices.length/3);
    assert.ok(indices.length/3<=[220,50,26][level]);
    assert.ok(points.every((n,i)=>n>=a.min[i%3]-.00001&&n<=a.max[i%3]+.00001));
    assert.ok(array(l.uv).every(Number.isFinite));
   }
  }
 });
}
test('A horizontal river mesh may extend under dry terrain on both banks',()=>{
 const yard=createVillageYard('canyons',village,721,float(0),float(1));
 const p=payload(),g=new Mesh(new BufferGeometry());
 p.water=new Float32Array([-24,1,-24,24,1,-24,24,1,24,-24,1,-24,24,1,24,-24,1,24]);
 for(let z=0;z<49;z++)for(let x=0;x<49;x++){
  p.terrain.positions[(z*49+x)*3+1]=Math.min(1.16,Math.abs(x-24)*.16);
 }
 yard.attach(g,p);
 const roots=g.children[0].geometry.attributes.meadowRoot;
 let left=0,right=0;
 for(let i=0;i<roots.count;i++){
  assert.ok(roots.getY(i)>=1.03);
  if(roots.getX(i)<0)left++;else right++;
 }
 assert.ok(left>0&&right>0);
 g.geometry.dispose();
 yard.dispose();
});
test('Both banks keep their foundations inside the painted area',()=>{
 const buildings=[-10,10].flatMap(x=>[0,10,20,30,40].map(z=>({x,z,radius:3})));
 const f=paintYard({x:0,z:0,buildings},42,yardProfiles.canyons);
 for(const {x,z} of buildings){
  const u=Math.floor(((x-f.x)/f.span+.5)*f.size),v=Math.floor(((z-f.z)/f.span+.5)*f.size);
  assert.equal(f.pixels[(v*f.size+u)*4+1],255);
  assert.equal(f.pixels[(v*f.size+u)*4+3],255);
 }
});
