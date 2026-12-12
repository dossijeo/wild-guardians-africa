import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeTaskConsequenceFixture} from './helpers/native-task-consequence.js';
import {createNativeAdmissionVertical} from './helpers/native-admission-vertical.js';
import {registerNativeAdmissionContract} from './helpers/native-admission-contract.js';
import {releaseTask,notifyWorkerPlanningChange} from '../src/simulation/tasks.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {flush} from './helpers/remote-webgpu-fixture.js';
import {nativeTaskConsequenceReferenceFromProposal} from '../src/world/native-task-consequence.js';

async function fixture(hooks={}){
 const f=nativeTaskConsequenceFixture();let vertical;
 try{vertical=await createNativeAdmissionVertical({planner:f.planner,elapsed:f.state.elapsed,kind:'task-consequence',...hooks});return {...f,vertical,time:()=>f.state.elapsed,held:()=>f.body(1),peer:()=>f.body(3),binding:()=>f.planner.nativeTaskConsequenceBinding(f.actor),
  run:signal=>vertical.run(options=>f.planner.startNativeTaskConsequenceAfterGpuQuiescence({...options,actorId:f.actor}),{signal}),
  cancel(){releaseTask(f.state,f.worker);f.worker.status='idle';notifyWorkerPlanningChange(f.state,f.worker);f.planner.flushTaskEvents();f.planner.commitNativeCausalClock();},
  async close(){await vertical.close();f.close();}};
 }catch(error){await vertical?.close();f.close();throw error;}
}

registerNativeAdmissionContract('task-consequence',fixture);

test('the real source/resource/consumer channels confirm the exact consequence template before Game commits and replay its issued clock',async()=>{
 const f=await fixture();try{const before=f.state.nextId,result=await f.run();assert.equal(result.status,'committed',JSON.stringify(result));const proof=f.binding();assert.equal(result.receipt.nativeTaskConsequenceVersion,1);assert.deepEqual(result.receipt.preparedTaskConsequenceTemplate,proof.preparedReference);assert.equal(f.state.nextId,before+1);assert.equal(f.state.crates.length,1);assert.equal(f.target.alive,false);assert.equal(f.worker.status,'carrying');assert.equal(f.worker.nativeRouteAdmission,'native-delivery');await f.vertical.present();
  const first=captureNativeRoutePickFrame(f.vertical.host.inspect()),r=proof.preparedReference;assert.equal(first.getConsequenceExecutionTime(r,r.worldBoundary.effectiveTime),proof.reference.worldBoundary.effectiveTime);f.advance(.15);await flush();await f.vertical.host.idle();f.vertical.host.present();const next=captureNativeRoutePickFrame(f.vertical.host.inspect());assert(next.getConsequenceExecutionTime(r,r.worldBoundary.effectiveTime)>first.getConsequenceExecutionTime(r,r.worldBoundary.effectiveTime));assert(next.getConsequenceExecutionTime(r,r.worldBoundary.effectiveTime)<=f.state.elapsed);assert.equal(f.state.crates.length,1);assert.equal(f.state.crates[0].delivered,false);assert.deepEqual(f.vertical.errors,[]);
 }finally{await f.close();}
});

test('a late first Carry16 submit samples the acquired origin and its replay resumes on the same clock',async()=>{
 let f;
 const registerAlias=(client,buffer,reference,byteOffset)=>{
  const epoch=reference.worldBoundary.effectiveTime;
  client.registerClockBinding(buffer,{byteOffset,epoch,semantic:'relative',resourceEnd:reference.endTime,nativeConsequence:reference});
 };
 f=await fixture({
  onPrepare({client,buffer,resources}){
   registerAlias(client,buffer,nativeTaskConsequenceReferenceFromProposal(resources),4);
  },
  onReady(){f.advance(.1);}
 });
 try{
  assert.equal((await f.run()).status,'committed');
  const {client,buffer,gpu,host}=f.vertical,proof=f.binding(),reference=proof.preparedReference;
  const preparedAt=reference.worldBoundary.effectiveTime,origin=proof.reference.worldBoundary.effectiveTime;
  assert(origin>preparedAt,'the acquired route uses the retimed origin');
  const before=host.inspect().nativeRouteFrame,submitted=gpu.canvasSubmissions.length;
  f.advance(.05);
  await flush();await host.idle();
  assert.deepEqual(host.inspect().nativeRouteFrame,before);
  assert.equal(gpu.canvasSubmissions.length,submitted);
  const current=()=>host.inspect().nativeRouteFrame;
  const age=()=>current().bindings.find(row=>row.nativeConsequence).relativeTime;
  const pickAt=(ref=reference)=>captureNativeRoutePickFrame(host.inspect()).getConsequenceExecutionTime(ref,ref.worldBoundary.effectiveTime);
  const queue=gpu.device.queue,write=queue.writeBuffer,writes=[];
  queue.writeBuffer=(target,offset,data,...range)=>{
   if(data instanceof Float32Array&&data.length===1)writes.push({target,offset,value:data[0]});
   return write.call(queue,target,offset,data,...range);
  };
  const values=()=>{
   const first=writes.findLast(row=>row.offset===0),alias=writes.findLast(row=>row.offset===4);
   assert(first&&alias&&first.target===alias.target);
   writes.length=0;
   return [first.value,alias.value];
  };
  await f.vertical.present();
  assert(current().clockElapsed>origin);
  assert.equal(current().worldBoundary.ticket,proof.reference.worldBoundary.ticket);
  assert.equal(age(),0);
  assert.deepEqual(values(),[0,0]);
  assert.equal(pickAt(),origin);

  host.present();
  assert.equal(age(),0,'a replay at the same causal clock retains its first sample');
  assert.deepEqual(values(),[0,0]);
  f.advance(.15);
  await flush();await host.idle();host.present();
  const advanced=age();
  assert(advanced>0);
  assert.deepEqual(values(),[advanced,advanced]);
  assert.equal(pickAt(),origin+advanced);

  registerAlias(client,buffer,proof.reference,0);
  registerAlias(client,buffer,proof.reference,4);
  const elapsed=f.state.elapsed;
  const ordinary=f.vertical.frame(0,{nativeWorldBoundary:proof.reference.worldBoundary,
   clock:{version:1,epoch:0,elapsed,safeUntil:elapsed,anchorAbsoluteMs:0,paused:true,segments:[]}});
  await flush();await host.idle();host.present();await ordinary;
  assert(age()>=advanced,'an ordinary packet using the acquired reference does not restart Carry16');
  assert.equal(pickAt(proof.reference),origin+age());
  assert.deepEqual(values(),[age(),age()]);
  assert.deepEqual(f.vertical.errors,[]);
 }finally{await f.close();}
});
