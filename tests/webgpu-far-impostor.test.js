import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {MeshStandardNodeMaterial,WebGPURenderer} from 'three/webgpu';
import {float} from 'three/tsl';
import {configureWebGpuFarModelCoverage,createWebGpuFarImpostor} from '../src/rendering/webgpu-far-impostor.js';

test('real far atlases build 8 by 8 TSL billboard with smooth coverage and owned instances',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../public/content/far-vegetation.json',import.meta.url),'utf8')),metadata=manifest.biomes.savanna[0],day=new THREE.Texture(),night=new THREE.Texture(),trees=[{id:'a',x:100,y:2,z:-50,yaw:.7,sx:2,sy:1.5,sz:.5},{id:'b',x:103,y:3,z:-53,yaw:-.2,scale:1}];
 const item=createWebGpuFarImpostor({metadata,day,night,trees}),mesh=item.mesh,canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}},renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;
 try{assert.equal(mesh.geometry.instanceCount,2);assert.equal(day.colorSpace,THREE.SRGBColorSpace);assert.equal(day.premultiplyAlpha,false);assert.equal(mesh.visible,false);assert.equal(mesh.castShadow,false);assert.equal(mesh.geometry.getAttribute('wgFarBase').getX(0),100);assert.equal(mesh.geometry.getAttribute('wgFarScale').getZ(0),.5);item.setNight(.5);assert.equal(item.phase.value,.5);assert.equal(item.setEnabled('b',false),true);assert.equal(mesh.geometry.getAttribute('wgFarReady').getX(1),0);assert.equal(item.setEnabled('missing',false),false);
 assert.deepEqual(mesh.material._wgFarAnchor.toArray(),metadata.localBase);
 assert.equal(item.fade.material._wgFarAnchor,mesh.material._wgFarAnchor);
 const builder=renderer.backend.createNodeBuilder(mesh,renderer);builder.scene=new THREE.Scene();builder.camera=new THREE.PerspectiveCamera();builder.build();assert.match(builder.vertexShader,/wgFarBase/);assert.match(builder.vertexShader,/wgFarRadius/);assert.match(builder.vertexShader,/wgFarYaw/);assert.equal((builder.fragmentShader.match(/textureSample\(/g)??[]).length,8);assert.match(builder.fragmentShader,/0\.999/);assert.match(builder.fragmentShader,/discard/);
 const fade=renderer.backend.createNodeBuilder(item.fade,renderer);
 fade.scene=builder.scene;fade.camera=builder.camera;fade.build();
 assert.equal(item.fade.material.transparent,true);assert.equal(item.fade.material.depthWrite,false);
 assert.equal((fade.fragmentShader.match(/textureSample\(/g)??[]).length,8);
 assert.match(fade.fragmentShader,/0\.002/);assert.match(fade.fragmentShader,/0\.999/);
 assert.equal(renderer.outputColorSpace,THREE.SRGBColorSpace);
 assert.match(builder.fragmentShader,/smoothstep\(\s*90\.0,\s*480\.0/);
 assert.match(builder.fragmentShader,/sRGBTransferEOTF/);
 renderer.outputColorSpace=THREE.LinearSRGBColorSpace;
 const direct=renderer.backend.createNodeBuilder(mesh,renderer);
 direct.scene=builder.scene;direct.camera=builder.camera;direct.build();
 assert.match(direct.fragmentShader,/sRGBTransferOETF/);
 assert.doesNotMatch(direct.fragmentShader,/sRGBTransferEOTF/);
 assert.equal((direct.fragmentShader.match(/textureSample\(/g)??[]).length,8);
 }finally{item.dispose();day.dispose();night.dispose();}
});

test('the production manifest uses the supported atlas format in all six biomes',async()=>{const manifest=JSON.parse(await readFile(new URL('../public/content/far-vegetation.json',import.meta.url),'utf8'));assert.equal(Object.keys(manifest.biomes).length,6);for(const entries of Object.values(manifest.biomes))for(const m of entries){assert.equal(m.views,8);assert.equal(m.rotationViews,8);assert.equal(m.viewResolution,128);assert.equal(m.prelitAlphaEncoding,'srgb-encoded-linear-premultiplied');}});

test('candidate 3D coverage composes with existing opacity and preserves the alpha cutout in the opaque draw',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../public/content/far-vegetation.json',import.meta.url),'utf8')),day=new THREE.Texture(),night=new THREE.Texture(),item=createWebGpuFarImpostor({metadata:manifest.biomes.savanna[0],day,night,trees:[{id:'a',x:0,y:0,z:0,yaw:0,scale:1}]}),material=new MeshStandardNodeMaterial({alphaTest:.35}),original=float(.5);material.opacityNode=original;configureWebGpuFarModelCoverage(material);const canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}},renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;
 try{const builder=renderer.backend.createNodeBuilder(new THREE.Mesh(item.mesh.geometry,material),renderer);builder.scene=new THREE.Scene();builder.camera=new THREE.PerspectiveCamera();builder.build();assert.match(builder.vertexShader,/wgFarBase/);assert.match(builder.vertexShader,/wgFarRadius/);assert.match(builder.fragmentShader,/0\.999/);assert.match(builder.fragmentShader,/discard/);assert.match(builder.fragmentShader,/0\.5/);assert.equal(material.opacityNode,original);}finally{material.dispose();item.dispose();day.dispose();night.dispose();}
});

test('far atlas inputs reject invalid ranges, duplicates and incompatible encoding',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../public/content/far-vegetation.json',import.meta.url),'utf8')),metadata=manifest.biomes.savanna[0],day=new THREE.Texture(),night=new THREE.Texture(),tree={id:'a',x:0,y:0,z:0,yaw:0,scale:1};
 try{assert.throws(()=>createWebGpuFarImpostor({metadata:{...metadata,localBase:[0,NaN,0]},day,night,trees:[tree]}),/far atlas anchor/);assert.throws(()=>createWebGpuFarImpostor({metadata,day,night,trees:[tree,tree]}),/far impostor/);assert.throws(()=>createWebGpuFarImpostor({metadata,day,night,trees:[tree],radii:[0]}),/far impostor/);assert.throws(()=>createWebGpuFarImpostor({metadata:{...metadata,rotationViews:1},day,night,trees:[]}),/far impostor/);assert.throws(()=>createWebGpuFarImpostor({metadata,day,night,trees:[tree],start:90,end:60}),/far impostor/);}finally{day.dispose();night.dispose();}
});

test('different atlases, dimensions, night phases and ranges reuse far shader identities',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../public/content/far-vegetation.json',import.meta.url),'utf8')),textures=Array.from({length:4},()=>new THREE.Texture()),trees=[{id:'a',x:0,y:0,z:0,yaw:0,scale:1}],one=createWebGpuFarImpostor({metadata:manifest.biomes.savanna[0],day:textures[0],night:textures[1],trees}),two=createWebGpuFarImpostor({metadata:{...manifest.biomes.savanna[0],impostorWidth:17},day:textures[2],night:textures[3],trees,start:20,end:40});
 const a=new MeshStandardNodeMaterial({alphaTest:.35}),b=new MeshStandardNodeMaterial({alphaTest:.35});
 try{for(const key of ['positionNode','colorNode','opacityNode'])assert.equal(one.mesh.material[key],two.mesh.material[key]);assert.equal(one.mesh.material.customProgramCacheKey(),two.mesh.material.customProgramCacheKey());two.setNight(.8);assert.equal(one.phase.value,0);assert.equal(two.phase.value,.8);assert.notEqual(one.mesh.material._wgFarDay,two.mesh.material._wgFarDay);assert.equal(two.mesh.material._wgFarSize.x,17);configureWebGpuFarModelCoverage(a,{start:30,end:50});configureWebGpuFarModelCoverage(b,{start:60,end:90});assert.equal(a.opacityNode,b.opacityNode);assert.deepEqual(a._wgFarRange.toArray(),[30,50]);assert.deepEqual(b._wgFarRange.toArray(),[60,90]);}finally{one.dispose();two.dispose();a.dispose();b.dispose();for(const t of textures)t.dispose();}
});

test('Manglares impostors share the regional display fog through both coverage passes',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../public/content/far-vegetation.json',import.meta.url),'utf8'));
 const item=createWebGpuFarImpostor({metadata:manifest.biomes.mangrove[2],day:new THREE.Texture(),night:new THREE.Texture(),
  trees:[{id:'palm',x:0,y:0,z:-160,yaw:.5,scale:1}]});
 try{
  const {material}=item.mesh;
  assert.equal(item.fade.material._wgFarFog,material._wgFarFog);
  for(const phase of [0,.5,1,0]){
   item.setNight(phase);
   const expected=new THREE.Color('#b3b5c0').lerp(new THREE.Color('#3f4140'),phase).convertLinearToSRGB();
   assert.deepEqual(material._wgFarFog.toArray(),expected.toArray());
  }
  const renderer=new WebGPURenderer({canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}}});
  renderer.hasFeature=()=>true;
  for(const space of [THREE.SRGBColorSpace,THREE.LinearSRGBColorSpace]){
   renderer.outputColorSpace=space;
   for(const draw of [item.mesh,item.fade]){
    const builder=renderer.backend.createNodeBuilder(draw,renderer);
    builder.scene=new THREE.Scene();builder.camera=new THREE.PerspectiveCamera();builder.build();
    assert.match(builder.fragmentShader,/smoothstep\(\s*90\.0,\s*480\.0/);
    assert.equal((builder.fragmentShader.match(/textureSample\(/g)??[]).length,8);
   }
  }
 }finally{item.mesh.material._wgFarDay.dispose();item.mesh.material._wgFarNight.dispose();item.dispose();}
});
