import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Scene} from 'three';
import {uniform} from 'three/tsl';
import {WebGPURenderer} from 'three/webgpu';
import {createWebGpuMountainBackdrop} from '../src/rendering/webgpu-mountain-backdrop.js';

function fixture(biome='canyons'){
 const scene=new Scene(),image={width:2048,height:512,closed:0,close(){this.closed++;}};
 const retired=[],errors=[];
 let admit;
 const queued=new Promise(resolve=>{admit=resolve;});
 const renderer={backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:async()=>{}}}},initTexture(){}};
 const admission={prepareAndPublish(mesh,options,publish){
  return new Promise((resolve,reject)=>admit({mesh,options,finish(){try{publish();resolve();}catch(error){reject(error);}}}));
 },deferRelease(mesh,release){retired.push(release);}};
 const backdrop=createWebGpuMountainBackdrop({biome,scene,renderer,admission,seed:712,site:{x:-43,z:78,center:{x:-31,z:139}},altitude:2.36,night:uniform(.25),
  wake(){},onError:error=>errors.push(error),fetchImpl:async url=>{assert.ok(url.includes(biome+'-hq-backdrop'));return {ok:true,blob:async()=>({})};},decode:async()=>image});
 return {scene,retired,errors,image,backdrop,queued};
}

for(const biome of ['savanna','grand_river','volcanoes','mangrove','canyons','desert'])test(`the admitted ${biome} atlas draws haze using the current camera uniform`,async()=>{
 const f=fixture(biome),job=await f.queued,{mesh}=job;
 try{
  assert.equal(mesh.parent,null);assert.equal(job.options.shadowPass,false);
  assert.equal(mesh.material.depthWrite,false);assert.equal(mesh.position.y,2.36);
  assert.ok(mesh.geometry.getAttribute('backdropHeight'));
  const canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}};
  const renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;
  const builder=renderer.backend.createNodeBuilder(mesh,renderer);
  builder.scene=f.scene;builder.camera=new PerspectiveCamera();builder.build();
  assert.match(builder.vertexShader,/cameraPosition/);
  assert.match(builder.vertexShader,/exp\(/);
  assert.match(builder.fragmentShader,/textureSample/);
  assert.match(builder.fragmentShader,/discard/);
  assert.match(builder.fragmentShader,/sRGBTransferOETF/);
  job.finish();assert.equal(await f.backdrop.ready,true);
  assert.equal(mesh.parent,f.scene);assert.equal(f.backdrop.visible,true);
 }finally{f.backdrop.dispose();f.retired.forEach(release=>release());}
 assert.equal(f.image.closed,1);assert.deepEqual(f.errors,[]);
});

test('a late Canyon pipeline cannot publish after its horizon is disposed',async()=>{
 const f=fixture(),job=await f.queued;
 f.backdrop.dispose();assert.equal(job.options.signal.aborted,true);
 assert.equal(f.image.closed,0);assert.equal(f.retired.length,1);
 job.finish();assert.equal(await f.backdrop.ready,false);
 assert.deepEqual(f.scene.children,[]);assert.deepEqual(f.errors,[]);
 f.retired[0]();assert.equal(f.image.closed,1);
});
