import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {texture,uniform,vec4} from 'three/tsl';
import {createWebGpuSettlements} from '../src/rendering/webgpu-settlements.js';
import {webGpuStructureColorGraph} from '../src/rendering/webgpu-structure-color.js';

test('village houses and the work center share the biome grade while the village texture hydrates',async()=>{
 const oldFetch=globalThis.fetch,oldBitmap=globalThis.createImageBitmap;
 globalThis.fetch=async url=>{const path=new URL(String(url),'http://localhost').pathname,bytes=await readFile('public'+path);return {ok:true,json:async()=>JSON.parse(bytes.toString('utf8')),arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),blob:async()=>new Blob([bytes])};};
 globalThis.createImageBitmap=async()=>({width:4,height:4,close(){}});
 const scene=new THREE.Scene(),terrain=new THREE.Mesh(new THREE.PlaneGeometry(40,40),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));terrain.rotation.x=-Math.PI/2;terrain.updateMatrixWorld(true);
 const center=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial()),centerScene=new THREE.Group();
 const originalAlbedo=vec4(.5,.2,.1,1);center.material.colorNode=originalAlbedo;
 centerScene.add(center);
 const loadProgressiveCenter=async ({configureMaterial})=>{
  configureMaterial(center.material);
  return {preview:{scene:centerScene},start(){},tick(){},dispose(){center.geometry.dispose();center.material.dispose();}};
 };
 const state={biome:'desierto',culture:'mapungubwe',elapsed:0,villages:[{id:'v',culture:'mapungubwe',buildings:[{key:'mapu-0',x:0,z:0,yaw:0}]}],structures:[]},renderer={backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:async()=>{}}}},initTexture(){}},errors=[],view=createWebGpuSettlements({scene,state,residency:{get:()=>terrain},renderer,enableStructurePreviews:true,loadProgressiveCenter,villageEnvironment:{night:uniform(0),light:uniform(new THREE.Vector3(0,1,0))},onError:error=>errors.push(error),onTextureError:error=>errors.push(error)}),turn=()=>new Promise(resolve=>setTimeout(resolve,10));
 try{view.sync();for(let i=0;i<100&&view.status().units===0;i++)await turn();assert.equal(view.status().units,1,JSON.stringify({status:view.status(),errors:errors.map(error=>error.message)}));let mesh;scene.traverse(object=>{if(object.isMesh)mesh=object;});assert.ok(mesh);assert.ok(mesh.material.outputNode?.isNode);
  view.beginPreview({id:'new-center',kind:'center',culture:state.culture,x:2,z:0});
  for(let i=0;i<100&&!center.material.outputNode;i++)await turn();
  assert.equal(center.material.outputNode,mesh.material.outputNode);
  assert.equal(center.castShadow,false);
  state.structures.push({id:'c',kind:'center',culture:state.culture,x:2,z:0,yaw:0,hp:600,maxHp:600,status:'intact'});
  view.sync();
  const entry=scene.children.find(o=>o.userData.entityId==='c');
  let caster;entry.traverse(o=>{if(o.isMesh)caster=o;});
  assert.equal(caster.geometry,center.geometry);assert.equal(caster.castShadow,true);assert.equal(center.castShadow,false);
  const inputs=new Set();center.material.colorNode.traverse(node=>inputs.add(node));
  assert.notEqual(center.material.colorNode,originalAlbedo);assert.ok(inputs.has(originalAlbedo));
  assert.equal(mesh.material.colorNode,webGpuStructureColorGraph(4,mesh.material.map).color);for(let i=0;i<100&&mesh.material.map?.image?.width!==4;i++)await turn();assert.equal(mesh.material.map.image.width,4);view.tick(0);view.tick(350);assert.equal(mesh.material._wgTextureBlend,1);assert.equal(view.status().villageTextured,1);assert.deepEqual(errors,[]);}finally{view.dispose();terrain.geometry.dispose();terrain.material.dispose();globalThis.fetch=oldFetch;globalThis.createImageBitmap=oldBitmap;}
});
test('a real wall receives the deferred texture and blend on its live native material',async()=>{
 const oldFetch=globalThis.fetch,oldBitmap=globalThis.createImageBitmap;
 globalThis.fetch=async url=>{const path=new URL(String(url),'http://localhost').pathname,bytes=await readFile('public'+path);return {ok:true,json:async()=>JSON.parse(bytes.toString('utf8')),arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),blob:async()=>new Blob([bytes])};};globalThis.createImageBitmap=async()=>({width:4,height:4,close(){}});
 const scene=new THREE.Scene(),terrain=new THREE.Mesh(new THREE.PlaneGeometry(40,40),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));terrain.rotation.x=-Math.PI/2;terrain.updateMatrixWorld(true);
 const wall={id:'w',kind:'wall',material:'zarzas',gate:false,hp:100,maxHp:100,status:'intact',x:0,z:0,yaw:0},state={culture:'mapungubwe',elapsed:0,villages:[],structures:[wall]},renderer={backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:async()=>{}}}},initTexture(){}},errors=[],view=createWebGpuSettlements({scene,state,residency:{get:()=>terrain},renderer,onError:error=>errors.push(error),onTextureError:error=>errors.push(error)}),turn=()=>new Promise(resolve=>setTimeout(resolve,10));
 try{view.sync();for(let i=0;i<300&&view.status().walls===0;i++)await turn();assert.equal(view.status().walls,1,JSON.stringify({status:view.status(),errors:errors.map(error=>error.message)}));const mesh=scene.children[0].parts[0].mesh;assert.equal(mesh.material.colorNode,webGpuStructureColorGraph(3,mesh.material.map).color);for(let i=0;i<100&&mesh.material.map?.image?.width!==4;i++)await turn();assert.equal(mesh.material.map.image.width,4);view.tick(0);view.tick(350);assert.equal(mesh.material._wgTextureBlend,1);assert.equal(view.status().wallTextured,1);assert.deepEqual(errors,[]);}finally{view.dispose();terrain.geometry.dispose();terrain.material.dispose();globalThis.fetch=oldFetch;globalThis.createImageBitmap=oldBitmap;}
});

test('real wall selection updates visible materials without changing confirmed state',async()=>{
 const oldFetch=globalThis.fetch,oldBitmap=globalThis.createImageBitmap;
 globalThis.fetch=async url=>{const path=new URL(String(url),'http://localhost').pathname,bytes=await readFile('public'+path);return {ok:true,json:async()=>JSON.parse(bytes.toString('utf8')),arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),blob:async()=>new Blob([bytes])};};globalThis.createImageBitmap=async()=>({width:4,height:4,close(){}});
 const scene=new THREE.Scene(),terrain=new THREE.Mesh(new THREE.PlaneGeometry(40,40),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));terrain.rotation.x=-Math.PI/2;terrain.updateMatrixWorld(true);
 const wall={id:'w',kind:'wall',material:'zarzas',gate:false,hp:100,maxHp:100,status:'intact',x:0,z:0,yaw:0},other={...wall,id:'other',x:3},state={culture:'mapungubwe',elapsed:0,villages:[],structures:[wall,other]},before=JSON.stringify(state),renderer={backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:async()=>{}}}},initTexture(){}},errors=[],sky=new THREE.DataTexture(),environment={light:uniform(new THREE.Vector3(0,1,0)),night:uniform(0),day:texture(sky),dark:texture(sky),reflectionReady:uniform(1)},view=createWebGpuSettlements({scene,state,residency:{get:()=>terrain},renderer,villageEnvironment:environment,blessingVisibleAt:()=>0,onError:error=>errors.push(error),onTextureError:error=>errors.push(error)}),turn=()=>new Promise(resolve=>setTimeout(resolve,10));
 try{view.setAwakeningSelection(true,'w');view.sync();for(let i=0;i<300&&view.status().walls<2;i++)await turn();assert.equal(view.status().walls,2,JSON.stringify(errors.map(error=>error.message)));const active=scene.children.find(group=>group.userData.entityId==='w'),rest=scene.children.find(group=>group.userData.entityId==='other');const graph=active.parts[0].mesh.material.outputNode,nodes=new Set();
 graph.traverse(node=>nodes.add(node));
 assert.equal(graph,rest.parts[0].mesh.material.outputNode);
 assert.ok(nodes.has(environment.light)&&nodes.has(environment.night)&&nodes.has(environment.reflectionReady),'the live wall must use the confirmed toon light and sky');
 assert.equal(active.blessingUniform.value.w,2);assert.equal(rest.blessingUniform.value.w,1);view.setAwakeningSelection(false,null);assert.equal(active.blessingUniform.value.w,0);assert.equal(rest.blessingUniform.value.w,0);assert.equal(JSON.stringify(state),before);assert.deepEqual(errors,[]);}finally{view.dispose();sky.dispose();terrain.geometry.dispose();terrain.material.dispose();globalThis.fetch=oldFetch;globalThis.createImageBitmap=oldBitmap;}
});
