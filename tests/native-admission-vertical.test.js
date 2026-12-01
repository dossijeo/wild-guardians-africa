import assert from 'node:assert/strict';
import test from 'node:test';
import {nativeTaskRequestFixture} from './helpers/native-task-resource-requests.js';
import {createNativeTaskGameFixture} from './helpers/native-task-game-execution.js';
import {createNativeAdmissionVertical} from './helpers/native-admission-vertical.js';
import {registerNativeAdmissionContract} from './helpers/native-admission-contract.js';
import {tick} from '../src/simulation/game.js';
import {releaseTask,notifyWorkerPlanningChange} from '../src/simulation/tasks.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {nativeTaskStartReferenceFromProposal} from '../src/world/native-task-start-reference.js';
import {flush} from './helpers/remote-webgpu-fixture.js';

// Two different native operations consume the same production vertical and
// the same failure/progress contract. New task kinds reuse the action adapter.
for(const kind of ['task-start','task-action'])registerNativeAdmissionContract(kind,async hooks=>{
  const acting=kind==='task-action',native=acting?createNativeTaskGameFixture():nativeTaskRequestFixture({bindBodies:true});
  let vertical;
  try{
    if(acting)tick(native.state,native.proposals[0].endTime-native.state.elapsed+.05,native.nav);else native.claim();
    const planner=native.planner,actor=native.state.workers[0].id;
    vertical=await createNativeAdmissionVertical({planner,elapsed:native.state.elapsed,kind,...hooks});
    return {vertical,
      time:()=>native.state.elapsed,held:()=>native.body(1),peer:()=>native.body(acting?3:2),
      advance(dt){native.state.elapsed+=dt;assert.equal(planner.advanceNativeRouteExecution(native.state.elapsed).status,'advanced');planner.commitNativeCausalClock();},
      binding:()=>acting?planner.nativeTaskActionBinding(actor):planner.nativeTaskStartBinding(actor),
      run:signal=>vertical.run(options=>acting?
        planner.startNativeTaskActionAfterGpuQuiescence({...options,request:planner.nativeTaskActionRequest(actor)}):
        planner.startNativeTaskRouteAfterGpuQuiescence({...options,request:planner.pendingTaskRoute(actor),policy:{bodyId:1,radius:.28,urgent:true,runRemaining:4}}),{signal}),
      cancel(){const worker=native.state.workers[0];releaseTask(native.state,worker);worker.status='idle';notifyWorkerPlanningChange(native.state,worker);planner.flushTaskEvents();planner.commitNativeCausalClock();},
      async close(){await vertical.close();native.close();}
    };
  }catch(error){await vertical?.close();native.close();throw error;}
});

test('a late first Task14 submit presents its acquired origin before the same route clock advances',async()=>{
  const native=nativeTaskRequestFixture({bindBodies:true});let vertical;
  try{
    native.claim();
    const planner=native.planner,actor=native.state.workers[0].id;
    const advance=dt=>{
      native.state.elapsed+=dt;
      assert.equal(planner.advanceNativeRouteExecution(native.state.elapsed).status,'advanced');
      assert.equal(planner.commitNativeCausalClock().status,'committed');
    };
    const register=(client,buffer,reference,byteOffset)=>{
      client.registerClockBinding(buffer,{byteOffset,epoch:reference.worldBoundary.effectiveTime,
        semantic:'relative',resourceEnd:reference.endTime,nativeStart:reference});
    };
    vertical=await createNativeAdmissionVertical({planner,elapsed:native.state.elapsed,kind:'task-start',
      onPrepare({client,buffer,resources}){register(client,buffer,nativeTaskStartReferenceFromProposal(resources),4);},
      onReady(){advance(.1);}
    });
    const {host,gpu,client,buffer}=vertical;
    const outcome=await vertical.run(options=>planner.startNativeTaskRouteAfterGpuQuiescence({...options,
      request:planner.pendingTaskRoute(actor),policy:{bodyId:1,radius:.28,urgent:true,runRemaining:4}}));
    assert.equal(outcome.status,'committed');
    const {reference,preparedReference}=planner.nativeTaskStartBinding(actor),origin=reference.worldBoundary.effectiveTime;
    assert(origin>preparedReference.worldBoundary.effectiveTime);
    const prior=host.inspect().nativeRouteFrame,submitted=gpu.canvasSubmissions.length;
    advance(.05);await flush();await host.idle();
    assert.deepEqual(host.inspect().nativeRouteFrame,prior);
    assert.equal(gpu.canvasSubmissions.length,submitted);

    const queue=gpu.device.queue,write=queue.writeBuffer,writes=[];
    queue.writeBuffer=(target,offset,data,...range)=>{
      if(data instanceof Float32Array&&data.length===1)writes.push({target,offset,value:data[0]});
      return write.call(queue,target,offset,data,...range);
    };
    const sample=(ref,expected)=>{
      const inspection=host.inspect(),frame=inspection.nativeRouteFrame;
      const row=frame.bindings.find(row=>row.nativeStart);
      assert.equal(frame.worldBoundary.ticket,reference.worldBoundary.ticket);
      assert.equal(row.relativeTime,expected);
      const first=writes.findLast(row=>row.offset===0),alias=writes.findLast(row=>row.offset===4);
      assert(first&&alias&&first.target===alias.target);
      assert.deepEqual([first.value,alias.value],[expected,expected]);
      writes.length=0;
      const pick=captureNativeRoutePickFrame(inspection);
      assert.equal(pick.getStartExecutionTime(ref,ref.worldBoundary.effectiveTime),origin+expected);
    };
    await vertical.present();
    assert(host.inspect().nativeRouteFrame.clockElapsed>origin);
    sample(preparedReference,0);
    host.present();
    sample(preparedReference,0);
    advance(.15);await flush();await host.idle();host.present();
    const advanced=host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeStart).relativeTime;
    assert(advanced>0);
    sample(preparedReference,advanced);

    for(const offset of [0,4])register(client,buffer,reference,offset);
    const elapsed=native.state.elapsed;
    const ordinary=vertical.frame(0,{nativeWorldBoundary:reference.worldBoundary,
      clock:{version:1,epoch:0,elapsed,safeUntil:elapsed,anchorAbsoluteMs:0,paused:true,segments:[]}});
    await flush();await host.idle();host.present();await ordinary;
    const next=host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeStart).relativeTime;
    assert(next>=advanced);
    sample(reference,next);
    assert.deepEqual(vertical.errors,[]);
  }finally{await vertical?.close();native.close();}
});

test('one resident vertical admits a real route, its arrival and its action without replacing owners',{timeout:15000},async()=>{
  const native=nativeTaskRequestFixture({bindBodies:true});let vertical;
  try{
    native.claim();const planner=native.planner,actor=native.state.workers[0].id;
    const advance=at=>{native.state.elapsed=at;assert.equal(planner.advanceNativeRouteExecution(at).status,'advanced');planner.commitNativeCausalClock();};
    vertical=await createNativeAdmissionVertical({planner,elapsed:native.state.elapsed,kind:'task-start',
      onReady:()=>advance(native.state.elapsed+.2),onDrain:()=>advance(native.state.elapsed+.02)});
    const source=vertical.source,client=vertical.client,host=vertical.host,connection=vertical.connection;
    const route=await vertical.run(options=>planner.startNativeTaskRouteAfterGpuQuiescence({...options,
      request:planner.pendingTaskRoute(actor),policy:{bodyId:1,radius:.28,urgent:true,runRemaining:4}}));
    assert.equal(route.status,'committed',JSON.stringify(route));await vertical.present();
    const timing=planner.nativeRouteTiming(route.nativeRoute.routeHandle);advance(timing.endTime+.05);
    assert.equal(planner.nativeTaskExecution(actor).arrived,true);
    // The existing native declaration supplies action facts. No test timer or
    // JavaScript assignment advances the route or authorizes the action.
    assert.equal(planner.requestNativeTaskActionResources(actor,{kind:'harvest',duration:2.4,heading:0}),true);
    const body=native.body(1),action=await vertical.run(options=>planner.startNativeTaskActionAfterGpuQuiescence({...options,
      request:planner.nativeTaskActionRequest(actor)}),{kind:'task-action'});
    assert.equal(action.status,'committed',JSON.stringify(action));await vertical.present();
    assert.deepEqual(native.body(1),body);assert.equal(planner.nativeRouteTiming(route.nativeRoute.routeHandle),null);
    assert.equal(vertical.source,source);assert.equal(vertical.client,client);assert.equal(vertical.host,host);assert.equal(vertical.connection,connection);
    assert.equal(vertical.counters().preparations,2);assert.equal(vertical.counters().commits,2);
    const binding=planner.nativeTaskActionBinding(actor),buffers=vertical.gpu.buffers.length;
    advance(binding.reference.endTime+.1);host.present();host.present();
    assert.equal(planner.nativeTaskActionExecution(actor).completed,true);assert.equal(vertical.gpu.buffers.length,buffers);
    assert.deepEqual(native.body(1),body);assert.equal(native.state.crates.length,0,'completion cannot bypass consequence admission');
    assert.deepEqual(vertical.errors,[]);
  }finally{await vertical?.close();native.close();}
});
