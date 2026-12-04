import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import RenderList from 'three/src/renderers/common/RenderList.js';
import {MeshStandardNodeMaterial,MeshBasicNodeMaterial,WebGPURenderer} from 'three/webgpu';
import {float} from 'three/tsl';
import {createWebGpuFarPair,createWebGpuFarPairSwap,createWebGpuFarChunkSwap} from '../src/rendering/webgpu-far-pair.js';
import {createWebGpuBiomeProps} from '../src/rendering/webgpu-biome-props.js';

const metadata={views:8,rotationViews:8,viewResolution:128,atlasWidth:1024,atlasHeight:1024,prelitAlphaEncoding:'srgb-encoded-linear-premultiplied',impostorWidth:2,impostorHeight:4,baseV:0};

test('transparent trees sort by the drawing camera while opaque, shadow and picking retain source order',()=>{
 const geometry=new THREE.BoxGeometry(),material=new MeshStandardNodeMaterial({alphaTest:.35});
 const source=new THREE.InstancedMesh(geometry,material,3),camera=new THREE.PerspectiveCamera();
 const items=[-110,-100,-10].map((z,i)=>({id:String(i),x:0,y:0,z,yaw:0,scale:1}));
 for(const [i,item] of items.entries())source.setMatrixAt(i,new THREE.Matrix4().makeTranslation(0,0,item.z));
 source.castShadow=true;
 const day=new THREE.Texture(),night=new THREE.Texture(),pair=createWebGpuFarPair({source,items,metadata,day,night,camera});
 const [opaque,card,nearFade,farFade]=pair.draws;
 const models=()=>Array.from({length:nearFade.count},(_,i)=>nearFade.instanceMatrix.array[16*i+14]);
 const cards=()=>Array.from({length:farFade.geometry.instanceCount},(_,i)=>farFade.geometry.attributes.wgFarBase.getZ(i));
 try{
  pair.activate(camera);
  const cloud=new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial({transparent:true,depthWrite:false}));
  try{
   const sortedAt=distance=>{
    const list=new RenderList({getNode:()=>null},new THREE.Scene(),camera);
    for(const object of [cloud,nearFade,farFade]){
     const z=object===cloud?distance:-object.geometry.boundingSphere.center.z;
     list.push(object,object.geometry,object.material,0,z,null,null);
    }
    list.sort();
    return list.transparent.map(item=>item.object);
   };
   assert.equal(sortedAt(15).at(-1),cloud);
   assert.equal(sortedAt(150)[0],cloud);
  }finally{cloud.material.dispose();cloud.geometry.dispose();}
  assert.deepEqual(models(),[-110,-100]);assert.deepEqual(cards(),models());
  const version=nearFade.instanceMatrix.version;
  camera.lookAt(0,0,1);camera.updateMatrixWorld();pair.updateCamera(camera);
  assert.equal(nearFade.instanceMatrix.version,version);
  pair.prepareTransition(camera);
  assert.deepEqual(models(),[-100,-110]);assert.deepEqual(cards(),models());
  pair.prepareTransition(camera);assert.equal(nearFade.instanceMatrix.version,version+1);
  pair.setSuppressed(['1']);pair.prepareTransition(camera);assert.deepEqual(cards(),[-110]);
  pair.setSuppressed([]);pair.prepareTransition(camera);assert.deepEqual(cards(),[-100,-110]);
  assert.equal(opaque.instanceMatrix.array[14],-110);assert.equal(card.geometry.attributes.wgFarBase.getZ(0),-110);
  assert.deepEqual(pair.draws.filter(mesh=>mesh.castShadow),[opaque]);
  for(const mesh of [nearFade,farFade]){assert.equal(mesh.material.depthWrite,false);assert.equal(mesh.material.transparent,true);}
  pair.fallback();assert.equal(nearFade.visible,false);assert.equal(farFade.visible,false);
 }finally{pair.dispose();source.dispose();geometry.dispose();material.dispose();day.dispose();night.dispose();}
});

function fixture(attributes=false,{shadow=true}={}){const geometry=attributes?new THREE.InstancedBufferGeometry():new THREE.BoxGeometry(2,2,2);if(attributes){const box=new THREE.BoxGeometry(2,2,2);geometry.index=box.index;for(const [name,value] of Object.entries(box.attributes))geometry.setAttribute(name,value);geometry.setAttribute('wgScale',new THREE.InstancedBufferAttribute(new Float32Array([1,1,1]),3));geometry.setAttribute('wgOffset',new THREE.InstancedBufferAttribute(new Float32Array([0,0,0]),3));geometry.instanceCount=1;}const material=new MeshStandardNodeMaterial({alphaTest:.35});material.castShadowNode=float(1);const source=attributes?new THREE.Mesh(geometry,material):new THREE.InstancedMesh(geometry,material,1);source.userData.nativePropSlot=0;source.castShadow=true;if(!attributes)source.setMatrixAt(0,new THREE.Matrix4());const camera=new THREE.PerspectiveCamera(),shadowCamera=new THREE.OrthographicCamera();camera.position.set(200,0,0);shadowCamera.layers.enable(30);const items=[{id:'tree',x:0,y:0,z:0,yaw:0,scale:1}],day=new THREE.Texture(),night=new THREE.Texture(),pair=createWebGpuFarPair({source,items,metadata,day,night,camera,...(shadow?{shadowLayer:30,shadowCameras:[shadowCamera],registerCaster:()=>()=>{}}:{})});return {source,camera,shadowCamera,pair,day,night};}
for(const attributes of [false,true])test(`far pair excludes color draw but preserves shadow and near fallback (${attributes?'attributes':'native'})`,()=>{const f=fixture(attributes);try{assert.equal(f.pair.group.visible,false);assert.equal(f.pair.activate(),'far');f.pair.group.visible=true;f.pair.group.updateMatrixWorld(true);assert.equal(f.pair.model.visible,true);assert.equal(f.camera.layers.test(f.pair.model.layers),false);assert.equal(f.shadowCamera.layers.test(f.pair.model.layers),true);assert.equal(f.pair.impostor.visible,true);assert.equal(f.pair.model.castShadow,true);assert.equal(f.pair.impostor.castShadow,false);const ray=new THREE.Raycaster(new THREE.Vector3(200,0,0),new THREE.Vector3(-1,0,0)),hits=[];f.pair.impostor.raycast(ray,hits);assert.ok(hits.length);assert.equal(hits[0].object.visible,true);assert.equal(hits[0].object.userData.nativePropSlot,0);f.pair.setSuppressed(['tree']);const hidden=[];f.pair.impostor.raycast(ray,hidden);assert.equal(hidden.length,0);f.pair.setSuppressed([]);f.camera.position.set(10,0,0);assert.equal(f.pair.updateCamera(f.camera),true);assert.equal(f.camera.layers.test(f.pair.model.layers),true);assert.equal(f.pair.impostor.visible,false);assert.equal(f.pair.model.geometry.getAttribute('wgFarReady').getX(0),1);assert.equal(f.pair.status().mode,'near');assert.equal(f.source.visible,true);}finally{f.pair.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}});
test('far-only drawing fails closed without a reserved shadow pass',()=>{const f=fixture(false,{shadow:false});try{assert.throws(()=>f.pair.activate(),/shadow pass/);assert.equal(f.source.visible,true);assert.equal(f.pair.group.visible,false);assert.equal(f.camera.layers.mask,1);}finally{f.pair.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}});
test('transition becomes shadow-only once the entire batch is far',()=>{const f=fixture();try{f.camera.position.set(100,0,0);assert.equal(f.pair.activate(),'transition');assert.equal(f.camera.layers.test(f.pair.model.layers),true);f.camera.position.set(200,0,0);assert.equal(f.pair.updateCamera(f.camera),true);assert.equal(f.pair.status().mode,'far');assert.equal(f.camera.layers.test(f.pair.model.layers),false);assert.equal(f.shadowCamera.layers.test(f.pair.model.layers),true);}finally{f.pair.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}});
test('approaching and receding preserve complementary coverage without re-admission',()=>{const f=fixture();try{assert.equal(f.pair.activate(),'far');f.camera.position.set(100,0,0);assert.equal(f.pair.updateCamera(f.camera),true);assert.equal(f.pair.status().mode,'transition');assert.equal(f.pair.impostor.visible,true);assert.equal(f.camera.layers.test(f.pair.model.layers),true);assert.equal(f.pair.model.geometry.getAttribute('wgFarReady').getX(0),1);f.camera.position.set(10,0,0);assert.equal(f.pair.updateCamera(f.camera),true);assert.equal(f.pair.status().mode,'near');assert.equal(f.pair.impostor.visible,false);f.camera.position.set(100,0,0);assert.equal(f.pair.updateCamera(f.camera),true);assert.equal(f.pair.status().mode,'transition');assert.equal(f.pair.impostor.visible,true);f.camera.position.set(200,0,0);assert.equal(f.pair.updateCamera(f.camera),true);assert.equal(f.pair.status().mode,'far');assert.equal(f.camera.layers.test(f.pair.model.layers),false);f.pair.fallback();f.camera.position.set(100,0,0);assert.equal(f.pair.updateCamera(f.camera),false);assert.equal(f.pair.status().mode,'fallback');assert.equal(f.pair.impostor.visible,false);assert.equal(f.pair.model.geometry.getAttribute('wgFarReady').getX(0),0);}finally{f.pair.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}});
test('mixed-distance batches retain both draws until every unsuppressed tree is near or far',()=>{const geometry=new THREE.BoxGeometry(2,2,2),material=new MeshStandardNodeMaterial({alphaTest:.35}),source=new THREE.InstancedMesh(geometry,material,2),camera=new THREE.PerspectiveCamera(),shadowCamera=new THREE.OrthographicCamera(),day=new THREE.Texture(),night=new THREE.Texture();material.castShadowNode=float(1);source.castShadow=true;source.setMatrixAt(0,new THREE.Matrix4());source.setMatrixAt(1,new THREE.Matrix4().makeTranslation(200,0,0));shadowCamera.layers.enable(30);const pair=createWebGpuFarPair({source,items:[{id:'a',x:0,y:0,z:0,yaw:0,scale:1},{id:'b',x:200,y:0,z:0,yaw:0,scale:1}],metadata,day,night,camera,shadowLayer:30,shadowCameras:[shadowCamera],registerCaster:()=>()=>{}});try{camera.position.set(0,0,0);assert.equal(pair.activate(),'transition');assert.equal(pair.impostor.visible,true);assert.equal(camera.layers.test(pair.model.layers),true);pair.setSuppressed(['b']);assert.equal(pair.status().mode,'near');assert.equal(pair.impostor.visible,false);pair.setSuppressed([]);assert.equal(pair.status().mode,'transition');assert.equal(pair.impostor.visible,true);camera.position.set(400,0,0);assert.equal(pair.updateCamera(camera),true);assert.equal(pair.status().mode,'far');assert.equal(shadowCamera.layers.test(pair.model.layers),true);}finally{pair.dispose();geometry.dispose();material.dispose();day.dispose();night.dispose();}});
for(const attributes of [false,true])test(`large tree keeps 3D coverage near its canopy (${attributes?'attributes':'native'})`,()=>{
 const f=fixture(attributes);f.pair.dispose();const metadataLarge={...metadata,impostorWidth:100},items=[{id:'tree',x:0,y:0,z:0,yaw:0,sx:2,sy:1,sz:1}],pair=createWebGpuFarPair({source:f.source,items,metadata:metadataLarge,day:f.day,night:f.night,camera:f.camera,shadowLayer:30,shadowCameras:[f.shadowCamera],registerCaster:()=>()=>{}});
 try{const modelRadius=pair.model.geometry.getAttribute('wgFarRadius').getX(0),billboardRadius=pair.impostor.geometry.getAttribute('wgFarRadius').getX(0);assert.ok(modelRadius>=100);assert.equal(modelRadius,billboardRadius);f.camera.position.set(185,0,0);assert.equal(pair.activate(),'near');assert.equal(pair.impostor.visible,false);assert.equal(f.camera.layers.test(pair.model.layers),true);f.camera.position.set(205,0,0);assert.equal(pair.updateCamera(f.camera),true);assert.equal(pair.status().mode,'transition');assert.equal(pair.impostor.visible,true);assert.equal(f.camera.layers.test(pair.model.layers),true);f.camera.position.set(230,0,0);assert.equal(pair.updateCamera(f.camera),true);assert.equal(pair.status().mode,'far');f.camera.position.set(185,0,0);assert.equal(pair.updateCamera(f.camera),true);assert.equal(pair.status().mode,'near');}finally{pair.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}
});

test('large world coordinates retain both draws around a float32 boundary',()=>{const f=fixture();f.pair.dispose();const base=10000000;f.source.position.set(base,0,0);f.camera.position.set(base+121,0,0);const pair=createWebGpuFarPair({source:f.source,items:[{id:'tree',x:base,y:0,z:0,yaw:0,scale:1}],metadata,day:f.day,night:f.night,camera:f.camera,shadowLayer:30,shadowCameras:[f.shadowCamera],registerCaster:()=>()=>{}});try{assert.equal(pair.activate(),'transition');assert.equal(f.camera.layers.test(pair.model.layers),true);assert.equal(pair.impostor.visible,true);f.camera.position.set(base+200,0,0);assert.equal(pair.updateCamera(f.camera),true);assert.equal(pair.status().mode,'far');}finally{pair.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}});

test('candidate bounds beyond the atlas expand both paired radii',()=>{const f=fixture();f.pair.dispose();f.source.geometry.boundingBox=new THREE.Box3(new THREE.Vector3(-20,-1,-1),new THREE.Vector3(2,1,3));const pair=createWebGpuFarPair({source:f.source,items:[{id:'tree',x:0,y:0,z:0,yaw:0,scale:1}],metadata,day:f.day,night:f.night,camera:f.camera,shadowLayer:30,shadowCameras:[f.shadowCamera],registerCaster:()=>()=>{}});try{const a=pair.model.geometry.getAttribute('wgFarRadius').getX(0),b=pair.impostor.geometry.getAttribute('wgFarRadius').getX(0);assert.ok(a>20);assert.equal(a,b);}finally{pair.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}});

test('missing or invalid bounds are computed on the clone without mutating the source',()=>{for(const invalid of [null,new THREE.Box3(new THREE.Vector3(-Infinity,0,0),new THREE.Vector3(Infinity,1,1))]){const f=fixture();f.pair.dispose();f.source.geometry.boundingBox=invalid;const pair=createWebGpuFarPair({source:f.source,items:[{id:'tree',x:0,y:0,z:0,yaw:0,scale:1}],metadata,day:f.day,night:f.night,camera:f.camera});try{assert.equal(f.source.geometry.boundingBox,invalid);assert.ok(pair.model.geometry.boundingBox.isBox3);assert.ok(pair.model.geometry.getAttribute('wgFarRadius').getX(0)>=Math.SQRT2);}finally{pair.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}}});

test('non-finite vertex bounds reject the candidate and release clones while retaining the 3D source',()=>{const f=fixture();f.pair.dispose();f.source.geometry.boundingBox=null;f.source.geometry.getAttribute('position').setX(0,NaN);let disposed=0;for(const resource of [f.source.geometry,f.source.material]){const clone=resource.clone.bind(resource);resource.clone=()=>{const copy=clone();copy.addEventListener('dispose',()=>disposed++);return copy;};}const report=console.error;console.error=()=>{};try{assert.throws(()=>createWebGpuFarPair({source:f.source,items:[{id:'tree',x:0,y:0,z:0,yaw:0,scale:1}],metadata,day:f.day,night:f.night,camera:f.camera}),/bounds unavailable/);assert.equal(disposed,2);assert.equal(f.source.visible,true);assert.equal(f.source.geometry.boundingBox,null);}finally{console.error=report;f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}});

test('GPU-only positions reject even an apparently valid box without modifying the source',()=>{const f=fixture();f.pair.dispose();const geometry=f.source.geometry,position=new THREE.GLBufferAttribute({},0,3,4,3),box=new THREE.Box3(new THREE.Vector3(-1,-1,-1),new THREE.Vector3(1,1,1));geometry.setAttribute('position',position);geometry.boundingBox=box;try{assert.throws(()=>createWebGpuFarPair({source:f.source,items:[{id:'tree',x:0,y:0,z:0,yaw:0,scale:1}],metadata,day:f.day,night:f.night,camera:f.camera}),/bounds unavailable/);assert.equal(geometry.getAttribute('position'),position);assert.equal(geometry.boundingBox,box);assert.equal(f.source.visible,true);}finally{geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}});

test('the stored float32 radius never rounds below the required bound',()=>{const f=fixture();f.pair.dispose();const width=200000001,pair=createWebGpuFarPair({source:f.source,items:[{id:'tree',x:0,y:0,z:0,yaw:0,scale:1}],metadata:{...metadata,impostorWidth:width},day:f.day,night:f.night,camera:f.camera});try{const a=pair.model.geometry.getAttribute('wgFarRadius').getX(0),b=pair.impostor.geometry.getAttribute('wgFarRadius').getX(0);assert.ok(a>=width/2);assert.equal(a,b);}finally{pair.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}});

test('pair swap waits for admission, rejects stale work and restores its source atomically',async()=>{const f=fixture();f.pair.dispose();const scene=new THREE.Scene();scene.add(f.source);let complete,requested,release=0,revision=1;const admission={prepareAndPublish(object,options,publish){requested={object,options,publish};return new Promise(resolve=>{complete=()=>{if(!options.signal.aborted)publish();resolve();};});}},swap=createWebGpuFarPairSwap({admission,getCamera:()=>f.camera}),args=()=>({source:f.source,items:[{id:'tree',x:0,y:0,z:0,yaw:0,scale:1}],assets:{metadata,day:f.day,night:f.night,release(){release++;}},isCurrent:()=>revision===1,shadowLayer:30,shadowCameras:[f.shadowCamera],registerCaster:()=>()=>{}});try{const stale=swap.offer(args());assert.equal(f.source.visible,true);assert.equal(requested.object.visible,false);revision=2;complete();assert.equal(await stale,false);assert.equal(f.source.visible,true);assert.equal(release,1);revision=1;const next=swap.offer(args());complete();assert.equal(await next,true);assert.equal(f.source.visible,false);assert.equal(swap.status().mode,'far');f.camera.position.set(0,0,0);assert.equal(swap.updateCamera(f.camera),true);assert.equal(swap.status().mode,'near');assert.equal(swap.restore(),true);assert.equal(f.source.visible,true);assert.equal(release,2);}finally{swap.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}});
test('cancelled admission retains one slot until its underlying work settles',async()=>{const f=fixture();f.pair.dispose();const scene=new THREE.Scene();scene.add(f.source);let finish,released=0;const admission={prepareAndPublish(object,options,publish){return new Promise(resolve=>{finish=()=>{if(!options.signal.aborted)publish();resolve();};});}},swap=createWebGpuFarPairSwap({admission,getCamera:()=>f.camera}),args=()=>({source:f.source,items:[{id:'tree',x:0,y:0,z:0,yaw:0,scale:1}],assets:{metadata,day:f.day,night:f.night,release(){released++;}},isCurrent:()=>true,shadowLayer:30,shadowCameras:[f.shadowCamera],registerCaster:()=>()=>{}});try{const first=swap.offer(args());assert.equal(await swap.offer(args()),false);assert.equal(released,1);assert.equal(swap.status().pending,true);finish();assert.equal(await first,false);assert.equal(swap.status().pending,false);assert.equal(released,2);assert.equal(f.source.visible,true);}finally{swap.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}});
test('all batches of a chunk publish together only after admission and current revision',async()=>{const a=fixture(),b=fixture();a.pair.dispose();b.pair.dispose();const parent=new THREE.Group();parent.add(a.source,b.source);let finish,release=0,current=true,observed;const admission={prepareAndPublish(object,options,publish){assert.equal(options.include.length,8);assert.equal(options.include.filter(mesh=>mesh.material.transparent&&!mesh.material.depthWrite&&!mesh.castShadow).length,4);return new Promise(resolve=>{finish=()=>{if(!options.signal.aborted)publish();resolve();};});}},swap=createWebGpuFarChunkSwap({admission,getCamera:()=>a.camera,onChange(){observed=[a.source.visible,b.source.visible];}}),entry=(f,id)=>({source:f.source,items:[{id,x:0,y:0,z:0,yaw:0,scale:1}],assets:{metadata,day:f.day,night:f.night,release(){release++;}}}),offer=()=>swap.offer({entries:[entry(a,'a'),entry(b,'b')],isCurrent:()=>current,shadowLayer:30,shadowCameras:[a.shadowCamera],registerCaster:()=>()=>{}});try{const stale=offer();assert.deepEqual([a.source.visible,b.source.visible],[true,true]);current=false;finish();assert.equal(await stale,false);assert.equal(release,2);current=true;const accepted=offer();assert.deepEqual([a.source.visible,b.source.visible],[true,true]);finish();assert.equal(await accepted,true);assert.deepEqual(observed,[false,false]);assert.equal(swap.status().parts,2);assert.deepEqual(swap.status().modes,['far','far']);assert.equal(swap.restore(),true);assert.deepEqual([a.source.visible,b.source.visible],[true,true]);assert.equal(release,4);}finally{swap.dispose();for(const f of [a,b]){f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}}});
test('caster identity remains registered until deferred GPU release, then unregisters once',async()=>{const f=fixture();f.pair.dispose();const scene=new THREE.Scene();scene.add(f.source);const registered=new Set(),deferred=[],released=[];const admission={async prepareAndPublish(object,options,publish){publish();},deferRelease(object,dispose){deferred.push(dispose);}},swap=createWebGpuFarChunkSwap({admission,getCamera:()=>f.camera});const registerCaster=model=>{assert.notEqual(model,f.source);assert.equal(model.userData.wgFarShadow,true);registered.add(model);return ()=>{assert.equal(registered.delete(model),true);};};try{assert.equal(await swap.offer({entries:[{source:f.source,items:[{id:'tree',x:0,y:0,z:0,yaw:0,scale:1}],assets:{metadata,day:f.day,night:f.night,release(){released.push(1);}}}],isCurrent:()=>true,shadowLayer:30,shadowCameras:[f.shadowCamera],registerCaster}),true);assert.equal(registered.size,1);swap.restore();assert.equal(f.source.visible,true);assert.equal(registered.size,1);assert.equal(deferred.length,1);deferred[0]();assert.equal(registered.size,0);assert.equal(released.length,1);}finally{swap.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}});
test('chunk publishes the latest night phase even if it changed during admission',async()=>{const f=fixture();f.pair.dispose();const scene=new THREE.Scene();scene.add(f.source);let finish,phase=.2,observed;const admission={prepareAndPublish(object,options,publish){return new Promise(resolve=>{finish=()=>{publish();resolve();};});}},swap=createWebGpuFarChunkSwap({admission,getCamera:()=>f.camera,onChange(){observed=swap.status().nights;}});try{const result=swap.offer({entries:[{source:f.source,items:[{id:'tree',x:0,y:0,z:0,yaw:0,scale:1}],assets:{metadata,day:f.day,night:f.night,release(){}}}],isCurrent:()=>true,shadowLayer:30,shadowCameras:[f.shadowCamera],registerCaster:()=>()=>{},night:.2,getNight:()=>phase});phase=.8;finish();assert.equal(await result,true);assert.deepEqual(observed,[.8]);assert.equal(f.source.visible,false);}finally{swap.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}});
test('detached source retains fallback until coverage is explicitly confirmed',async()=>{const f=fixture();f.pair.dispose();const scene=new THREE.Scene(),other=new THREE.Group();scene.add(f.source,other);let releases=0;const swap=createWebGpuFarChunkSwap({admission:{async prepareAndPublish(object,options,publish){publish();}},getCamera:()=>f.camera});try{assert.equal(await swap.offer({entries:[{source:f.source,items:[{id:'tree',x:0,y:0,z:0,yaw:0,scale:1}],assets:{metadata,day:f.day,night:f.night,release(){releases++;}}}],isCurrent:()=>true,shadowLayer:30,shadowCameras:[f.shadowCamera],registerCaster:()=>()=>{}}),true);other.add(f.source);assert.equal(swap.restore(),false);assert.equal(swap.retireSafely(()=>false),false);assert.equal(swap.status().active,true);assert.equal(releases,0);assert.equal(swap.retireSafely(()=>true),true);assert.equal(f.source.visible,true);assert.equal(swap.status().active,false);assert.equal(releases,1);}finally{swap.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}});

for(const [biome,file] of [['sabana','savanna'],['manglares','mangrove']])test(`real ${biome} near-tree far pair preserves surface and fits eight WebGPU vertex buffers`,async()=>{
 const pack=JSON.parse(await readFile(new URL(`../public/content/biome-${file}.json`,import.meta.url),'utf8')),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),instances=Array.from({length:20},()=>[]),turn=()=>new Promise(resolve=>setTimeout(resolve,10));
 const items=[{id:'tree',slot:0,x:20,y:0,z:0,yaw:0,sx:1,sy:1,sz:1}];instances[0]=items;camera.position.set(20,3,10);
 const props=createWebGpuBiomeProps({scene,state:{biome,suppressed:[]},biomePack:pack,instanceContract:'attributes',initialSlots:[0],pipelineAdmission:{prepare(){},async prepareAndPublish(_object,_options,publish){publish();}},byteLoader:async url=>{const bytes=await readFile(new URL('../public'+url,import.meta.url));return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);},imageLoader:async()=>({close(){}})});
 const day=new THREE.Texture(),night=new THREE.Texture();let pair;
 try{
  props.updateCamera(camera);props.replace({cx:0,cz:0,instances},1);await props.ready;let source;
  for(let i=0;i<300&&!source;i++){scene.traverse(object=>{if(object.isMesh&&object.geometry.getAttribute('wgNearBounds'))source=object;});if(!source)await turn();}
  assert.ok(source,'actual near texture variant must be published');assert.ok(source.geometry.getAttribute('uv1'));assert.ok(source.geometry.getAttribute('wgNearStart'));
  for(const name of ['position','normal','uv','uv1']){const attribute=source.geometry.getAttribute(name);assert.ok((attribute.data?.array??attribute.array) instanceof Float32Array);}
  const batchBox=source.geometry.boundingBox.clone(),localBox=new THREE.Box3().setFromBufferAttribute(source.geometry.getAttribute('position'));
  pair=createWebGpuFarPair({source,items,metadata,day,night,camera});assert.deepEqual(pair.model.geometry.boundingBox,batchBox);
  const expected=Math.hypot(Math.max(Math.abs(localBox.min.x),Math.abs(localBox.max.x)),Math.max(Math.abs(localBox.min.z),Math.abs(localBox.max.z)))+.001;
  assert.ok(Math.abs(pair.model.geometry.getAttribute('wgFarRadius').getX(0)-Math.max(1.001,expected))<.0001);
  for(const property of ['map','normalMap','roughnessMap','metalnessMap','colorNode','normalNode','roughnessNode','metalnessNode','castShadowNode'])assert.equal(pair.model.material[property],source.material[property],property);
  assert.deepEqual(pair.model.material.color,source.material.color);assert.equal(pair.model.material.roughness,source.material.roughness);
  const canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}},renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;
  const builder=renderer.backend.createNodeBuilder(pair.model,renderer);builder.scene=scene;builder.camera=camera;builder.build();
  const attributes=builder.getAttributesArray().map(node=>node.node?.attribute??pair.model.geometry.getAttribute(node.name)).filter(Boolean),buffers=new Set(attributes.map(attribute=>attribute.isInterleavedBufferAttribute?attribute.data:attribute));
  assert.equal(buffers.size,8);assert.ok(attributes.length<=16);assert.match(builder.vertexShader,/wgNearBounds/);assert.match(builder.vertexShader,/wgNearStart/);assert.match(builder.vertexShader,/wgRotation/);assert.match(builder.vertexShader,/wgFarRadius/);
  const base=pair.model.geometry.getAttribute('wgFarBase'),radius=pair.model.geometry.getAttribute('wgFarRadius'),ready=pair.model.geometry.getAttribute('wgFarReady');assert.equal(base.data,radius.data);assert.equal(base.data.isInstancedInterleavedBuffer,true);const immutable=base.data.array.slice();pair.fallback();assert.equal(ready.getX(0),0);pair.setSuppressed(['tree']);assert.deepEqual(base.data.array,immutable);assert.equal(pair.model.geometry.getAttribute('wgOffset').getX(0),1e9);pair.setSuppressed([]);assert.equal(pair.model.geometry.getAttribute('wgOffset').getX(0),20);
  const shadow=new MeshBasicNodeMaterial({alphaTest:.35});shadow.colorNode=pair.model.material.castShadowNode;shadow.positionNode=pair.model.material.positionNode;const shadowBuilder=renderer.backend.createNodeBuilder(pair.model,renderer);shadowBuilder.material=shadow;shadowBuilder.scene=scene;shadowBuilder.camera=camera;shadowBuilder.build();assert.match(shadowBuilder.fragmentShader,/textureSample/);shadow.dispose();
 }finally{pair?.dispose();props.dispose();day.dispose();night.dispose();}
});

test('Manglares fades around the baked anchor and retains the 3D source above the horizon',()=>{
 const f=fixture(true);f.pair.dispose();
 const tree={id:'palm',x:0,y:0,z:0,yaw:Math.PI/2,sx:2,sy:1,sz:3};
 const atlas={...metadata,packBiome:'mangrove',localBase:[1,0,2],impostorWidth:20};
 const options={source:f.source,items:[tree],metadata:atlas,day:f.day,night:f.night,camera:f.camera,
  shadowLayer:30,shadowCameras:[f.shadowCamera],registerCaster:()=>()=>{}};
 const pair=createWebGpuFarPair(options);
 function move(x,y){f.camera.position.set(x,y,-2);pair.updateCamera(f.camera);pair.prepareTransition(f.camera);}
 try{
  const anchor=pair.model.geometry.getAttribute('wgFarAtlas');
  assert.deepEqual(Array.from(anchor.array),[6,0,-2,0]);
  assert.equal(pair.impostor.geometry.getAttribute('wgFarAtlas'),anchor);
  const canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}};
  const renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;
  for(const draw of pair.draws){
   const builder=renderer.backend.createNodeBuilder(draw,renderer);
   builder.scene=new THREE.Scene();builder.camera=f.camera;builder.build();
   assert.match(builder.vertexShader,/wgFarAtlas/);
   assert.match(builder.vertexShader,/wgFarReady/);
   assert.doesNotMatch(builder.vertexShader,/wgFarRadius/);
  }
  f.camera.position.set(99,0,-2);
  assert.equal(pair.activate(),'transition');
  assert.equal(pair.draws[3].geometry.instanceCount,1);
  pair.setRange(120,160);assert.equal(pair.status().mode,'near');
  pair.setRange(90,120);assert.equal(pair.status().mode,'transition');
  move(210,0);assert.equal(pair.status().mode,'far');
  move(210,100);assert.equal(pair.status().mode,'transition');assert.equal(pair.draws[3].geometry.instanceCount,1);
  move(210,180);assert.equal(pair.draws[3].geometry.instanceCount,0);
  assert.equal(f.camera.layers.test(pair.model.layers),true);assert.equal(pair.model.castShadow,true);
  pair.setSuppressed(['palm']);assert.equal(pair.impostor.geometry.getAttribute('wgFarReady').getX(0),0);
 }finally{pair.dispose();}
 const tall=createWebGpuFarPair({...options,metadata:{...atlas,impostorHeight:25}});
 try{
  f.camera.position.set(196,0,-2);assert.equal(tall.activate(),'near');
  assert.equal(tall.model.geometry.getAttribute('wgFarAtlas').getW(0),1);
  f.camera.position.x=225;tall.updateCamera(f.camera);tall.prepareTransition(f.camera);
  assert.equal(tall.draws[3].geometry.instanceCount,1);
 }finally{tall.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}
});

test('quality changes during atlas admission reach the first published tree draw',async()=>{
 const f=fixture();f.pair.dispose();new THREE.Group().add(f.source);
 f.camera.position.set(105,0,0);
 let finish,admitted;
 const admission={prepareAndPublish(group,options,publish){
  admitted=options.include;return new Promise(resolve=>{finish=()=>{publish();resolve();};});
 }};
 const swap=createWebGpuFarChunkSwap({admission,getCamera:()=>f.camera});
 const assets={metadata:{...metadata,packBiome:'mangrove',localBase:[0,0,0]},day:f.day,night:f.night,release(){}};
 const entry={source:f.source,assets,items:[{id:'palm',x:0,y:0,z:0,yaw:0,scale:1}]};
 try{
  const acquiring=swap.offer({entries:[entry],isCurrent:()=>true});
  assert.equal(swap.status().pending,true);
  swap.setRange(120,160);finish();assert.equal(await acquiring,true);
  assert.deepEqual(swap.status().modes,['near']);
  assert.ok(admitted.every(m=>m.material._wgFarRange.x===120));
  swap.setRange(90,120);swap.prepareTransitions(f.camera);
  assert.deepEqual(swap.status().modes,['transition']);assert.equal(admitted[3].geometry.instanceCount,1);
 }finally{swap.dispose();f.source.geometry.dispose();f.source.material.dispose();f.day.dispose();f.night.dispose();}
});
