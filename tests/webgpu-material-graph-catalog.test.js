import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {MeshBasicNodeMaterial,WebGPURenderer} from 'three/webgpu';
import {characterColorRecipe,progressiveCharacterColorGraph,structureColorRecipe,structureColorGraph,waterColorRecipe,lavaColorRecipe,beastToonRecipe,guardianSurfaceRecipe,vertexTerrainRecipe,bakedWalkRecipe,biomeSurfaceRecipe,mangroveGroundRecipe,savannaGroundRecipe,vfxPassRecipe,auxiliaryPassRecipe,authoredDeformationRecipe} from '../src/rendering/webgpu-material-graph-catalog.js';
import {createWebGpuGuardianStyle} from '../src/rendering/webgpu-guardian-material.js';

test('VFX recipes describe their real depth and non-casting contracts',()=>{for(const name of ['geometry','blessing','smoke']){const recipe=vfxPassRecipe(name);assert.equal(recipe.structural.state.depthWrite,false);assert.equal(recipe.passes.shadow,'mesh-does-not-cast');}assert.equal(vfxPassRecipe('debris').passes.depth,'color-depth-write');assert.equal(vfxPassRecipe('blessing').structural.state.blending,THREE.AdditiveBlending);assert.throws(()=>vfxPassRecipe('unknown'),/Invalid/);});
test('auxiliary recipes distinguish reduction, transparent ripples and opaque instanced shadow casters',()=>{const hiz=auxiliaryPassRecipe('hiz'),ripple=auxiliaryPassRecipe('ripple'),wall=auxiliaryPassRecipe('wallFragments');assert.equal(hiz.structural.state.depthTest,false);assert.equal(hiz.structural.state.depthWrite,false);assert.equal(ripple.structural.state.depthWrite,false);assert.equal(wall.passes.shadow,'standard-instanced');assert.equal(wall.structural.state.roughness,.92);assert.throws(()=>auxiliaryPassRecipe('unknown'),/Invalid/);});
test('authored deformations retain source ownership and distinguish all passes',()=>{const material=new THREE.MeshStandardMaterial(),other=new THREE.MeshStandardMaterial(),crop=authoredDeformationRecipe('crop',material),bridge=authoredDeformationRecipe('crop-bridge',material),center=authoredDeformationRecipe('center-destruction',material);assert.notEqual(crop.key,bridge.key);assert.notEqual(crop.key,authoredDeformationRecipe('crop',other).key);assert.equal(bridge.structural.state.alphaTest,0);assert.equal(center.passes.shadow,'mesh-does-not-cast');assert.ok(crop.dynamic.includes('growth'));material.needsUpdate=true;assert.notEqual(crop.key,authoredDeformationRecipe('crop',material).key);material.dispose();other.dispose();});

test('mangrove ground recipes retain bound atlas identity and embedded tile parameters',()=>{
 const textures=[new THREE.Texture(),new THREE.Texture(),new THREE.Texture()],args={textures,scale:.1,normalBoost:.6},first=mangroveGroundRecipe(args);
 assert.equal(first.key,mangroveGroundRecipe(args).key);assert.notEqual(first.key,mangroveGroundRecipe({...args,scale:.2}).key);assert.notEqual(first.key,mangroveGroundRecipe({...args,textures:[new THREE.Texture(),...textures.slice(1)]}).key);assert.equal(first.structural.state.side,THREE.DoubleSide);assert.equal(first.passes.depth,'color-pass');
});

test('color recipes separate graph structure from dynamic material data',()=>{
 const a=new THREE.Texture(),b=new THREE.Texture();b.wrapS=THREE.RepeatWrapping;b.magFilter=THREE.NearestFilter;b.minFilter=THREE.NearestFilter;b.anisotropy=4;
 const first=characterColorRecipe(a),second=characterColorRecipe(b);assert.notEqual(first.key,second.key);assert.notEqual(progressiveCharacterColorGraph(a),progressiveCharacterColorGraph(b));assert.deepEqual(first.dynamic,['map','color','_wgTextureBlend']);assert.ok(Object.isFrozen(first.structural.binding));
 b.wrapS=a.wrapS;b.magFilter=a.magFilter;b.minFilter=a.minFilter;b.anisotropy=a.anisotropy;assert.equal(first.key,characterColorRecipe(b).key);b.channel=1;assert.notEqual(first.key,characterColorRecipe(b).key);assert.notEqual(progressiveCharacterColorGraph(a),progressiveCharacterColorGraph(b));b.channel=0;b.colorSpace=THREE.SRGBColorSpace;assert.notEqual(first.key,characterColorRecipe(b).key);
 const cube=new THREE.CubeTexture();assert.notEqual(first.key,characterColorRecipe(cube).key);a.dispose();b.dispose();cube.dispose();
});

test('structure recipe distinguishes vertex color layouts and keeps per-material inputs',()=>{
 const rgb=structureColorRecipe(3),rgba=structureColorRecipe(4);assert.notEqual(rgb.key,rgba.key);assert.deepEqual(rgb.dynamic,['map','_wgTextureBlend']);assert.equal(structureColorGraph(3),structureColorGraph(3));assert.notEqual(structureColorGraph(3),structureColorGraph(4));assert.throws(()=>structureColorRecipe(2),/layout/);
});

test('nearest and repeat sampling can generate a different WebGPU shader',()=>{
 const canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}},renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;const a=new THREE.Texture(),b=new THREE.Texture();b.wrapS=THREE.RepeatWrapping;b.minFilter=THREE.NearestFilter;b.magFilter=THREE.NearestFilter;const geometry=new THREE.PlaneGeometry();geometry.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(16).fill(1),4));geometry.setAttribute('wgOriginalColor',new THREE.Float32BufferAttribute(new Float32Array(16).fill(1),4));const output=[];
 try{for(const map of [a,b]){const material=new MeshBasicNodeMaterial({map});material._wgTextureBlend=.5;material.colorNode=progressiveCharacterColorGraph(map);const builder=renderer.backend.createNodeBuilder(new THREE.Mesh(geometry,material),renderer);builder.scene=new THREE.Scene();builder.camera=new THREE.PerspectiveCamera();builder.build();output.push(builder.fragmentShader);material.dispose();}assert.notEqual(output[0],output[1]);assert.match(output[0],/textureSample/);assert.match(output[1],/textureLoad/);}finally{geometry.dispose();a.dispose();b.dispose();}
});

test('anisotropy leaves generated WebGPU color code unchanged while sampler policy remains separate',()=>{
 const canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}},renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;const a=new THREE.Texture(),b=new THREE.Texture();b.anisotropy=4;const geometry=new THREE.PlaneGeometry();geometry.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(16).fill(1),4));geometry.setAttribute('wgOriginalColor',new THREE.Float32BufferAttribute(new Float32Array(16).fill(1),4));const output=[];
 try{assert.equal(characterColorRecipe(a).key,characterColorRecipe(b).key);assert.notEqual(characterColorRecipe(a).sampler.anisotropy,characterColorRecipe(b).sampler.anisotropy);for(const map of [a,b]){const material=new MeshBasicNodeMaterial({map});material._wgTextureBlend=.5;material.colorNode=progressiveCharacterColorGraph(map);const builder=renderer.backend.createNodeBuilder(new THREE.Mesh(geometry,material),renderer);builder.scene=new THREE.Scene();builder.camera=new THREE.PerspectiveCamera();builder.build();output.push(builder.fragmentShader);material.dispose();}assert.equal(output[0],output[1]);}finally{geometry.dispose();a.dispose();b.dispose();}
});

test('water recipe separates graph inputs from clipping state and shadow-light identity',()=>{
 const sun=new THREE.DirectionalLight(),otherSun=new THREE.DirectionalLight(),base={offset:[1,2],palette:[[.1,.2,.3]],sun},plain=waterColorRecipe(base),clipped=waterColorRecipe({...base,clip:true}),other=waterColorRecipe({...base,sun:otherSun}),reflected=waterColorRecipe({...base,reflection:true});assert.equal(plain.graphKey,clipped.graphKey);assert.notEqual(plain.key,clipped.key);assert.notEqual(plain.graphKey,other.graphKey);assert.notEqual(plain.graphKey,reflected.graphKey);assert.equal(plain.passes.depth,'color-pass');assert.equal(clipped.passes.depth,'color-pass-chunk-clip');assert.ok(plain.dynamic.includes('clock'));assert.ok(plain.dynamic.includes('palette'));assert.equal(plain.graphKey,waterColorRecipe({...base,offset:[9,8],palette:[[.4,.5,.6]]}).graphKey);
});
test('lava recipe keeps clipped material state distinct while sharing its color graph',()=>{const options={offset:[1,2],palette:[[.1,.2,.3]]},plain=lavaColorRecipe(options),clipped=lavaColorRecipe({...options,clip:true});assert.equal(plain.graphKey,clipped.graphKey);assert.notEqual(plain.key,clipped.key);assert.deepEqual(plain.dynamic,['clock','palette','offset']);assert.equal(plain.graphKey,lavaColorRecipe({...options,offset:[4,5]}).graphKey);assert.equal(plain.passes.shadow,'fluid-mesh-does-not-cast');assert.equal(clipped.structural.state.alphaTest,.35);});
test('beast toon recipe separates fur and shadows from lighting data',()=>{const base=beastToonRecipe(),fur=beastToonRecipe({fur:true}),shadow=beastToonRecipe({shadow:true});assert.notEqual(base.key,fur.key);assert.notEqual(base.key,shadow.key);assert.deepEqual(fur.structural.attributes,['wgFurLight:float']);assert.deepEqual(base.dynamic,['diffuseColor','night','sun']);assert.equal(base.passes.depth,'host-must-preserve-position-and-coverage');});
test('guardian uses the catalogued render state while gestures update uniforms',()=>{const recipe=guardianSurfaceRecipe(),style=createWebGpuGuardianStyle(),material=new MeshBasicNodeMaterial();try{style.configure(material);for(const [key,value] of Object.entries(recipe.structural.state))assert.equal(material[key],value);const output=material.outputNode,version=material.version;style.update({state:{day:1,time:10},age:.5,originY:0,modelBottom:-1,modelHeight:3,impact:.4,kind:'attack'});style.update({state:{day:1,time:310},age:1,originY:1,modelBottom:-1,modelHeight:3,impact:.4,kind:'shield'});assert.equal(material.outputNode,output);assert.equal(material.version,version);assert.ok(recipe.dynamic.includes('dissolve'));}finally{material.dispose();}});
test('Canyon terrain recipes cast the back faces used by the approved PCF shadow map',()=>{
 const textures=Array.from({length:6},()=>new THREE.Texture());
 try{
  const args={textures:textures.slice(0,3),scale:1,normalBoost:1,relief:1,shadows:true};
  const mapped=savannaGroundRecipe({...args,canyonLayers:textures.slice(3)});
  const fallback=vertexTerrainRecipe({castGroundShadow:true,shadows:true});
  for(const recipe of [mapped,fallback]){
   assert.equal(recipe.structural.state.side,THREE.DoubleSide);
   assert.equal(recipe.structural.state.shadowSide,THREE.BackSide);
   assert.equal(recipe.passes.shadow,'back-face-depth');
  }
  for(const recipe of [savannaGroundRecipe(args),savannaGroundRecipe({...args,riverLayers:textures.slice(3)}),vertexTerrainRecipe({shadows:true})]){
   assert.equal(recipe.structural.state.shadowSide,undefined);
   assert.equal(recipe.passes.shadow,'terrain-mesh-does-not-cast');
  }
 }finally{textures.forEach(t=>t.dispose());}
});
test('default terrain state distinguishes shadow code and preserves vertex colors',()=>{const plain=vertexTerrainRecipe(),shadow=vertexTerrainRecipe({shadows:true});assert.notEqual(plain.key,shadow.key);assert.equal(shadow.structural.state.vertexColors,true);assert.equal(shadow.structural.state.side,THREE.DoubleSide);assert.ok(shadow.dynamic.includes('vertexColor'));assert.equal(shadow.passes.shadow,'terrain-mesh-does-not-cast');});
test('baked walk recipe distinguishes texture and timing sources from per-instance values',()=>{const a=new THREE.DataTexture(new Float32Array(4),1,1,THREE.RGBAFormat,THREE.FloatType),b=new THREE.DataTexture(new Float32Array(4),1,1,THREE.RGBAFormat,THREE.FloatType);try{const base=bakedWalkRecipe({texture:a});assert.notEqual(base.key,bakedWalkRecipe({texture:b}).key);assert.notEqual(base.key,bakedWalkRecipe({texture:a,clock:true}).key);assert.ok(base.dynamic.includes('bind'));assert.ok(base.dynamic.includes('phaseOffset'));assert.deepEqual(base.structural.attributes,['skinIndex:uvec4','skinWeight:vec4']);assert.equal(base.passes.shadow,'host-must-preserve-position-and-coverage');}finally{a.dispose();b.dispose();}});
test('biome surface recipe makes clip, instance layout and shadow coverage structural',()=>{const map=new THREE.Texture();try{const plain=biomeSurfaceRecipe({map}),clip=biomeSurfaceRecipe({map,clip:true,shadowCutout:true}),cutout=biomeSurfaceRecipe({map,shadowCutout:true}),attribute=biomeSurfaceRecipe({map,instanceContract:'attributes'});assert.notEqual(plain.key,clip.key);assert.notEqual(plain.key,cutout.key);assert.notEqual(plain.key,attribute.key);assert.equal(plain.structural.nodeMaterial,false);assert.equal(cutout.structural.nodeMaterial,true);assert.equal(clip.passes.shadow,'catalog-cutout');assert.equal(plain.passes.shadow,'unsupported-alpha-map-without-cutout');assert.ok(plain.dynamic.includes('roughness'));}finally{map.dispose();}});
