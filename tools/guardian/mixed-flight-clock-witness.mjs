// This function is embedded by the physical mixed-flight QA driver, not Game.
export async function probeMixedFlightClock({client,runtime,state,actorId,gateId,until,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 const reason='qa-mixed-flight-clock';
 const fail=message=>{throw Error(message);};
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const project=({home,animal,motor})=>[home.nativeHome,animal.nativeAnimalCrop,motor.nativeGate];
 const read=async()=>{
  const {drawExecution:{consumer}}=await client.inspect();
  const {nativeRouteFrame:frame,nativeCausalClock:clock}=consumer;
  const worker=state.workers.find(row=>row.id===actorId),beast=state.raid?.animals[0];
  const gate=state.structures.find(row=>row.id===`structure-${gateId}`);
  const find=predicate=>frame?.bindings.find(row=>row.semantic==='relative'&&predicate(row));
  const home=find(row=>row.nativeHome?.sourceRequest?.raidSpawnSequence&&`worker-${row.nativeHome.actorId}`===actorId);
  const animal=find(row=>row.nativeAnimalCrop?.purpose==='center'&&`animal-${row.nativeAnimalCrop.actorId}`===beast?.id);
  const motor=find(row=>row.nativeGate?.gateId===gateId);
  if(consumer.adapterInfo?.vendor!=='nvidia')fail('Expected NVIDIA Draw for the mixed-flight clock');
  if(!home||!animal||!motor||!clock||!worker||!gate||!beast||worker.status==='home')return null;
  if(frame.clockElapsed>clock.committedThrough)fail('Mixed-flight Draw exceeded the committed clock');
  return {home,animal,motor,clock,frameElapsed:frame.clockElapsed,elapsed:state.elapsed,pauses:[...state.pauses],
   pose:[worker.x,worker.z,worker.heading,worker.walkPhase,beast.x,beast.z,beast.heading,beast.motionPhase,gate.gateOpen]};
 };
 const before=await until(read,12000);
 await runtime.submit({kind:'pause',reason});
 try{
  const paused=await until(async()=>{const r=await read();return r?.pauses.includes(reason)&&r.clock.paused&&r.clock.committedThrough===r.elapsed&&r.frameElapsed===r.elapsed?r:null;},6000);
  if(!same(project(before),project(paused)))fail('Pausing changed a mixed-flight assignment');
  const held=[];
  for(const nightFastForward of [false,true]){
   // Advance belongs to Hosted's scheduler, not its external command API.
   runtime.setNightFastForward(nightFastForward);
   await wait(150);
   await runtime.submit({kind:'snapshot'});
   const sample=await read();
   if(!sample?.clock.paused||sample.elapsed!==paused.elapsed||sample.frameElapsed!==paused.frameElapsed||
      !same(project(sample),project(paused))||!same(sample.pose,paused.pose)||
      ['home','animal','motor'].some(k=>sample[k].elapsed!==paused[k].elapsed))fail('Paused mixed-flight clock advanced');
   held.push(sample);
  }
  await runtime.submit({kind:'resume',reason});
  const resumed=await until(async()=>{const r=await read();return r&&!r.clock.paused&&r.frameElapsed>paused.frameElapsed?r:null;},6000);
  if(resumed.clock.rate!==1||!same(project(paused),project(resumed))||
     ['home','animal'].some(k=>resumed[k].relativeTime<=paused[k].relativeTime))fail('Mixed flight did not resume on the same assignments at rate 1');
  return {before,paused,held,resumed};
 }finally{
  runtime.setNightFastForward(false);
  if(state.pauses.includes(reason))await runtime.submit({kind:'resume',reason});
 }
}

export function instrumentMixedFlightClock(source){
 const anchor="    stage = 'reach refuge and draw worker removal';";
 const output='return {initialFrame, before, source, spawned, stop, home, drawnHome,';
 for(const mark of [anchor,output])if(source.split(mark).length!==2)throw Error('Mixed-flight clock QA anchor changed');
 return `${probeMixedFlightClock.toString()}\n${source
  .replace(anchor,`    stage = 'pause Home18, Route26 and the original portón together';
    const mixedClock=await probeMixedFlightClock({client,runtime,state,actorId,gateId:input.expectedGate,until});\n${anchor}`)
  .replace(output,`${output} mixedClock,`)}`;
}
