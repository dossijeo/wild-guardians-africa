import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Matrix4,Raycaster,Vector3,DoubleSide} from 'three';
import {MeshStandardNodeMaterial} from 'three/webgpu';
import {uniform} from 'three/tsl';
import {nativeGateCrossingFixture} from './helpers/native-gate-crossings.js';
import {gateMeshPrototype} from './helpers/gate-mesh-source.js';
import {NativeWall} from '../src/rendering/walls.js';
import {createNativeGateGpuBinding} from '../src/rendering/native-gate-gpu-binding.js';
import {copyNativeRoutePresentation} from '../src/world/native-route-presentation.js';
import {createNativeGateGpuClock,createRecoveredGateOpening} from '../src/rendering/native-gate-gpu-clock.js';
import {installRemoteClockBindings} from '../src/rendering/remote-clock-bindings.js';
import {captureRecoveredGateOpenings} from '../src/rendering/remote-recovery-pose.js';
import {nativeGateCollisionProxies} from '../src/world/wild-engine/spatial-wall-bridge.js';

function fixture({material='zarzas',reversing=false,yaw=0}={}){
 const f=nativeGateCrossingFixture({materials:[material],opening:reversing?1:0,yaw});
 let old;if(reversing){assert.equal(f.service.prepareMotion().status,'prepared');old=f.service.read(f.gates[0].id);}
 const turn=(x,z)=>[x*Math.cos(yaw)+z*Math.sin(yaw),-x*Math.sin(yaw)+z*Math.cos(yaw)],request=f.route({origin:turn(.05,reversing?-old.triggerRadius-.1:-6),points:[turn(.05,6)]}),admitted=f.admit(request);assert.equal(admitted.status,'admitted');
 const packet=f.bridge.captureNativeRoutePresentation(admitted.routeHandle),gate=packet.gates[0],entity={...f.gates[0],hp:1,maxHp:1},prototype=gateMeshPrototype(material);prototype.material.dispose();prototype.material=new MeshStandardNodeMaterial({side:DoubleSide});
 const wall=new NativeWall({[material+'_puerta']:prototype},entity,10),parent=new Group();new Matrix4().fromArray(gate.rootMatrix).decompose(parent.position,parent.quaternion,parent.scale);parent.scale.divide(wall.scale);parent.add(wall);
 let at=packet.startTime;
 const motion={timeNode:uniform(0),status:()=>({installed:{nativeRoute:packet.nativeRoute,start:{at:packet.startTime},end:{at:packet.endTime}}})},binding=createNativeGateGpuBinding({wall,presentation:gate,motion,getPickTime:()=>at});
 return {...f,packet,gate,entity,wall,parent,binding,motion,set pickTime(value){at=value;},close(){binding.dispose();wall.dispose();prototype.material.dispose();f.session.dispose();}};
}
const near=(a,b,tolerance=3e-6)=>assert(Math.abs(a-b)<=tolerance,`${a} != ${b}`);

test('opening recovery captures the exact gate uniform on the main camera draw',()=>{
 const motion=createRecoveredGateOpening(.33193686600877,252.116),camera={},shadowCamera={},mesh={frustumCulled:true};
 const gates=[{gateId:7,mesh,openingNode:motion.openingNode}];
 const binding={isNodeUniformsGroup:true,uniforms:[motion.openingNode,uniform(motion.sampleOpening())].map((node,i)=>
  ({nodeUniform:{node},itemSize:1,offset:i+3}))};
 const calls=[],draw=object=>calls.push(object),backend={draw,get:()=>({buffer:{__remoteGpuId:'Buffer:1'}})};
 const render=camera=>()=>{assert.equal(mesh.frustumCulled,false);backend.draw({object:mesh,camera,getBindings:()=>[{bindings:[binding]}]});return true;};
 assert.deepEqual(captureRecoveredGateOpenings(backend,gates,camera,render(shadowCamera)),{rendered:true,witness:null});
 assert.deepEqual(captureRecoveredGateOpenings(backend,gates,camera,render(camera)),
  {rendered:true,witness:[{gateId:7,id:'Buffer:1',offset:12}]});
 assert.equal(calls.length,2);
 assert.equal(mesh.frustumCulled,true);
 assert.equal(backend.draw,draw);
});

test('native route capture includes each reserved gate and preserves the native motor and authority',()=>{
 const f=nativeGateCrossingFixture({materials:['zarzas','empalizada'],positions:[-3,3]});try{
  const admitted=f.admit(f.route({origin:[.05,-9],points:[[.05,9]]}));assert.equal(admitted.status,'admitted');
  const sequence=f.w.nav_intent_transition_sequence(),time=f.w.nav_intent_effective_time(),clocks=f.gates.map(gate=>f.service.read(gate.id));
  const packet=f.bridge.captureNativeRoutePresentation(admitted.routeHandle),copied=copyNativeRoutePresentation(packet);
  assert.equal(packet.gates.length,2);assert.deepEqual(packet.gates.map(g=>g.entityId),f.gates.map(g=>g.id));
  assert.equal(f.w.nav_intent_transition_sequence(),sequence);assert.equal(f.w.nav_intent_effective_time(),time);assert.deepEqual(f.gates.map(gate=>f.service.read(gate.id)),clocks);
  for(const gate of packet.gates){assert.equal(gate.rows[0],packet.startTime);assert.equal(gate.rows.at(-2),packet.endTime);assert.equal(gate.rows[1],0);assert.equal(gate.rows.at(-1),1);assert.notEqual(gate.positions,copied.gates.find(g=>g.gateId===gate.gateId).positions);}
  const wrong={...packet,gates:[{...packet.gates[0],nativeRoute:{...packet.nativeRoute,assignmentSequence:999}}]};assert.throws(()=>copyNativeRoutePresentation(wrong),/gate presentation/);
  assert.throws(()=>copyNativeRoutePresentation({...packet,gates:[packet.gates[0],packet.gates[0]]}),/Duplicate/);
 }finally{f.session.dispose();}
});

test('gate material preparation is hidden, retains the original mesh and stops CPU vertex updates only on activation',()=>{
 const f=fixture();try{
  const mesh=f.wall.parts[0].mesh,geometry=mesh.geometry,source=mesh.material,position=geometry.attributes.position,normal=geometry.attributes.normal,raycast=mesh.raycast,bytes=position.array.slice();
  assert.equal(mesh.material,source);assert.equal(f.wall.nativeGpuGate,undefined);assert.equal(mesh.raycast,raycast);
  f.binding.activate();assert.equal(f.wall.nativeGpuGate,f.binding);assert.equal(mesh.geometry,geometry);assert.equal(geometry.attributes.position,position);assert.equal(mesh.material,f.binding.material);
  const versions=[position.version,normal.version];f.wall.update({...f.entity,gateOpen:.8},undefined,10.5);assert.deepEqual([position.version,normal.version],versions);assert.deepEqual(position.array,bytes);
  assert.throws(()=>f.wall.bindNativeGateMechanism(f.bridge.nativeGateMechanism(f.gate.entityId)),/Invalid native gate mechanism binding/);assert.equal(mesh.material,f.binding.material);
  assert.throws(()=>f.wall.update({...f.entity,hp:.5},undefined,10.5),/prepared geometry/);
  f.binding.rollback();assert.equal(mesh.material,source);assert.equal(mesh.raycast,raycast);assert.equal(f.wall.nativeGpuGate,null);
  f.binding.activate();f.binding.commit();assert.throws(()=>f.binding.rollback(),/ownership changed/);assert.equal(mesh.material,f.binding.material);
 }finally{f.close();}
});

for(const material of ['zarzas','empalizada','reforzado'])test(`${material}: the captured gate curve and input surface match C++ through a closing prefix and reopening`,()=>{
 const f=fixture({material,reversing:true,yaw:.37});try{
  f.binding.activate();assert.equal(f.bridge.beginNativeRouteExecution().status,'started');
  const times=[10,10.05,...Array.from(f.gate.rows).filter((_,i)=>i%2===0)].sort((a,b)=>a-b),unique=[...new Set(times)],position=f.wall.parts[0].mesh.geometry.attributes.position,bytes=position.array.slice(),version=position.version;
  for(const at of unique){
   assert.equal(f.advance(at).status,'advanced');f.pickTime=at;const pose=f.bridge.nativeGateMechanismPose(f.gate.entityId);near(f.binding.sampleOpening(at),pose.opening);
   const vertices=f.bridge.nativeGateMechanismWorldVertices(f.gate.entityId);
   for(let i=0;i<f.gate.leafFlags.length;i+=3){
    if(!f.gate.leafFlags[i])continue;
    const a=new Vector3().fromArray(vertices,i*3),b=new Vector3().fromArray(vertices,(i+1)*3),c=new Vector3().fromArray(vertices,(i+2)*3),normal=b.clone().sub(a).cross(c.clone().sub(a));if(normal.lengthSq()<1e-8)continue;
    normal.normalize();const center=a.clone().add(b).add(c).multiplyScalar(1/3),hits=[],ray=new Raycaster(center.clone().addScaledVector(normal,.1),normal.clone().negate());
    f.binding.raycast(ray,hits);assert(hits.some(hit=>hit.object===f.binding.mesh&&hit.point.distanceTo(center)<2e-5),`${material} missing native leaf hit at ${at}`);break;
   }
  }
  assert.deepEqual(position.array,bytes);assert.equal(position.version,version);
 }finally{f.close();}
});

for(const {openingDirection,openingDegrees} of [{openingDirection:-1},{openingDegrees:89}])test(`gate travel ${openingDegrees??-90} renders and picks the native saved pose`,()=>{
 const f=nativeGateCrossingFixture({opening:1,yaw:.37,install:false}),gate=f.gates[0],prototype=gateMeshPrototype('zarzas');
 let wall,binding;
 try{
  if(openingDirection!==undefined)gate.gateOpenDirection=openingDirection;
  if(openingDegrees!==undefined)gate.gateOpenDegrees=openingDegrees;
  const navigationBarriers=f.session.core.addBarriersBatch(nativeGateCollisionProxies(f.session.core,gate));
  assert.equal(f.service.installMechanism(gate.id,gate.material,{navigationBarriers,openingDirection,openingDegrees}).status,'installed');
  const pose=f.bridge.nativeGateMechanism(gate.id),at=pose.sampledAt;
  assert.equal(pose.openingDirection,openingDirection);assert.equal(pose.openingDegrees,openingDegrees);assert.equal(pose.opening,1);
  const worldBoundary={version:1,authorityEpoch:pose.authorityEpoch,nativeSession:pose.nativeSession,ticket:42,effectiveTime:at};
  const packet={kind:'native-gate-presentation',version:1,worldBoundary,gateId:pose.gateId,entityId:gate.id,mechanism:pose.mechanism,modelId:pose.modelId,
   openingDirection:pose.openingDirection,openingDegrees:pose.openingDegrees,rootMatrix:pose.rootMatrix,hinge:[-.62,0,0],startTime:at,endTime:at,rows:Float64Array.of(at,pose.opening),
   positions:pose.positions,leafFlags:pose.leafFlags,authorizedAutonomy:false};
  prototype.material.dispose();prototype.material=new MeshStandardNodeMaterial({side:DoubleSide});
  wall=new NativeWall({zarzas_puerta:prototype},{...gate,hp:1,maxHp:1},at);
  const parent=new Group();new Matrix4().fromArray(packet.rootMatrix).decompose(parent.position,parent.quaternion,parent.scale);parent.scale.divide(wall.scale);parent.add(wall);
  const motion=createNativeGateGpuClock(packet);
  assert.throws(()=>createNativeGateGpuBinding({wall,presentation:{...packet,openingDirection:undefined,openingDegrees:undefined},motion,getPickTime:()=>at}),/direction or angle/);
  binding=createNativeGateGpuBinding({wall,presentation:packet,motion,getPickTime:()=>at});binding.activate();
  const vertices=f.bridge.nativeGateMechanismWorldVertices(gate.id),index=packet.leafFlags.findIndex((value,i)=>i%3===0&&value&&
   new Vector3().fromArray(vertices,(i+1)*3).sub(new Vector3().fromArray(vertices,i*3))
    .cross(new Vector3().fromArray(vertices,(i+2)*3).sub(new Vector3().fromArray(vertices,i*3))).lengthSq()>1e-8);
  assert(index>=0);
  const a=new Vector3().fromArray(vertices,index*3),b=new Vector3().fromArray(vertices,(index+1)*3),c=new Vector3().fromArray(vertices,(index+2)*3);
  const normal=b.clone().sub(a).cross(c.clone().sub(a)).normalize(),center=a.add(b).add(c).multiplyScalar(1/3),hits=[];
  binding.raycast(new Raycaster(center.clone().addScaledVector(normal,.2),normal.negate()),hits);
  assert(hits.some(hit=>hit.object===binding.mesh&&hit.point.distanceTo(center)<2e-5));
 }finally{binding?.dispose();wall?.dispose();prototype.material.dispose();f.session.dispose();}
});

test('retiring a gate returns picking and geometry immediately without undoing a later binding',()=>{
 const f=fixture();
 try{
  const mesh=f.wall.parts[0].mesh,original=mesh.material,cast=mesh.raycast;
  f.binding.activate();f.binding.commit();
  f.binding.detach();
  assert.equal(f.wall.nativeGpuGate,null);
  assert.equal(mesh.material,original);
  assert.equal(mesh.raycast,cast);
  const position=mesh.geometry.attributes.position,version=position.version;
  f.wall.update({...f.entity,gateOpen:.7},undefined,10.5);
  assert.ok(position.version>version);
  const next=createNativeGateGpuBinding({wall:f.wall,presentation:f.gate,motion:f.motion,getPickTime:()=>10.5});
  next.activate();next.commit();
  f.binding.dispose();
  assert.ok(next.current());
  next.dispose();
 }finally{f.close();}
});

test('gate placement and immutable geometry mismatch reject before publishing a material',()=>{
 const f=fixture();try{
  const mesh=f.wall.parts[0].mesh,source=mesh.material;f.parent.position.x+=1;
  assert.equal(f.binding.canActivate(),false);assert.throws(()=>f.binding.activate(),/changed/);assert.equal(mesh.material,source);
  f.parent.position.x-=1;const gate={...f.gate,positions:f.gate.positions.slice()};gate.positions[0]+=.1;
  assert.throws(()=>createNativeGateGpuBinding({wall:f.wall,presentation:gate,motion:f.motion,getPickTime:()=>10}),/geometry mismatch/);assert.equal(mesh.material,source);
 }finally{f.close();}
});

test('an unpublished gate refresh keeps its material and clock, updates input timing and seals on commit',()=>{
 const f=fixture(),hook=installRemoteClockBindings({backend:{get(){return {};},updateBinding(){}}},{registerClockBinding(){throw Error('Uncompiled binding');}});let binding;
 try{
  const boundary={version:1,authorityEpoch:'gate-owner',nativeSession:1,ticket:3,effectiveTime:f.gate.startTime},gate={...f.gate,nativeRoute:undefined,worldBoundary:boundary},motion=createNativeGateGpuClock(gate);let at=gate.startTime;
  binding=createNativeGateGpuBinding({wall:f.wall,presentation:gate,motion,getPickTime:()=>at});const material=binding.material,clock=motion.clockNode,key=clock.getCacheKey(),geometry=binding.mesh.geometry;
  const start=gate.startTime+.5,next={...gate,worldBoundary:{...boundary,ticket:4,effectiveTime:start},startTime:start,endTime:start+2,rows:new Float64Array([start,0,start+1,.5,start+2,1])};
  assert(binding.retarget(next,{retagClock:hook.retagNativeGate}));assert.equal(binding.material,material);assert.equal(motion.clockNode,clock);assert.equal(clock.getCacheKey(),key);assert.equal(binding.mesh.geometry,geometry);assert.equal(binding.lease.start,start);at=start+1;near(binding.sampleOpening(at),.5);
  const bad={...next,worldBoundary:{...next.worldBoundary,ticket:5},positions:next.positions.slice()};bad.positions[0]+=.1;assert.equal(binding.retarget(bad,{retagClock:hook.retagNativeGate}),false);assert.equal(binding.nativeGate.worldBoundary.ticket,4);
  binding.activate();assert.throws(()=>binding.retarget(next,{retagClock:hook.retagNativeGate}),/cannot be retargeted/);binding.rollback();binding.activate();binding.commit();assert(motion.status().sealed);assert.throws(()=>motion.retarget(next,{retagClock:hook.retagNativeGate}),/published/);
 }finally{binding?.dispose();hook.dispose();f.close();}
});
