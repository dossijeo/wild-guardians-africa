import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeTaskGameFixture} from './helpers/native-task-game-execution.js';
import {createThreadedSpatialWorld} from '../src/world/wild-engine/spatial-thread-runtime.js';
import {tick} from '../src/simulation/game.js';

for(const threaded of [false,true])test(`${threaded?'pthread':'standalone'} keeps a stopped Task assigned until topology opens its service route`,async()=>{
 let runtime,f;
 try{
  if(threaded){
   const {default:factory}=await import('../public/wild-engine/spatial-threaded.mjs');
   runtime=await createThreadedSpatialWorld(factory);
  }
  f=createNativeTaskGameFixture({core:runtime?.core});
  const {w,planner,state}=f,[worker]=state.workers;
  tick(state,.1,f.nav);
  const actor=Number(worker.id.split('-').at(-1)),task=state.tasks.find(item=>item.id===worker.taskId);
  const target=state.plants.find(plant=>plant.id===task.targetId);
  assert(target.alive);
  function ticket(){
   assert.equal(w.nav_intent_barrier_proposal_ticket(),1);
   return Array.from(new Float64Array(w.memory.buffer,w.nav_intent_barrier_proposal_ticket_ptr(),5));
  }
  function commitTopology(){
   assert.equal(w.spatial_world_proposal_commit(...ticket()),1);
   assert(['committed','unchanged'].includes(planner.commitNativeCausalClock().status));
  }
  const stop=planner.prepareNativeTaskRouteStopProposal(actor);
  assert.equal(stop.status,'proposed');
  assert.equal(w.spatial_world_proposal_stop_commit_bound(...ticket(),stop.ticket.ticket),1);
  assert.equal(planner.commitNativeCausalClock().status,'committed');
  const held=planner.nativeTaskCancellationSource(actor),body=f.body(held.bodyId);
  const request=()=>w.nav_intent_replan_stopped_task(actor,held.nativeSession,held.sourceSequence,held.routeGeneration);

  // A direct native mutation provides a reproducible loss of the service point.
  // The player wall command may leave a gap or install a gate instead.
  const points=w.spatial_world_proposal_float_ptr(6);
  new Float32Array(w.memory.buffer,points,6).set([target.x,target.z,2,2,0,0]);
  w.spatial_world_proposal_int_ptr(0);
  assert.equal(w.spatial_world_proposal_stage(2,0,6,0),1);
  assert.equal(request(),-4);
  commitTopology();
  const [barrier]=new Int32Array(w.memory.buffer,w.spatial_world_proposal_result_ptr(),1);
  assert(barrier>0);
  assert.equal(request(),3);
  assert.equal(w.nav_intent_stopped_task_replan_waiting(actor),1);
  assert.equal(planner.pendingTaskRoute(actor),null);
  assert.deepEqual(planner.nativeTaskCancellationSource(actor),held);
  assert.deepEqual(f.body(held.bodyId),body);
  const calls=w.nav_intent_actor_planning_calls(actor);
  for(let i=0;i<8;i++)w.nav_intent_reconcile_topology();
  assert.equal(w.nav_intent_actor_planning_calls(actor),calls);

  w.spatial_world_proposal_float_ptr(0);
  new Int32Array(w.memory.buffer,w.spatial_world_proposal_int_ptr(1),1).set([barrier]);
  assert.equal(w.spatial_world_proposal_stage(2,1,0,1),1);
  commitTopology();
  w.nav_intent_reconcile_topology();
  assert.equal(w.nav_intent_actor_planning_calls(actor),calls+1);
  assert.equal(w.nav_intent_stopped_task_replan_waiting(actor),0);
  const next=planner.pendingTaskRoute(actor);
  assert.equal(next.taskId,held.taskId);
  assert.equal(next.targetId,held.targetId);
  assert.equal(next.requestHandle.slot,held.routeSlot);
  assert(next.requestHandle.generation>held.routeGeneration);
  assert.equal(task.workerId,worker.id);
  assert.deepEqual(f.body(held.bodyId),body);
 }finally{f?.close();await runtime?.dispose();}
});
