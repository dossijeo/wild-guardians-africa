import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {WebGPURenderer,MeshBasicNodeMaterial,MeshStandardNodeMaterial} from 'three/webgpu';
import {diffuseColor,lights,mix,texture,uniform,vec4} from 'three/tsl';
import AnalyticLightNode from '../node_modules/three/src/nodes/lighting/AnalyticLightNode.js';
import {nativeDirectionalShadowFilter} from '../src/rendering/webgpu-native-shadow-filter.js';
import {createWebGpuSharedShadow} from '../src/rendering/webgpu-shared-shadow.js';
import {createWebGpuWaterMaterial} from '../src/rendering/webgpu-water-material.js';

test('real Three node builders reuse one shadow target for terrain, water and analytic light',()=>{
 const canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}},renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;renderer.shadowMap.enabled=true;const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),sun=new THREE.DirectionalLight();sun.castShadow=true;sun.shadow.filterNode=nativeDirectionalShadowFilter;scene.add(sun);let invalidations=0;const shared=createWebGpuSharedShadow(sun,{onInvalidated:()=>invalidations++}),terrain=new MeshBasicNodeMaterial(),geometry=new THREE.PlaneGeometry();terrain.outputNode=vec4(diffuseColor.rgb.mul(mix(.58,1,shared.node.r)),diffuseColor.a);const terrainMesh=new THREE.Mesh(geometry,terrain);terrainMesh.receiveShadow=true;const terrainBuilder=renderer.backend.createNodeBuilder(terrainMesh,renderer);terrainBuilder.scene=scene;terrainBuilder.camera=camera;terrainBuilder.build();const target=sun.shadow.map;assert.ok(target?.isRenderTarget);
 assert.equal(target.depthTexture.minFilter,THREE.LinearFilter);
 assert.equal(target.depthTexture.magFilter,THREE.LinearFilter);
 assert.equal(shared.node.shadowMap,target);assert.equal((terrainBuilder.fragmentShader.match(/textureSampleCompare(?:Level)?\(/g)??[]).length,9);
 assert.match(terrainBuilder.fragmentShader,/dpdx\(/);assert.match(terrainBuilder.fragmentShader,/dpdy\(/);
 const analytic=new AnalyticLightNode(sun);analytic.setupShadow({renderer});assert.equal(analytic.shadowNode,shared.node);const standard=new MeshStandardNodeMaterial(),standardMesh=new THREE.Mesh(geometry,standard);standardMesh.receiveShadow=true;const standardBuilder=renderer.backend.createNodeBuilder(standardMesh,renderer);standardBuilder.scene=scene;standardBuilder.camera=camera;standardBuilder.lightsNode=lights([sun]);standardBuilder.build();assert.match(standardBuilder.fragmentShader,/textureSampleCompare/);assert.equal(sun.shadow.map,target);const image=new THREE.DataTexture(new Uint8Array([64,64,64,255]),1,1),environment={day:texture(image),dark:texture(image),night:uniform(0),light:uniform(new THREE.Vector3(0,1,0)),blend:uniform(1)},water=createWebGpuWaterMaterial({color:'#49aeb6',seed:28,clockNode:uniform(0),environment,sun,shadowNode:shared.node}),waterMesh=new THREE.Mesh(geometry,water);waterMesh.receiveShadow=true;const waterBuilder=renderer.backend.createNodeBuilder(waterMesh,renderer);waterBuilder.scene=scene;waterBuilder.camera=camera;waterBuilder.build();assert.match(waterBuilder.fragmentShader,/textureSampleCompare/);assert.equal(sun.shadow.map,target);assert.equal(shared.node.shadowMap,target);assert.equal(shared.valid(),true);
 sun.castShadow=false;assert.equal(shared.valid(),false);shared.node.dispose();assert.equal(invalidations,1);assert.equal(sun.shadow.shadowNode,undefined);sun.castShadow=true;assert.equal(shared.valid(),false);shared.release();terrain.dispose();standard.dispose();water.dispose();geometry.dispose();image.dispose();
});
test('shared hook rejects disabled shadows and does not remove a replacement hook',()=>{
 const sun=new THREE.DirectionalLight();assert.throws(()=>createWebGpuSharedShadow(sun),/Invalid/);sun.castShadow=true;const lease=createWebGpuSharedShadow(sun),replacement={};sun.shadow.shadowNode=replacement;assert.equal(lease.valid(),false);lease.release();assert.equal(sun.shadow.shadowNode,replacement);lease.release();
});
test('releasing one shadow hook does not dispose the node or touch another surface',()=>{
 const first=new THREE.DirectionalLight(),second=new THREE.DirectionalLight();first.castShadow=second.castShadow=true;const a=createWebGpuSharedShadow(first),b=createWebGpuSharedShadow(second);let disposals=0;a.node.addEventListener('dispose',()=>disposals++);a.node.setupShadow({renderer:{shadowMap:{type:THREE.PCFShadowMap},coordinateSystem:THREE.WebGPUCoordinateSystem},createRenderTarget:(width,height,options)=>new THREE.RenderTarget(width,height,options)});const target=a.node.shadowMap;let targetDisposals=0;target.addEventListener('dispose',()=>targetDisposals++);a.release();assert.equal(disposals,0);assert.equal(targetDisposals,0);assert.equal(first.shadow.shadowNode,undefined);assert.equal(second.shadow.shadowNode,b.node);assert.equal(b.valid(),true);a.node.dispose();assert.equal(targetDisposals,1);b.release();
});
