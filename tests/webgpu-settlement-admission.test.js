import {createWebGpuResourceRegistry} from '../src/rendering/webgpu-resource-registry.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createWebGpuPicker,webGpuPickerReady} from '../src/rendering/webgpu-picker.js';
import {createWebGpuSettlements} from '../src/rendering/webgpu-settlements.js';
import {createWebGpuPipelineAdmission} from '../src/rendering/webgpu-pipeline-admission.js';
import {createChunkPublicationCoordinator} from '../src/rendering/webgpu-chunk-publication.js';
import {readFile} from 'node:fs/promises';

const turn=()=>new Promise(resolve=>setImmediate(resolve));
test('a solid wall can reach zero inside its admitted collapse substep',async()=>{
 const previousFetch=globalThis.fetch;
 globalThis.fetch=async url=>{
  const path=String(url).split('?')[0];
  if(!path.startsWith('/content/')&&!path.endsWith('.bin'))throw Error('texture intentionally unavailable');
  return new Response(await readFile('public'+path));
 };
 const ground=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
 ground.rotation.x=-Math.PI/2;ground.updateMatrixWorld(true);
 const wall={id:'structure-17',kind:'wall',material:'zarzas',gate:false,x:0,z:0,yaw:0,hp:1,maxHp:60,status:'collapsing',collapseRemaining:.06};
 const scene=new THREE.Scene(),state={culture:'mapungubwe',elapsed:.95,villages:[],
  structures:[{...wall,hp:60,collapseRemaining:1.4}]};
 let admitStage=null,delayStage=false;
 const pipelineAdmission={async prepare(){},async prepareAndPublish(root,_options,publish){
  if(delayStage&&root.entityId===wall.id)return new Promise(resolve=>{admitStage=()=>{publish();resolve();};});
  publish();
 },deferRelease(_root,release){release();}};
 const view=createWebGpuSettlements({scene,state,residency:{get:()=>ground},renderer:{backend:{isWebGPUBackend:true}},
  pipelineAdmission,enableStructurePreviews:true,onTextureError:()=>{}});
 const source={...wall,collapseRemaining:.01},signal=new AbortController().signal;
 const template={removal:{entityId:wall.id},collapse:{at:1,end:1.02}};
 try{
  await view.preparePreview('wall','zarzas');view.sync();await turn();
  delayStage=true;state.structures=[wall];view.sync();await turn();
  assert.equal(typeof admitStage,'function');
  assert.throws(()=>view.prepareNativeWallRemoval([source],{signal,template}),/wall removal owner unavailable/);
  const pending=view.waitForNativeWallRuinSource(wall.id,signal);
  admitStage();await pending;
  const parts=view.prepareNativeWallRemoval([source],{signal,template});
  assert(parts[0].valid());parts[0].cancel();
  assert.throws(()=>view.prepareNativeWallRemoval([{...source,collapseRemaining:.015}],{signal,template}),/published collapse/);
  assert.throws(()=>view.prepareNativeWallRemoval([source],{signal,template:{...template,collapse:{at:1,end:1.005}}}),/published collapse/);
 }finally{view.dispose();ground.geometry.dispose();ground.material.dispose();globalThis.fetch=previousFetch;}
});

test('the progressive center supplies display color only for a linear-output world and preserves an authored output',async()=>{
 const fetchBefore=globalThis.fetch;
 globalThis.fetch=async url=>({ok:true,json:async()=>String(url).includes('destruction')?{buildings:[{culture:'mapungubwe',url:'/center.glb'}]}:[]});
 const renderer={backend:{isWebGPUBackend:true},outputColorSpace:THREE.LinearSRGBColorSpace};
 const root=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());root.add(mesh);
 let configure;
 const view=createWebGpuSettlements({scene:new THREE.Scene(),state:{culture:'mapungubwe',elapsed:0,villages:[],structures:[]},
  residency:{get:()=>null},renderer,enableStructurePreviews:true,
  loadProgressiveCenter:async options=>{configure=options.configureMaterial;return {preview:{scene:root},start(){},tick(){},dispose(){}};}});
 try{
  view.beginPreview({id:'c',kind:'center',culture:'mapungubwe',x:0,z:0});
  for(let i=0;i<10&&!configure;i++)await turn();
  const plain={outputNode:null},authored={outputNode:{isNode:true}},original=authored.outputNode;
  configure(plain);assert.equal(plain.outputNode.isNode,true);
  configure(authored);assert.equal(authored.outputNode,original);
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  const encodedByRenderer={outputNode:null};configure(encodedByRenderer);assert.equal(encodedByRenderer.outputNode,null);
 }finally{view.dispose();mesh.geometry.dispose();mesh.material.dispose();globalThis.fetch=fetchBefore;}
});
test('pending center follows replaced visible terrain without rebuilding or changing authority',async()=>{
 const previousFetch=globalThis.fetch;globalThis.fetch=async url=>({ok:true,json:async()=>String(url).includes('destruction')?{buildings:[{culture:'mapungubwe',url:'/center.glb'}]}:[]});
 const root=new THREE.Group(),geometry=new THREE.BoxGeometry(),material=new THREE.MeshBasicMaterial();root.add(new THREE.Mesh(geometry,material));const ground=height=>{const mesh=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));mesh.rotation.x=-Math.PI/2;mesh.position.y=height;mesh.updateMatrixWorld(true);return mesh;},first=ground(0),second=ground(3);let terrain=first;const state={culture:'mapungubwe',elapsed:0,villages:[],structures:[]},before=JSON.stringify(state),scene=new THREE.Scene(),view=createWebGpuSettlements({scene,state,residency:{get:()=>terrain},renderer:{backend:{isWebGPUBackend:true}},enableStructurePreviews:true,loadProgressiveCenter:async()=>({preview:{scene:root},start(){},tick(){},dispose(){}})});
 try{view.beginPreview({id:'p',kind:'center',culture:'mapungubwe',x:0,z:0});for(let i=0;i<10&&!scene.children.length;i++)await turn();const preview=scene.children[0];assert.ok(preview);assert.ok(Math.abs(preview.position.y-.025)<1e-6);terrain=second;view.terrainChanged();assert.equal(scene.children[0],preview);assert.ok(Math.abs(preview.position.y-3.025)<1e-6);terrain=null;view.terrainChanged();assert.equal(preview.position.y,3.025);view.rejectPreview('p');assert.equal(scene.children.length,0);assert.equal(JSON.stringify(state),before);}finally{view.dispose();for(const item of [first,second]){item.geometry.dispose();item.material.dispose();}geometry.dispose();material.dispose();globalThis.fetch=previousFetch;}
});
test('terrain-delayed structure previews retain identity and cannot revive after rejection',async()=>{
 const previousFetch=globalThis.fetch;globalThis.fetch=async url=>({ok:true,json:async()=>String(url).includes('destruction')?{buildings:[{culture:'mapungubwe',url:'/center.glb'}]}:[]});
 const root=new THREE.Group(),geometry=new THREE.BoxGeometry(),material=new THREE.MeshBasicMaterial();root.add(new THREE.Mesh(geometry,material));const ground=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));ground.rotation.x=-Math.PI/2;ground.updateMatrixWorld(true);let terrain=null;const scene=new THREE.Scene(),state={culture:'mapungubwe',elapsed:0,villages:[],structures:[]},view=createWebGpuSettlements({scene,state,residency:{get:()=>terrain},renderer:{backend:{isWebGPUBackend:true}},enableStructurePreviews:true,loadProgressiveCenter:async()=>({preview:{scene:root},start(){},tick(){},dispose(){}})});
 try{assert.equal(view.beginPreview({id:'keep',kind:'center',culture:'mapungubwe',x:1,z:0}),true);assert.equal(view.beginPreview({id:'reject',kind:'center',culture:'mapungubwe',x:2,z:0}),true);assert.equal(view.status().provisional,2);view.rejectPreview('reject');for(let i=0;i<10&&!view.status().banks;i++)await turn();await turn();assert.equal(scene.children.length,0);terrain=ground;view.terrainChanged();for(let i=0;i<10&&!scene.children.length;i++)await turn();assert.equal(view.status().provisional,1);assert.equal(scene.children.length,1);assert.equal(scene.children[0].position.x,1);view.rejectPreview('keep');assert.equal(scene.children.length,0);}finally{view.dispose();ground.geometry.dispose();ground.material.dispose();geometry.dispose();material.dispose();globalThis.fetch=previousFetch;}
});
test('confirmed structure replaces a terrain-delayed preview without duplicates',async()=>{
 const previousFetch=globalThis.fetch;globalThis.fetch=async url=>({ok:true,json:async()=>String(url).includes('destruction')?{buildings:[{culture:'mapungubwe',url:'/center.glb'}]}:[]});const root=new THREE.Group(),geometry=new THREE.BoxGeometry(),material=new THREE.MeshBasicMaterial();root.add(new THREE.Mesh(geometry,material));const ground=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));ground.rotation.x=-Math.PI/2;ground.updateMatrixWorld(true);let terrain=null;const scene=new THREE.Scene(),state={culture:'mapungubwe',elapsed:0,villages:[],structures:[]},view=createWebGpuSettlements({scene,state,residency:{get:()=>terrain},renderer:{backend:{isWebGPUBackend:true}},enableStructurePreviews:true,loadProgressiveCenter:async()=>({preview:{scene:root},start(){},tick(){},dispose(){}})});
 try{assert.equal(view.beginPreview({id:'input',kind:'center',culture:'mapungubwe',x:0,z:0}),true);state.structures.push({id:'center',kind:'center',culture:'mapungubwe',status:'intact',x:0,z:0,yaw:0,hp:10,maxHp:10});view.sync([{type:'PlacementCommitted',commandId:'input',targetId:'center'}]);view.confirmPreview('input','center');for(let i=0;i<10&&!scene.children.length;i++)await turn();assert.equal(view.status().provisional,1);assert.equal(scene.children.length,1);assert.equal(scene.children[0].visible,false);assert.equal(view.status().selectableReady,true);terrain=ground;view.terrainChanged();assert.equal(view.status().provisional,0);assert.equal(scene.children.length,1);assert.equal(scene.children[0].visible,true);assert.equal(scene.children[0].userData.entityId,'center');}finally{view.dispose();ground.geometry.dispose();ground.material.dispose();geometry.dispose();material.dispose();globalThis.fetch=previousFetch;}
});
test('confirmed center replaces a pending preview without reviving it after loading',async()=>{
 const previousFetch=globalThis.fetch;globalThis.fetch=async url=>({ok:true,json:async()=>String(url).includes('destruction')?{buildings:[{culture:'mapungubwe',url:'/center.glb'}]}:[]});
 const root=new THREE.Group(),geometry=new THREE.BoxGeometry(),material=new THREE.MeshBasicMaterial();root.add(new THREE.Mesh(geometry,material));const terrain=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));terrain.rotation.x=-Math.PI/2;terrain.updateMatrixWorld(true);const scene=new THREE.Scene(),state={culture:'mapungubwe',elapsed:0,villages:[],structures:[]};let finish;
 const view=createWebGpuSettlements({scene,state,residency:{get:()=>terrain},renderer:{backend:{isWebGPUBackend:true}},enableStructurePreviews:true,loadProgressiveCenter:()=>new Promise(resolve=>{finish=()=>resolve({preview:{scene:root},start(){},tick(){},dispose(){}});})});
 try{assert.equal(view.beginPreview({id:'input',kind:'center',culture:'mapungubwe',x:0,z:0}),true);state.structures.push({id:'center',kind:'center',culture:'mapungubwe',status:'intact',x:0,z:0,yaw:0,hp:10,maxHp:10});view.sync([{type:'PlacementCommitted',commandId:'input',targetId:'center'}]);view.confirmPreview('input','center');for(let i=0;i<10&&!finish;i++)await turn();assert.ok(finish);finish();for(let i=0;i<10&&!scene.children.length;i++)await turn();assert.equal(view.status().provisional,0);assert.equal(scene.children.length,1);assert.equal(scene.children[0].userData.entityId,'center');await turn();assert.equal(scene.children.length,1);}finally{view.dispose();terrain.geometry.dispose();terrain.material.dispose();geometry.dispose();material.dispose();globalThis.fetch=previousFetch;}
});
test('structure previews wait for their assets and cancelled requests cannot reappear',async()=>{
 const previousFetch=globalThis.fetch;globalThis.fetch=async url=>({ok:true,json:async()=>String(url).includes('destruction')?{buildings:[{culture:'mapungubwe',url:'/center.glb'}]}:[]});
 const root=new THREE.Group(),geometry=new THREE.BoxGeometry(),material=new THREE.MeshBasicMaterial();root.add(new THREE.Mesh(geometry,material));const terrain=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));terrain.rotation.x=-Math.PI/2;terrain.updateMatrixWorld(true);const scene=new THREE.Scene();let finish;
 const view=createWebGpuSettlements({scene,state:{culture:'mapungubwe',elapsed:0,villages:[],structures:[]},residency:{get:()=>terrain},renderer:{backend:{isWebGPUBackend:true}},enableStructurePreviews:true,loadProgressiveCenter:()=>new Promise(resolve=>{finish=()=>resolve({preview:{scene:root},start(){},tick(){},dispose(){}});})});
 try{assert.equal(view.beginPreview({id:'cancelled',kind:'center',culture:'mapungubwe',x:0,z:0}),true);assert.equal(view.beginPreview({id:'retained',kind:'center',culture:'mapungubwe',x:1,z:0}),true);assert.equal(view.status().provisional,2);view.rejectPreview('cancelled');for(let i=0;i<10&&!finish;i++)await turn();assert.ok(finish);finish();for(let i=0;i<10&&!scene.children.length;i++)await turn();assert.equal(view.status().provisional,1);assert.equal(scene.children.length,1);assert.equal(scene.children[0].position.x,1);view.rejectPreview('retained');assert.equal(scene.children.length,0);}finally{view.dispose();terrain.geometry.dispose();terrain.material.dispose();geometry.dispose();material.dispose();globalThis.fetch=previousFetch;}
});
test('a cancelled center retains its shared progressive package while compiling',async()=>{
 const previousFetch=globalThis.fetch;globalThis.fetch=async url=>({ok:true,json:async()=>String(url).includes('destruction')?{buildings:[{culture:'mapungubwe',url:'/center.glb'}]}:[]});let finish,disposed=0;const registry=createWebGpuResourceRegistry(),scene=new THREE.Scene(),root=new THREE.Group();root.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial()));const terrain=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));terrain.rotation.x=-Math.PI/2;terrain.updateMatrixWorld(true);
 const state={culture:'mapungubwe',elapsed:0,villages:[],structures:[{id:'c',kind:'center',culture:'mapungubwe',status:'intact',x:0,z:0,yaw:0,hp:10,maxHp:10}]},renderer={backend:{isWebGPUBackend:true},compileAsync:()=>new Promise(resolve=>{finish=resolve;})},admission=createWebGpuPipelineAdmission({renderer,scene,camera:new THREE.PerspectiveCamera()}),view=createWebGpuSettlements({scene,state,residency:{get:()=>terrain},renderer,pipelineAdmission:admission,resourceRegistry:registry,loadProgressiveCenter:async()=>({preview:{scene:root},start(){},tick(){},dispose(){disposed++;}})});
 try{view.sync();for(let i=0;i<10&&!finish;i++)await turn();assert.equal(typeof finish,'function');assert.equal(registry.status().owned.length,1);registry.dispose();view.dispose();assert.equal(registry.status().owned.length,1);assert.equal(disposed,0);finish();await turn();assert.equal(disposed,1);assert.equal(registry.status().owned.length,0);assert.equal(scene.children.length,0);}finally{view.dispose();admission.dispose();registry.dispose();root.children[0].geometry.dispose();root.children[0].material.dispose();terrain.geometry.dispose();terrain.material.dispose();globalThis.fetch=previousFetch;}
});

test('removing and recreating a center cannot publish its stale compiled instance',async()=>{
 const previousFetch=globalThis.fetch;globalThis.fetch=async url=>({ok:true,json:async()=>String(url).includes('destruction')?{buildings:[{culture:'mapungubwe',url:'/center.glb'}]}:[]});const scene=new THREE.Scene(),source=new THREE.Group(),terrain=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide})),jobs=[];source.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial()));terrain.rotation.x=-Math.PI/2;terrain.updateMatrixWorld(true);
 const entity={id:'c',kind:'center',culture:'mapungubwe',status:'intact',x:0,z:0,yaw:0,hp:10,maxHp:10},state={culture:'mapungubwe',elapsed:0,villages:[],structures:[entity]},renderer={backend:{isWebGPUBackend:true},compileAsync:group=>new Promise(resolve=>jobs.push({group,resolve}))},admission=createWebGpuPipelineAdmission({renderer,scene,camera:new THREE.PerspectiveCamera()}),view=createWebGpuSettlements({scene,state,residency:{get:()=>terrain},renderer,pipelineAdmission:admission,loadProgressiveCenter:async()=>({preview:{scene:source},start(){},tick(){},dispose(){}})});
 try{view.sync();for(let i=0;i<10&&!jobs.length;i++)await turn();assert.equal(jobs.length,1);const old=jobs[0].group;assert.equal(old,scene.children[0]);assert.equal(old.visible,false);state.structures=[];view.sync();assert.equal(old.parent,null);state.structures=[{...entity,x:2}];view.sync();assert.equal(scene.children.length,1);const replacement=scene.children[0];assert.notEqual(replacement,old);assert.equal(replacement.visible,false);jobs[0].resolve();for(let i=0;i<10&&jobs.length<2;i++)await turn();assert.equal(jobs[1].group,replacement);assert.equal(replacement.visible,false);jobs[1].resolve();await turn();assert.equal(replacement.visible,true);assert.equal(old.parent,null);}finally{view.dispose();admission.dispose();source.children[0].geometry.dispose();source.children[0].material.dispose();terrain.geometry.dispose();terrain.material.dispose();globalThis.fetch=previousFetch;}
});

async function fixture(){
 const previousFetch=globalThis.fetch;
 globalThis.fetch=async url=>({ok:true,json:async()=>String(url).includes('destruction')?{buildings:[{culture:'mapungubwe',url:'/center.glb'}]}:[]});
 const scene=new THREE.Scene(),terrain=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));terrain.rotation.x=-Math.PI/2;terrain.updateMatrixWorld(true);
 const state={culture:'mapungubwe',elapsed:0,villages:[],structures:[{id:'c1',kind:'center',culture:'mapungubwe',status:'intact',x:0,z:0,yaw:0,hp:10,maxHp:10}]};
 let finish,fail,signal,preparedGroup,started=0,disposed=0;const errors=[];
 const root=new THREE.Group();root.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial()));
 const pipelineAdmission={prepare(group,options){assert.notEqual(group.children[0],root);assert.equal(group.children[0].children[0].geometry,root.children[0].geometry);preparedGroup=group;signal=options.signal;return new Promise((resolve,reject)=>{finish=resolve;fail=reject;signal.addEventListener('abort',()=>reject(new DOMException('cancelled','AbortError')),{once:true});});}};
 const view=createWebGpuSettlements({scene,state,residency:{get:()=>terrain},renderer:{backend:{isWebGPUBackend:true}},pipelineAdmission,onError:error=>errors.push(error.message),loadProgressiveCenter:async()=>({preview:{scene:root},start(){started++;},tick(){},dispose(){disposed++;}})});
 view.sync();for(let i=0;i<10&&!finish;i++)await turn();assert.ok(finish,'center must request admission');
 return {view,scene,state,finish,fail,errors,get preparedGroup(){return preparedGroup;},get signal(){return signal;},get started(){return started;},get disposed(){return disposed;},cleanup(){view.dispose();terrain.geometry.dispose();terrain.material.dispose();root.children[0].geometry.dispose();root.children[0].material.dispose();globalThis.fetch=previousFetch;}};
}

test('a center is published only after its loaded model is admitted',async()=>{
 const f=await fixture();try{assert.equal(f.view.status().centers,1);assert.equal(f.started,1);assert.equal(f.scene.children[0],f.preparedGroup);assert.equal(f.preparedGroup.visible,false);assert.equal(f.view.status().selectableReady,false);f.finish();await turn();assert.equal(f.view.status().selectableReady,true);assert.equal(f.view.status().centers,1);assert.equal(f.started,1);assert.equal(f.scene.children.length,1);assert.equal(f.preparedGroup.visible,true);}finally{f.cleanup();}
});

test('pending center only blocks rays that reach its envelope before the selected hit',async()=>{
 const f=await fixture();try{const forward=new THREE.Ray(new THREE.Vector3(0,.1,5),new THREE.Vector3(0,0,-1)),away=new THREE.Ray(new THREE.Vector3(5,.1,5),new THREE.Vector3(0,0,-1));assert.equal(f.view.pendingRayReady(forward,Infinity),false);assert.equal(f.view.pendingRayReady(forward,2),true);assert.equal(f.view.pendingRayReady(away,Infinity),true);assert.equal(f.view.pendingRayReady(new THREE.Ray(new THREE.Vector3(0,.1,0),new THREE.Vector3(1,0,0)),.01),false);assert.equal(f.view.pendingRayReady(new THREE.Ray(new THREE.Vector3(0,.1,5),new THREE.Vector3()),Infinity),false);f.finish();await turn();assert.equal(f.view.pendingRayReady(forward,Infinity),true);}finally{f.cleanup();}
});

test('the real picker rejects a target behind a pending center but accepts a disjoint ray',async()=>{
 const f=await fixture(),camera=new THREE.PerspectiveCamera(45,1,.1,100),target=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial());target.userData.entityId='target';target.position.set(0,.1,-3);f.scene.add(target);camera.position.set(0,.1,5);camera.lookAt(0,.1,-3);camera.updateProjectionMatrix();const picker=createWebGpuPicker({scene:f.scene,camera,state:f.state,animals:{get:()=>null},cropBounds:()=>[],isReady:(ray,limit)=>webGpuPickerReady(f.state,{settlements:f.view.status(),settlementsRayReady:f.view.pendingRayReady(ray,limit)})});
 try{const hidden=picker.pick({x:0,y:0});assert.equal(hidden.entityId,'target');assert.equal(hidden.incomplete,true);camera.position.x=4;camera.lookAt(4,.1,-3);target.position.x=4;const clear=picker.pick({x:0,y:0});assert.equal(clear.entityId,'target');assert.equal(clear.incomplete,undefined);f.finish();await turn();}finally{f.scene.remove(target);target.geometry.dispose();target.material.dispose();f.cleanup();}
});

test('closing the scene cancels a pending center without publishing it',async()=>{
 const f=await fixture();try{f.view.dispose();assert.equal(f.signal.aborted,true);await turn();assert.equal(f.view.status().centers,0);assert.equal(f.started,1);assert.equal(f.disposed,1);}finally{f.cleanup();}
});

test('a failed admission reports the error and does not expose the center',async()=>{
 const f=await fixture();try{f.fail(Error('pipeline failed'));await turn();assert.deepEqual(f.errors,['pipeline failed']);assert.equal(f.view.status().centers,0);assert.equal(f.scene.children.length,0);assert.equal(f.started,1);}finally{f.cleanup();}
});

test('a failed catalogue request can be retried for a structure preview',async()=>{
 const previousFetch=globalThis.fetch;let unavailable=true,requests=0;globalThis.fetch=async url=>{if(String(url).includes('villages')){requests++;if(unavailable)throw Error('catalogue offline');}return {ok:true,json:async()=>String(url).includes('destruction')?{buildings:[{culture:'mapungubwe',url:'/center.glb'}]}:[]};};
 const root=new THREE.Group(),geometry=new THREE.BoxGeometry(),material=new THREE.MeshBasicMaterial();root.add(new THREE.Mesh(geometry,material));const errors=[],view=createWebGpuSettlements({scene:new THREE.Scene(),state:{culture:'mapungubwe',elapsed:0,villages:[],structures:[]},residency:{get:()=>null},renderer:{backend:{isWebGPUBackend:true}},enableStructurePreviews:true,onError:error=>errors.push(error.message),loadProgressiveCenter:async()=>({preview:{scene:root},start(){},tick(){},dispose(){}})});
 try{await assert.rejects(view.preparePreview('center','mapungubwe'),/catalogue offline/);unavailable=false;await view.preparePreview('center','mapungubwe');assert.equal(requests,2);assert.deepEqual(errors,['catalogue offline']);}finally{view.dispose();geometry.dispose();material.dispose();globalThis.fetch=previousFetch;}
});

test('village feedback is scoped to the active preview and its admitted indicator',async()=>{
 const previousFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('offline');};const scene=new THREE.Scene(),terrain=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));terrain.rotation.x=-Math.PI/2;terrain.updateMatrixWorld(true);const view=createWebGpuSettlements({scene,state:{culture:'mapungubwe',elapsed:0,villages:[],structures:[]},residency:{get:()=>terrain},renderer:{backend:{isWebGPUBackend:true}},pipelineAdmission:{async prepare(){}},enableStructurePreviews:true,enableStructureIndicator:true,onError:()=>{}});
 try{await view.prepareIndicator();view.showVillagePreview({culture:'mapungubwe',feedbackId:'pick-a',x:0,z:0,valid:false,pending:true,buildings:[{key:'house',x:0,z:0}]});assert.equal(view.previewStatus('pick-a'),'pending');assert.equal(view.previewVisible('pick-a'),true);view.showVillagePreview({culture:'mapungubwe',feedbackId:'pick-b',x:2,z:0,valid:false,pending:true,buildings:[{key:'house',x:2,z:0}]});assert.equal(view.previewStatus('pick-a'),'unavailable');assert.equal(view.previewVisible('pick-b'),true);view.clearVillagePreview();assert.equal(view.previewStatus('pick-b'),'unavailable');assert.equal(view.previewVisible('pick-b'),false);await turn();}finally{view.dispose();terrain.geometry.dispose();terrain.material.dispose();globalThis.fetch=previousFetch;}
});

test('a new village preview retries an earlier failed catalogue without waiting for terrain',async()=>{
 const previousFetch=globalThis.fetch;let requests=0;globalThis.fetch=async url=>{if(String(url).includes('villages')){requests++;throw Error('catalogue offline');}return {ok:true,json:async()=>[]};};const errors=[],view=createWebGpuSettlements({scene:new THREE.Scene(),state:{culture:'mapungubwe',elapsed:0,villages:[],structures:[]},residency:{get:()=>null},renderer:{backend:{isWebGPUBackend:true}},pipelineAdmission:{async prepare(){}},enableStructurePreviews:true,onError:error=>errors.push(error.message)}),preview={culture:'mapungubwe',x:0,z:0,valid:false,pending:true,buildings:[]};
 try{view.showVillagePreview(preview);view.showVillagePreview(preview);await turn();await turn();assert.equal(requests,1);assert.deepEqual(errors,['catalogue offline']);view.showVillagePreview({...preview,x:2});await turn();await turn();assert.equal(requests,2);assert.deepEqual(errors,['catalogue offline','catalogue offline']);view.clearVillagePreview();}finally{view.dispose();globalThis.fetch=previousFetch;}
});

test('center preview admits the actual instance and cancels stale preparation',async()=>{
 const previousFetch=globalThis.fetch;globalThis.fetch=async url=>({ok:true,json:async()=>String(url).includes('destruction')?{buildings:[{culture:'mapungubwe',url:'/center.glb'}]}:[]});
 const root=new THREE.Group(),geometry=new THREE.BoxGeometry(),material=new THREE.MeshBasicMaterial();root.add(new THREE.Mesh(geometry,material));const terrain=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));terrain.rotation.x=-Math.PI/2;terrain.updateMatrixWorld(true);const replacement=terrain.clone();replacement.position.y=2;replacement.updateMatrixWorld(true);let current=terrain;const scene=new THREE.Scene(),requests=[];
 const pipelineAdmission={prepare(){throw Error('non-atomic admission used');},prepareAndPublish(group,{signal},publish){return new Promise(resolve=>requests.push({group,signal,resolve:()=>{publish();resolve();}}));}},view=createWebGpuSettlements({scene,state:{culture:'mapungubwe',elapsed:0,villages:[],structures:[]},residency:{get:()=>current},renderer:{backend:{isWebGPUBackend:true}},pipelineAdmission,enableStructurePreviews:true,loadProgressiveCenter:async()=>({preview:{scene:root},start(){},tick(){},dispose(){}})});
 try{await view.preparePreview('center','mapungubwe');assert.equal(requests.length,0);assert.equal(view.beginPreview({id:'p',kind:'center',culture:'mapungubwe',x:0,z:0}),true);assert.equal(view.status().provisional,1);assert.equal(scene.children.length,1);const first=scene.children[0];assert.equal(first.visible,false);await turn();assert.equal(requests[0].group,first);const paint=first.children[0].children[0].material;assert.equal(paint.transparent,true);current=replacement;view.terrainChanged();assert.equal(first.visible,false);assert.equal(first.children[0].children[0].material,paint);assert.equal(first.children[0].children[0].geometry,geometry);assert.ok(Math.abs(first.position.y-2.025)<1e-6);assert.equal(requests.length,1);view.rejectPreview('p');assert.equal(requests[0].signal.aborted,true);assert.equal(scene.children.length,0);requests[0].resolve();await turn();assert.equal(first.parent,null);assert.equal(first.visible,false);assert.equal(view.beginPreview({id:'q',kind:'center',culture:'mapungubwe',x:0,z:0}),true);const second=scene.children[0];assert.equal(second.visible,false);await turn();assert.equal(requests[1].group,second);requests[1].resolve();await turn();assert.equal(second.visible,true);view.rejectPreview('q');assert.equal(scene.children.length,0);
 }finally{view.dispose();terrain.geometry.dispose();terrain.material.dispose();geometry.dispose();material.dispose();globalThis.fetch=previousFetch;}
});

test('capturing a native center replaces only the matching provisional mesh',async()=>{
 const previousFetch=globalThis.fetch;
 globalThis.fetch=async url=>({ok:true,json:async()=>String(url).includes('destruction')?{buildings:[{culture:'mapungubwe',url:'/center.glb'}]}:[]});
 const scene=new THREE.Scene(),root=new THREE.Group(),geometry=new THREE.BoxGeometry(),material=new THREE.MeshBasicMaterial();
 root.add(new THREE.Mesh(geometry,material));
 const ground=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
 ground.rotation.x=-Math.PI/2;ground.updateMatrixWorld(true);
 const state={culture:'mapungubwe',elapsed:0,villages:[],structures:[]},residency={get:()=>ground};
 const admission={
  async prepare(){},
  async prepareAndPublish(object,options,publish){publish();},
  async prepareTicket(){return {valid:()=>true};},
  async prepareManyAndPublish(){throw Error('Unexpected standalone publication');}
 };
 const view=createWebGpuSettlements({scene,state,residency,renderer:{backend:{isWebGPUBackend:true}},pipelineAdmission:admission,
  enableStructurePreviews:true,loadProgressiveCenter:async()=>({preview:{scene:root},start(){},tick(){},dispose(){}})});
 const coordinator=createChunkPublicationCoordinator({admission});
 const entity={id:'structure-2',kind:'center',status:'intact',culture:'mapungubwe',villageId:'village-1',x:0,z:0,yaw:0,hp:600,maxHp:600};
 const placement={version:1,commandId:'purchase',entity,suppressed:[]},signal=new AbortController().signal;
 const prepare=async()=>{
  const part=await view.prepareNativeCenterPlacement(placement,residency,{signal});
  const batch=await coordinator.prepareBatch([],{scene,signal,dependents:[part]});
  return {part,batch};
 };
 try{
  await view.preparePreview('center',entity.culture);
  view.beginPreview({id:placement.commandId,kind:'center',culture:entity.culture,x:0,z:0});
  view.beginPreview({id:'other',kind:'center',culture:entity.culture,x:4,z:0});
  await turn();
  const [original,other]=scene.children;
  assert.equal(original.visible,true);assert.equal(other.visible,true);
  const {part,batch}=await prepare();
  assert.deepEqual(batch.capturePresentation(()=>[original.visible,other.visible,part.object.visible]),[false,true,true]);
  assert.equal(original.visible,true);
  assert.equal(part.object.parent,null);
  assert.throws(()=>batch.capturePresentation(()=>{throw Error('Recording failed');}),/Recording failed/);
  assert.deepEqual(scene.children,[original,other]);
  assert.equal(original.visible,true);
  const next=await prepare();
  state.structures.push(entity);
  next.part.acceptCenterPlacement({...placement,polygonId:9});
  assert.equal(next.batch.commit(),true);
  view.sync([{type:'PlacementCommitted',commandId:placement.commandId,targetId:entity.id}]);
  assert.equal(original.parent,null);
  assert.deepEqual(scene.children,[other,next.part.object]);
  assert.equal(next.part.object.visible,true);
 }finally{
  coordinator.dispose();view.dispose();ground.geometry.dispose();ground.material.dispose();
  geometry.dispose();material.dispose();globalThis.fetch=previousFetch;
 }
});

test('wall preview admits its real instanced mesh and defers disposal after cancellation',async()=>{
 const previousFetch=globalThis.fetch;globalThis.fetch=async url=>{const path=String(url).split('?')[0];if(!path.startsWith('/content/')&&!path.endsWith('.bin'))throw Error('texture intentionally unavailable');return new Response(await readFile('public'+path));};
 const terrain=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));terrain.rotation.x=-Math.PI/2;terrain.updateMatrixWorld(true);const scene=new THREE.Scene(),requests=[],releases=[];
 const pipelineAdmission={prepare(){throw Error('non-atomic admission used');},prepareAndPublish(group,{signal},publish){return new Promise(resolve=>requests.push({group,signal,resolve:()=>{publish();resolve();}}));},deferRelease(object,release){releases.push({object,release});}};
 const view=createWebGpuSettlements({scene,state:{culture:'mapungubwe',elapsed:0,villages:[],structures:[]},residency:{get:()=>terrain},renderer:{backend:{isWebGPUBackend:true}},pipelineAdmission,enableStructurePreviews:true,onTextureError:()=>{}});
 try{await view.preparePreview('wall','zarzas');assert.equal(requests.length,0);assert.equal(view.beginPreview({id:'wall-preview',kind:'wall',material:'zarzas',x:0,z:0}),true);assert.equal(view.status().provisional,1);const wall=scene.children[0];assert.equal(wall.isInstancedMesh,true);assert.equal(wall.visible,false);await turn();assert.equal(requests[0].group,wall);view.rejectPreview('wall-preview');assert.equal(requests[0].signal.aborted,true);assert.equal(wall.parent,null);assert.equal(releases.length,1);assert.equal(releases[0].object,wall);requests[0].resolve();await turn();assert.equal(wall.visible,false);releases[0].release();
 }finally{view.dispose();terrain.geometry.dispose();terrain.material.dispose();globalThis.fetch=previousFetch;}
});

test('a committed native gate removal survives older publications until the confirmed absence',async()=>{
 const previousFetch=globalThis.fetch;
 globalThis.fetch=async url=>{
  const path=String(url).split('?')[0];
  if(!path.startsWith('/content/')&&!path.endsWith('.bin'))throw Error('texture intentionally unavailable');
  return new Response(await readFile('public'+path));
 };
 const ground=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
 ground.rotation.x=-Math.PI/2;ground.updateMatrixWorld(true);
 const gate={id:'structure-17',kind:'wall',material:'zarzas',gate:true,x:0,z:0,yaw:0,hp:60,maxHp:60,status:'intact',gateOpen:.25};
 const other={...gate,id:'structure-18',x:3,gateOpen:0},scene=new THREE.Scene(),state={culture:'mapungubwe',elapsed:1,villages:[],structures:[gate,other]};
 const errors=[],admission={async prepare(){},async prepareAndPublish(_root,_options,publish){publish();},
  async prepareManyAndPublish(_requests,publish){publish();},async prepareTicket(){return {valid:()=>true};},deferRelease(_root,release){release();}};
 const view=createWebGpuSettlements({scene,state,residency:{get:()=>ground},renderer:{backend:{isWebGPUBackend:true}},
  pipelineAdmission:admission,enableStructurePreviews:true,onError:error=>errors.push(error),onTextureError:()=>{}});
 const coordinator=createChunkPublicationCoordinator({admission,onError:error=>errors.push(error)}),signal=new AbortController().signal;
 const worldBoundary={version:1,authorityEpoch:'gate-removal',nativeSession:1,ticket:1,effectiveTime:1};
 const removal={entityId:gate.id,mechanismId:2,nativeIds:[19,20,21]};
 const template={kind:'native-barrier-addition-reference',version:3,worldBoundary,sourceControlSequence:0,removal};
 const proof={kind:'native-barrier-addition-attestation',version:1,reference:template,preparedReference:template,nativeIds:removal.nativeIds};
 const owner=id=>scene.children.find(root=>root.userData.entityId===id);
 try{
  await view.preparePreview('wall','zarzas');view.sync();
  for(let turnCount=0;turnCount<20&&(!owner(gate.id)?.visible||!owner(other.id)?.visible);turnCount++)await turn();
  const original=owner(gate.id),inner=owner(other.id);
  assert(original?.visible);assert(inner?.visible);
  const cancelled=await coordinator.prepareBatch([],{signal,scene,dependents:view.prepareNativeWallRemoval([gate],{signal,template})});
  cancelled.abort();view.sync();assert.equal(owner(gate.id),original);
  const parts=view.prepareNativeWallRemoval([gate],{signal,template}),batch=await coordinator.prepareBatch([],{signal,scene,dependents:parts});
  batch.capturePresentation(()=>{assert.equal(original.visible,false);assert.equal(inner.visible,true);});
  assert.equal(original.visible,true);
  parts[0].acceptNativeBarrierBinding(proof);assert(batch.commit());
  assert.equal(owner(gate.id),undefined);
  state.elapsed=1.05;state.structures=[{...gate,gateOpen:.5},other];view.sync();
  assert.equal(owner(gate.id),undefined,'an intervening publication must never recreate the retired model');
  state.structures=[other];view.sync();assert.equal(owner(other.id),inner);
  const placed={...gate,id:'structure-19'};state.structures=[other,placed];view.sync();await turn();
  assert(owner(placed.id)?.visible);assert.equal(owner(gate.id),undefined);assert.deepEqual(errors,[]);
 }finally{coordinator.dispose();view.dispose();ground.geometry.dispose();ground.material.dispose();globalThis.fetch=previousFetch;}
});
