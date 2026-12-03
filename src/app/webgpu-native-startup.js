import {isActiveGateMechanism,isFixedGate} from '../world/gate-passages.js';

// Wire the existing resource endpoint once, after native control is attached.
// The authority's existing handshake, not the transfer, certifies readiness.
export async function attachWebGpuNativeResources({client,runtime,isCurrent,initialSequence=null,channelFactory=()=>new MessageChannel()}={}){
 if(typeof client?.attachNativeResourcePreparation!=='function'||typeof runtime?.attachNativeResourcePreparation!=='function'||typeof isCurrent!=='function'||typeof channelFactory!=='function')throw TypeError('Invalid native resource startup');
 if(!isCurrent())throw Error('World changed during native resource startup');
 if(initialSequence!==null){
  if(!Number.isSafeInteger(initialSequence)||initialSequence<1||typeof client.waitForCurrentFrame!=='function')throw TypeError('Invalid native startup publication');
  // A preparation request can start as soon as the source gains the port.
  // Draw the initial confirmed publication before starting that timeout.
  await client.waitForCurrentFrame({minSequence:initialSequence});
  if(!isCurrent())throw Error('World changed during native resource startup');
 }
 const channel=channelFactory();
 try{
  client.attachNativeResourcePreparation(channel.port2);
  const ready=await runtime.attachNativeResourcePreparation(channel.port1);
  if(!isCurrent())throw Error('World changed during native resource startup');
  return ready;
 }catch(error){
  // Close ends still owned here. The caller's existing startup failure path
  // disposes the authority and graphics owners of ends already transferred.
  for(const port of [channel.port1,channel.port2])try{port.close();}catch{}
  throw error;
 }
}

// An acquired Desert approach with settled gates owes both saved origins.
// Pending flights, strikes and moving gates have their own startup contracts.
export function settledMixedFlightStartup(state){
 const cut=state.workerNativeAuthorityCheckpoint?.raidFlight;
 if(state.biome!=='desierto'||state.raid?.daytime!==false||cut?.version!==1||!cut.homePath?.length||
    cut.homePending||cut.homeOpening||cut.strike||cut.retreat||cut.farmStop)return null;
 if(cut.gate?.opening===1)return cut;
 const gates=state.structures??[];
 return cut.gate===undefined&&cut.gates===undefined&&gates.some(wall=>wall.status==='intact'&&isFixedGate(wall))&&
  !gates.some(isActiveGateMechanism)?cut:null;
}

export async function publishSettledMixedFlightStartup({client,runtime,cut,isCurrent,signal=null}={}){
 const deadline=AbortSignal.timeout(30000),lifetime=signal?AbortSignal.any([signal,deadline]):deadline;
 const check=()=>{lifetime.throwIfAborted();if(!isCurrent())throw Error('World changed during mixed flight startup');};
 let abort;
 const cancelled=new Promise((_,reject)=>{
  abort=()=>reject(lifetime.reason);
  lifetime.addEventListener('abort',abort,{once:true});
 });
 try{
  return await Promise.race([cancelled,(async()=>{
   for(;;){
    check();
    // A commit changes Game but its successor may need Surface to adopt that
    // change. Publish the real cut, not an advance or a synthetic receipt.
    const receipt=await runtime.submit({kind:'snapshot'});
    check();
    if(receipt.elapsed!==cut.at)throw Error('Mixed flight startup moved the saved clock');
    const inspection=await client.inspect();
    check();
    const {consumer}=inspection.drawExecution??{};
    if(!consumer||consumer.failed)throw Error('Mixed flight startup lost its Draw owner');
    const {nativeRouteFrame:frame,nativeCausalClock:clock}=consumer;
    if(clock?.committedThrough>cut.at||frame?.clockElapsed>cut.at)throw Error('Mixed flight Draw advanced before startup');
    const home=frame?.bindings.find(r=>r.semantic==='relative'&&r.nativeHome?.actorId===cut.actorId&&
     r.nativeHome.sourceRequest?.raidSpawnSequence===cut.spawnSequence);
    const animal=frame?.bindings.find(r=>r.semantic==='relative'&&r.nativeAnimalCrop?.actorId===cut.animalId&&
     r.nativeAnimalCrop.kind===26&&r.nativeAnimalCrop.purpose==='center');
    if(home&&animal&&clock?.committedThrough===cut.at&&frame.clockElapsed===cut.at&&
       [home.nativeHome,animal.nativeAnimalCrop].every(r=>r.worldBoundary.authorityEpoch===clock.authorityEpoch&&
        r.worldBoundary.nativeSession===clock.nativeSession)&&
       [home,animal].every(r=>r.executionEpoch===cut.at&&r.relativeTime===0))return {frame:frame.sequence,clock,home,animal};
    // Bounded to cold startup; no scheduler or polling in simulation ticks.
    await new Promise(resolve=>setTimeout(resolve,125));
   }
  })()]);
 }finally{lifetime.removeEventListener('abort',abort);}
}
