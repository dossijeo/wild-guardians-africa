import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {WebGPURenderer} from 'three/webgpu';
import {uniform,float,shadow} from 'three/tsl';
import {createWebGpuGrassMaterial} from '../src/rendering/webgpu-grass-material.js';
import {packWebGpuStaticVertexLayout} from '../src/rendering/webgpu-static-vertex-layout.js';
import {createContinuousGrass} from '../src/rendering/continuous-grass.js';
import {approvedVisualSearch} from '../src/rendering/approved-visual-profile.js';
import {finalDaylightEnabled} from '../src/rendering/final-daylight.js';

test('ordinary Savanna and Grand River grass use their effective GLSL day and night endpoints',async t=>{
 const modules=JSON.parse(await readFile(new URL('../public/assets/visual-lab/continuous-grass/modules.json',import.meta.url),'utf8'));
 t.mock.method(globalThis,'fetch',async()=>({json:async()=>structuredClone(modules)}));
 const atlas=new THREE.Texture(),normal=uniform(new THREE.Vector3(0,1,0)),night=uniform(0),nightLight=uniform(1.55);
 const ground={uGroundDetailMap:{value:atlas},uGroundSeed:{value:new THREE.Vector2()},uGroundParams:{value:new THREE.Vector4(.1,0,0,0)}};
 const canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}};
 const renderer=new WebGPURenderer({canvas});renderer.outputColorSpace=THREE.LinearSRGBColorSpace;renderer.hasFeature=()=>true;
 try{
  for(const [biome,river] of [['sabana',false],['gran-rio',true]]){
   const visualSearch=approvedVisualSearch(biome),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera();
   const world={biomeGround:{},state:{biome,seed:712,plants:[],structures:[],events:[],sequence:0},scene,camera,visualSearch,quality:'media',
    toon:{uniforms:{},shadowUniforms:{},finalDaylight:finalDaylightEnabled(visualSearch)},
    terrainMeshes:[{material:{userData:{biomeGround:ground}}}],chunks:new Map(),nav:{obstacles:[]}};
   const coverage=await createContinuousGrass(world);
   const material=createWebGpuGrassMaterial({atlas,clock:uniform(0),seed:uniform(new THREE.Vector2()),scale:uniform(.1),spacing:uniform(1),
    far:uniform(48),wind:uniform(8),night,nightLight,exposure:uniform(1),sunDirection:normal,river,outputColorSpace:renderer.outputColorSpace});
   try{
    const source=coverage.meshes[0].mesh;
    const builder=renderer.backend.createNodeBuilder(new THREE.Mesh(source.geometry,material),renderer);
    builder.scene=scene;builder.camera=camera;builder.build();
    assert.match(source.material.fragmentShader,/<colorspace_fragment>/);
    assert.match(builder.fragmentShader,/sRGBTransferOETF/);
    const glsl=source.material.vertexShader,wgsl=builder.vertexShader;
    for(const pattern of [/vec3\s+dayShade=vec3\(([^)]+)\)/,/nightShade=vec3\(([^)]+)\)\*uNightLight/,
      /sun=mix\(vec3\(([^)]+)\)/,/sun=mix\(vec3\([^)]*\),vec3\(([^)]+)\)\*uNightLight/]){
     const tuple=glsl.match(pattern)?.[1];assert(tuple,`${biome}: missing ${pattern}`);
     const values=tuple.split(',').map(Number);
     const shaderTuples=Array.from(wgsl.matchAll(/vec3<f32>\(\s*([.\d]+)\s*,\s*([.\d]+)\s*,\s*([.\d]+)\s*\)/g),match=>match.slice(1).map(Number));
     assert(shaderTuples.some(row=>row.every((value,index)=>value===values[index])),`${biome}: missing lighting endpoint ${values}`);
    }
   }finally{coverage.dispose();material.dispose();}
  }
 }finally{atlas.dispose();}
});

test('authored grass deformation builds a WebGPU shader using shared bindings',()=>{
 const atlas=new THREE.Texture(),clock=uniform(0),material=createWebGpuGrassMaterial({atlas,clock,seed:uniform(new THREE.Vector2()),scale:uniform(.1),spacing:uniform(1),far:uniform(48),wind:uniform(8),night:uniform(0),nightLight:uniform(1),exposure:uniform(1),sunDirection:uniform(new THREE.Vector3(0,1,0)),shadowVisibility:float(1)}),geometry=new THREE.InstancedBufferGeometry();
 for(const [name,size] of [['position',3],['normal',3],['uv',2],['flatPosition',3],['bladeRoot',3],['flatNormal',3]])geometry.setAttribute(name,new THREE.Float32BufferAttribute(new Float32Array(size*3),size));for(const [name,size] of [['coverageAnchor',4],['coverageData',4],['coverageSlope',2]])geometry.setAttribute(name,new THREE.InstancedBufferAttribute(new Float32Array(size),size));geometry.instanceCount=1;packWebGpuStaticVertexLayout(geometry);
 const canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}},renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;try{const builder=renderer.backend.createNodeBuilder(new THREE.Mesh(geometry,material),renderer);builder.scene=new THREE.Scene();builder.camera=new THREE.PerspectiveCamera();builder.build();assert.match(builder.vertexShader,/coverageAnchor/);assert.match(builder.vertexShader,/sin\(/);assert.match(builder.vertexShader,/if\s*\(\s*\(\s*uv\.y\s*>=/);assert.doesNotMatch(builder.vertexShader,/f32\(\s*\(\s*uv\.y\s*>=/);assert.match(builder.vertexShader,/textureSampleLevel/);const attrs=builder.getAttributesArray().map(n=>n.node?.attribute??geometry.getAttribute(n.name)).filter(Boolean),buffers=new Set(attrs.map(a=>a.isInterleavedBufferAttribute?a.data:a));assert.ok(buffers.size<=8);}finally{geometry.dispose();material.dispose();atlas.dispose();}
});

test('grass supplies an instance-root world position to the shadow pass',()=>{
 const atlas=new THREE.Texture(),mat=createWebGpuGrassMaterial({atlas,clock:uniform(1),seed:uniform(new THREE.Vector2()),scale:uniform(1),spacing:uniform(1),far:uniform(48),wind:uniform(1),night:uniform(0),nightLight:uniform(1),exposure:uniform(1),sunDirection:uniform(new THREE.Vector3(0,1,0))});
 try{assert.ok(mat.receivedShadowPositionNode?.isNode);assert.ok(mat.positionNode?.isNode);assert.notEqual(mat.receivedShadowPositionNode,mat.positionNode);}finally{mat.dispose();atlas.dispose();}
});


test('grass graph builds with the shared directional shadow node',()=>{
 const atlas=new THREE.Texture(),light=new THREE.DirectionalLight();light.castShadow=true;
 const material=createWebGpuGrassMaterial({atlas,clock:uniform(0),seed:uniform(new THREE.Vector2()),scale:uniform(.1),spacing:uniform(1),far:uniform(48),wind:uniform(8),night:uniform(0),nightLight:uniform(1),exposure:uniform(1),sunDirection:uniform(new THREE.Vector3(0,1,0)),shadowVisibility:shadow(light).r});
 const geometry=new THREE.InstancedBufferGeometry();for(const [name,size] of [['position',3],['normal',3],['uv',2],['flatPosition',3],['bladeRoot',3],['flatNormal',3]])geometry.setAttribute(name,new THREE.Float32BufferAttribute(new Float32Array(size*3),size));for(const [name,size] of [['coverageAnchor',4],['coverageData',4],['coverageSlope',2]])geometry.setAttribute(name,new THREE.InstancedBufferAttribute(new Float32Array(size),size));geometry.instanceCount=1;packWebGpuStaticVertexLayout(geometry);
 const canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}},renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;renderer.shadowMap.enabled=true;const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera();scene.add(light);try{const builder=renderer.backend.createNodeBuilder(new THREE.Mesh(geometry,material),renderer);builder.scene=scene;builder.camera=camera;builder.build();assert.match(builder.fragmentShader,/textureSampleCompare/);assert.match(builder.vertexShader,/coverageAnchor/);}finally{geometry.dispose();material.dispose();atlas.dispose();}
});
