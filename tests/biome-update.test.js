import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {TerrainField,scatterWorld} from '../src/world/terrain.js';
import {buildGroundMask417} from '../src/rendering/ground-mask.js';
import {chunkBounds} from '../src/rendering/water-source.js';
import {BiomeGround} from '../src/rendering/biome-ground.js';
import {AfricanToon} from '../src/rendering/african-toon.js';
import {updateGroundQuality} from '../src/rendering/render-quality.js';
import {Navigation} from '../src/world/navigation.js';

const source=readFileSync('references/extracted/Bioma_Lab_V4_1_10_3_Manglar_Barro_Humedo/script-28.js','utf8');
const fragment=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b));
// The lab has square corners. For the current village pad, measure the distance
// to the nearest point of its inset rectangle, then add a 3 m round border.
function villageBlend(site,x,z){
  const c=Math.cos(site.yaw),s=Math.sin(site.yaw),dx=x-site.x,dz=z-site.z;
  const u=Math.abs(dx*c-dz*s),v=Math.abs(dx*s+dz*c);
  const nearestX=Math.min(u,site.hx-3),nearestZ=Math.min(v,site.hz-3);
  const edge=Math.hypot(u-nearestX,v-nearestZ)-3;
  const t=Math.max(0,Math.min(1,edge/6));
  return 1-t*t*(3-2*t);
}
const native=Function('settlementBlend410','const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t;'+fragment('const smooth=','const BIOMES=')+fragment('function findSettlementSite(','function installSettlement(')+fragment('function canyonFrame(','function mm(')+fragment('function groundWear417(','function setGround417(')+'return {TerrainField,scatterWorld,buildGroundMask417};')(villageBlend);
const ids=['savanna','grand_river','mangrove','volcanoes','canyons','desert'];

test('a saved pad keeps the six metre shoulder on axis and rounds the corners',()=>{
  const settlementSite={x:0,z:0,y:3,yaw:0,hx:14,hz:14};
  const field=new TerrainField({seed:'712',biome:'savanna',relief:1,river:true,settlementSite});
  assert.equal(field.height(14,0),3);
  assert.equal(field.height(20,0),field.naturalHeight(20,0));
  assert.equal(field.height(19,19),field.naturalHeight(19,19));
  const corner=field.height(14,14),base=field.naturalHeight(14,14);
  assert.ok(corner>Math.min(3,base)&&corner<Math.max(3,base));
});

test('map, placement and RGBA context match lab recipes with rounded village pads in all six biomes',()=>{
  for(const biome of ids){
    const profile=JSON.parse(readFileSync('public/content/biome-'+biome+'.json')).profile;
    const config={seed:'712',biome,relief:1,density:1,river:true,n:1,layers:Array(6).fill(true),settlementSite:{x:60,z:0,y:3,yaw:.35,hx:14,hz:14,clearRadius:19,softRadius:25,haloRadius:32}};
    const field=new TerrainField(config),reference=new native.TerrainField(config);
    for(const [cx,cz] of [[0,0],[1,0],[-1,1]]){
      const bo=chunkBounds(cx,cz);
      for(let z=bo.minZ;z<=bo.maxZ;z+=4)for(let x=bo.minX;x<=bo.maxX;x+=4){assert.equal(field.height(x,z),reference.height(x,z));assert.deepEqual(field.waterInfo(x,z),reference.waterInfo(x,z));}
      assert.deepEqual(scatterWorld({...config,cx,cz},profile,field),native.scatterWorld({...config,cx,cz},profile,reference));
      assert.deepEqual(buildGroundMask417(config,profile,field,bo),native.buildGroundMask417(config,profile,reference,bo));
    }
  }
});

test('context halos share exact world samples across positive and negative chunk seams',()=>{
  const profile=JSON.parse(readFileSync('public/content/biome-mangrove.json')).profile;
  const field=new TerrainField({seed:'712',biome:'mangrove',relief:1,river:true});
  for(const cx of [-2,-1,0,1]){
    const a=buildGroundMask417(field.c,profile,field,chunkBounds(cx,0)),b=buildGroundMask417(field.c,profile,field,chunkBounds(cx+1,0));
    for(let z=0;z<35;z++)for(let x=0;x<3;x++)assert.deepEqual(a.slice((z*35+x+32)*4,(z*35+x+33)*4),b.slice((z*35+x)*4,(z*35+x+1)*4));
  }
});

test('ground material retains packed maps and masks across live quality changes and releases them once',()=>{
  const ground=new BiomeGround();ground.field=new TerrainField({seed:'712',biome:'mangrove',relief:1,river:true});ground.profile=JSON.parse(readFileSync('public/content/biome-mangrove.json')).profile;ground.tile={scale:.115,blend:1,normalBoost:1.3,relief:.18};ground.textures=Array.from({length:3},()=>new THREE.Texture());
  const material=new THREE.MeshStandardMaterial();material.userData.toonGround=true;ground.attach(material,-1,0);
  const mask=material.userData.biomeGround.uGroundMask.value;let disposed=0;mask.addEventListener('dispose',()=>disposed++);
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(),material),toon=new AfricanToon();toon.material(material);const shader={uniforms:{},...THREE.ShaderLib.standard};material.onBeforeCompile(shader,{});
  assert.equal(shader.uniforms.uGroundARH.value,ground.textures[2]);assert.ok(shader.fragmentShader.includes('groundMaterial417(vToonWorld'));assert.ok(shader.fragmentShader.includes('mudWet'));assert.equal(shader.uniforms.uGroundRect.value.x,-72);
  updateGroundQuality([mesh],'muy_baja');assert.equal(disposed,0);assert.equal(mesh.material.userData.biomeGround.uGroundMask.value,mask);
  mesh.material.dispose();assert.equal(disposed,1);ground.dispose();assert.equal(disposed,1);mesh.geometry.dispose();
});

test('unmapped horizon ground reuses a neutral sampler without running the JS terrain recipe',()=>{
  const ground=new BiomeGround();
  ground.field={seed:712,c:{biome:'savanna'},surface(){throw Error('No JS terrain query');}};
  ground.profile=JSON.parse(readFileSync('public/content/biome-savanna.json')).profile;
  ground.tile={scale:.1,blend:1,normalBoost:1};
  ground.textures=Array.from({length:3},()=>new THREE.Texture());
  const first=new THREE.MeshStandardMaterial(),second=new THREE.MeshStandardMaterial();
  ground.attach(first,0,0,null,{mapped:false});
  ground.attach(second,1,0,null,{mapped:false});
  assert.equal(first.userData.biomeGround.uGroundMapped.value,0);
  assert.equal(first.userData.biomeGround.uGroundMask.value,
    second.userData.biomeGround.uGroundMask.value);
  assert.equal(first.userData.biomeGround.uGroundMask.value.image.width,1);
  assert.equal(ground.masks.size,0);
  let disposed=0;ground.unmappedMask.addEventListener('dispose',()=>disposed++);
  first.dispose();second.dispose();assert.equal(disposed,0);
  ground.dispose();assert.equal(disposed,1);
});

test('new terrain pad survives navigation recreation while an earlier snapshot keeps its original field',()=>{
  const profile=JSON.parse(readFileSync('public/content/biome-savanna.json')).profile;
  const state={terrainVersion:'4.1.10.3',navigationVersion:1,suppressed:[],structures:[],spells:[],villages:[{id:'v',x:60,z:0,buildings:[{kind:'house',x:60,z:0,radius:3}]}]};
  const nav=new Navigation('712','sabana',profile);nav.setState(state);const saved=structuredClone(state),again=new Navigation('712','sabana',profile);again.setState(saved);assert.deepEqual(saved,state);assert.deepEqual(again.config,nav.config);assert.equal(nav.field.height(60,0),state.villages[0].terrainSite.y);
  const old=structuredClone(state);delete old.terrainVersion;delete old.villages[0].terrainSite;const legacy=new Navigation('712','sabana',profile);legacy.setState(old);assert.equal(legacy.config.settlementSite,undefined);assert.equal(legacy.field.height(60,0),legacy.field.naturalHeight(60,0));
});
