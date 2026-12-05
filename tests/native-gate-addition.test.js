import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {createSpatialWorld} from '../src/world/wild-engine/spatial-world.js';
import {createThreadedSpatialWorld} from '../src/world/wild-engine/spatial-thread-runtime.js';
import {createNativeRouteExecutionFixture} from './helpers/native-route-execution.js';
import {gatePortalPoints} from '../src/world/gate-passages.js';
import {fixedGateProxies} from '../src/world/wild-engine/spatial-wall-bridge.js';
const module=new WebAssembly.Module(readFileSync(process.env.QA_BARRIER_WASM??new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
function fixture(core=createSpatialWorld(module)){
 const f=createNativeRouteExecutionFixture({core}),w=f.w,center=f.point(0,0);
 f.session.core.setSettlement(center.x,center.z,24,24);
 f.worker(1,f.point(-6,-8),f.point(6,-8));assert.equal(f.bridge.beginNativeRouteExecution().status,'started');f.bridge.commitNativeCausalClock();
 const tuple=()=>{assert.equal(w.nav_intent_barrier_proposal_ticket(),1);return Array.from(new Float64Array(w.memory.buffer,w.nav_intent_barrier_proposal_ticket_ptr(),6));};
 const stage=(model=1,yaw=0)=>{assert.equal(w.spatial_world_gate_addition_stage(990010,model,center.x,center.z,yaw,model===3?1.6:1,model===3?1.6:1),1);return tuple();};
 const pose=t=>{assert.equal(w.nav_gate_addition_proposal_pose(...t.slice(0,2)),1);return Array.from(new Float64Array(w.memory.buffer,w.nav_gate_mechanism_pose_ptr(),40));};
 const advance=()=>{f.state.elapsed+=.1;assert(w.nav_intent_execution_advance(f.state.elapsed)>=0);assert(w.nav_intent_clock_commit(1,0)>=0);};
 return {...f,w,center,tuple,stage,pose,advance,close:()=>f.session.dispose()};
}
for(const [model,yaw]of [[1,0],[2,.73],[3,0]])test(`kind2 gate ${model} owns one mechanism and its canonical triplet (${yaw})`,()=>{
 const f=fixture();try{
  assert.equal(f.w.spatial_world_gate_addition_version(),1);const before=f.session.core.snapshot(),original=f.stage(model,yaw),pose=f.pose(original),ptr=f.w.spatial_world_gate_addition_proxies_ptr(...original.slice(0,2)),proxies=Array.from(new Float32Array(f.w.memory.buffer,ptr,18));
  assert.equal(f.w.nav_gate_state(990010),0,'preparation cannot publish a gate');assert.deepEqual(f.session.core.snapshot(),before);assert.deepEqual([proxies[5],proxies[11],proxies[17]],[0,0,1]);
  assert.equal(f.w.spatial_world_proposal_commit(...original.slice(0,5)),-1,'generic commit cannot omit gate acquisition');assert.equal(f.w.spatial_world_proposal_barriers_commit_bound(...original.slice(0,5),original[1]),-1);
  assert.equal(f.w.spatial_world_gate_addition_commit_bound(...original.slice(0,5),original[1]),1);
  assert.equal(f.w.spatial_world_proposal_result_count(),3);const ids=Array.from(new Int32Array(f.w.memory.buffer,f.w.spatial_world_proposal_result_ptr(),3));assert.equal(new Set(ids).size,3);
  const after=f.session.core.snapshot();assert.equal(after.barriers.length,before.barriers.length+3);
  for(let i=0;i<3;i++){const barrier=after.barriers.find(b=>b.id===ids[i]);assert.deepEqual(['x','z','halfX','halfZ','yaw','passMask'].map(k=>barrier[k]),proxies.slice(i*6,i*6+6));assert.equal(f.w.spatial_remove_barrier(ids[i]),0);}
  assert.equal(f.w.nav_gate_mechanism_pose(990010),1);assert.deepEqual(Array.from(new Float64Array(f.w.memory.buffer,f.w.nav_gate_mechanism_pose_ptr(),40)),pose);
  assert.equal(f.w.spatial_world_gate_addition_commit_bound(...original.slice(0,5),original[1]),-2,'consumed proposal cannot pass resource snapshot validation');assert.deepEqual(f.session.core.snapshot(),after);
  const body=f.body(1);f.advance();assert.notDeepEqual(f.body(1),body,'the original unrelated route still advances after gate acquisition');
 }finally{f.close();}
});
test('a gate revalidates elapsed movement and rejects a foreign original receipt',()=>{
 const f=fixture();try{
  const before=f.session.core.snapshot(),body=f.body(1),original=f.stage(),pose=f.pose(original);f.advance();
  assert.equal(f.w.spatial_world_proposal_revalidate_barriers(...original.slice(0,2)),-1);
  assert.equal(f.w.spatial_world_gate_addition_revalidate(...original.slice(0,2)),1);const current=f.tuple(),updated=f.pose(current);assert.equal(updated[2],pose[2]);assert.deepEqual(updated.slice(8),pose.slice(8));assert.notDeepEqual(f.body(1),body);
  assert.equal(f.w.spatial_world_gate_addition_commit_bound(...current.slice(0,5),original[1]+500),-9);assert.deepEqual(f.session.core.snapshot(),before);assert.equal(f.w.nav_gate_state(990010),0);
  assert.equal(f.w.spatial_world_gate_addition_commit_bound(...current.slice(0,5),original[1]),1);
 }finally{f.close();}
});
test('cancelling prepared gate leaves no mechanism, proxies or lent receipt',()=>{
 const f=fixture();try{const before=f.session.core.snapshot(),first=f.stage();assert.equal(f.w.nav_intent_barrier_proposal_cancel(...first.slice(0,2)),1);assert.equal(f.w.spatial_world_proposal_resource_release(...first.slice(0,2)),1);assert.equal(f.w.nav_gate_state(990010),0);assert.deepEqual(f.session.core.snapshot(),before);
  const second=f.stage();assert.equal(f.w.spatial_world_gate_addition_commit_bound(...second.slice(0,5),first[1]),-9);assert.deepEqual(f.session.core.snapshot(),before);
 }finally{f.close();}
});
test('a foreign barrier still blocks the gate before a proposal is published',()=>{
 const f=fixture();try{f.session.core.applyBarrierChanges([],[{x:f.center.x,z:f.center.z,halfX:.3,halfZ:.3,yaw:0}]);const before=f.session.core.snapshot();assert.notEqual(f.w.spatial_world_gate_addition_stage(990010,1,f.center.x,f.center.z,0,1,1),1);assert.equal(f.w.nav_gate_state(990010),0);assert.equal(f.w.nav_intent_barrier_proposal_ticket(),0);assert.deepEqual(f.session.core.snapshot(),before);}finally{f.close();}
});
test('a changed native world invalidates the entire gate candidate',()=>{
 const f=fixture();try{const original=f.stage(),far=f.point(45,45);f.session.core.applyBarrierChanges([],[{...far,halfX:1,halfZ:.3,yaw:0}]);const before=f.session.core.snapshot();assert.equal(f.w.spatial_world_gate_addition_revalidate(...original.slice(0,2)),-2);assert.equal(f.w.nav_gate_state(990010),0);assert.deepEqual(f.session.core.snapshot(),before);}finally{f.close();}
});

for(const material of ['adobe','piedra'])for(const threaded of [false,true])test(`kind2 fixed ${material} changes access without installing a motor (${threaded?'pthread':'standalone'})`,async()=>{
 const runtime=threaded?await createThreadedSpatialWorld((await import('../public/wild-engine/spatial-threaded.mjs')).default):null;
 let f;
 try{
  f=fixture(runtime?.core);const {w,session}=f;
  const worker={worker:true},animal={worker:false,species:'warthog'};
  const crosses=([a,b],profile)=>{
   const steps=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z));
   const sample=i=>({x:a.x+(b.x-a.x)*i/steps,z:a.z+(b.z-a.z)*i/steps});
   return Array.from({length:steps},(_,i)=>i).every(i=>session.actorStepClear(sample(i),sample(i+1),profile));
  };
  const gate=[f.point(0,8),f.point(8,8),f.point(-8,8)].map(point=>({
   kind:'wall',id:'structure-990010',gate:true,material,status:'intact',yaw:.73,...point
  })).find(candidate=>{
   const ports=gatePortalPoints(candidate);
   return ports.length===2&&crosses(ports,worker)&&crosses(ports,animal);
  });
  assert(gate,'the authored passage must start over a clear segment');
  const start=gatePortalPoints(gate),parts=fixedGateProxies(gate);
  const values=parts.flatMap(({x,z,halfX,halfZ,yaw,passMask})=>[x,z,halfX,halfZ,yaw,passMask]);
  const before=session.core.snapshot();
  const write=rows=>new Float32Array(w.memory.buffer,w.spatial_world_proposal_float_ptr(rows.length),rows.length).set(rows);
  write(values);
  assert.equal(w.spatial_world_proposal_stage_resources(2,0,values.length,0),-1);
  const invalid=values.slice();invalid[5]=1;write(invalid);
  assert.equal(w.spatial_world_fixed_gate_stage(1,invalid.length),-1);
  write(values);
  assert.equal(w.spatial_world_fixed_gate_stage(1,values.length),1);
  const abandoned=f.tuple();
  assert.equal(w.spatial_world_proposal_resource_release(...abandoned.slice(0,2)),1);
  assert.equal(w.spatial_world_proposal_commit(...abandoned.slice(0,5)),-1,'dropping graphic resources cannot make generic commit legal');
  assert.equal(w.nav_intent_barrier_proposal_cancel(...abandoned.slice(0,2)),1);
  write(values);
  assert.equal(w.spatial_world_fixed_gate_stage(1,values.length),1);
  const prepared=f.tuple();
  assert.deepEqual(session.core.snapshot(),before);
  f.advance();
  assert.equal(w.spatial_world_proposal_revalidate_barriers(...prepared.slice(0,2)),1);
  const acquired=f.tuple().slice(0,5);
  assert.equal(w.spatial_world_proposal_commit(...acquired),-1);
  assert.equal(w.spatial_world_proposal_barriers_commit_bound(...acquired,prepared[1]+100),-9);
  assert.deepEqual(session.core.snapshot(),before);
  assert.equal(w.spatial_world_proposal_barriers_commit_bound(...acquired,prepared[1]),1);
  const ids=Array.from(new Int32Array(w.memory.buffer,w.spatial_world_proposal_result_ptr(),3));
  assert.deepEqual(session.core.snapshot().barriers.filter(row=>ids.includes(row.id)),parts.map((part,index)=>({id:ids[index],...part})));
  assert.equal(w.nav_gate_mechanism_pose(990010),0);
  assert(crosses(start,worker));
  assert(!crosses(start,animal));
  const [a,b]=start;
  assert(w.spatial_select_nav_profile(1)>0);
  assert.equal(w.spatial_execution_segment_clear(a.x,a.z,b.x,b.z,.28),1,
   'the installed envelope permits a certified worker route');
  assert.equal(w.spatial_set_barrier_passability(ids[0],1),0);
  assert.equal(w.spatial_set_barrier_passability(ids[1],1),0);
  assert.equal(w.spatial_remove_barrier(ids[2]),0);

  const installed=session.core.snapshot();
  const removal=()=>w.spatial_world_fixed_gate_removal_stage(...ids);
  const wrongPart=values.slice();wrongPart[0]=Math.fround(wrongPart[0]+.001);write(wrongPart);
  assert.equal(removal(),-2,'the exact registered geometry is required');
  write(values);
  assert.equal(w.spatial_world_fixed_gate_removal_stage(ids[1],ids[0],ids[2]),-2);
  assert.equal(removal(),1);
  const cancelled=f.tuple();
  assert.equal(w.spatial_world_proposal_resource_release(...cancelled.slice(0,2)),1);
  assert.equal(w.spatial_world_proposal_commit(...cancelled.slice(0,5)),-1);
  assert.equal(w.nav_intent_barrier_proposal_cancel(...cancelled.slice(0,2)),1);
  assert.deepEqual(session.core.snapshot(),installed);
  assert.equal(removal(),1);
  const preparedRemoval=f.tuple();
  f.advance();
  assert.equal(w.spatial_world_proposal_revalidate_barriers(...preparedRemoval.slice(0,2)),1);
  const acquiredRemoval=f.tuple().slice(0,5);
  assert.equal(w.spatial_world_proposal_barriers_commit_bound(...acquiredRemoval,preparedRemoval[1]+100),-9);
  assert.deepEqual(session.core.snapshot(),installed);
  assert.equal(w.spatial_world_proposal_barriers_commit_bound(...acquiredRemoval,preparedRemoval[1]),1);
  assert.deepEqual(Array.from(new Int32Array(w.memory.buffer,w.spatial_world_proposal_result_ptr(),3)),ids);
  assert.deepEqual(session.core.snapshot().barriers,before.barriers);
  assert.equal(session.core.snapshot().nextBarrierId,installed.nextBarrierId);
  assert(crosses(start,worker));
  assert(crosses(start,animal));
  session.core.applyBarrierChanges([],[parts[2]]);
  assert(crosses(start,worker));
  assert(w.spatial_select_nav_profile(1)>0);
  assert.equal(w.spatial_execution_segment_clear(a.x,a.z,b.x,b.z,.28),-2,
   'a loose passable overlay cannot authorize execution');
 }finally{f?.close();await runtime?.dispose();}
});
