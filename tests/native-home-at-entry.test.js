import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFarmArrivedHomeFixture} from './helpers/native-farm-arrived-home.js';

test('Home at the shelter entrance retires only the returning worker, once',()=>{
  const f=nativeFarmArrivedHomeFixture({inside:true});
  try{
    const body=f.body(1),count=f.w.spatial_body_count();
    const village=f.state.villages.find(v=>v.id===f.worker.villageId);
    const impacts=()=>f.state.events.filter(e=>['WorkerHit','WorkerIncapacitated'].includes(e.type)).map(e=>e.id);
    const before=impacts();
    assert(f.body(3));
    Object.assign(village.entry??village,{x:body.x,z:body.z});
    assert.equal(f.rawHome({x:body.x,z:body.z}),1);
    assert.equal(f.planner.commitNativeCausalClock().status,'committed');
    const request=f.planner.nativeHomeRequestReference(f.actor);
    assert.deepEqual([request.pose.x,request.pose.z],[request.home.x,request.home.z]);
    const binding=f.commitHome(f.prepareHome());
    assert.equal(binding.reference.bodyId,1);
    f.advance(.2);
    assert(f.planner.nativeHomeRouteExecution(f.actor).arrived);
    f.advance(.2);
    const held=f.body(1);
    assert(Math.hypot(held.x-body.x,held.z-body.z)<.001);
    assert.equal(f.w.spatial_body_count(),count);

    const arrival=f.planner.prepareNativeHomeArrivalProposal(binding);
    assert.equal(arrival.status,'proposed');
    const args=[...f.tuple().slice(0,5),arrival.proposal.ticket.ticket];
    assert.equal(f.w.nav_home_arrival_proposal_commit_bound(...args),1);
    assert.notEqual(f.w.nav_home_arrival_proposal_commit_bound(...args),1);
    assert.equal(f.w.nav_intent_worker_inactive(f.actor),1);
    assert.equal(f.w.spatial_body_count(),count-1);
    assert.equal(f.body(1),null);
    assert(f.body(3));
    assert.deepEqual(impacts(),before);
  }finally{f.close()}
});
