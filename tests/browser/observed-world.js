import {createWebGpuWorldClient} from '../../src/rendering/webgpu-world-client.js';
import {createWorkerHostedRuntime} from '../../src/simulation/worker-hosted-runtime.js';
import {createConfirmedStateReceiver} from '../../src/simulation/confirmed-state-receiver.js';
import {deserializeConfirmedState} from '../../src/simulation/confirmed-live-state.js';
import {savedNativeAuthorityOptions} from '../../src/simulation/native-authority-checkpoint.js';

export async function auditObservedWorld(snapshot){
 const session='observed-world',state=deserializeConfirmedState(snapshot);
 const errors=[],events=[],report=e=>errors.push(String(e?.message??e));
 const {port1,port2}=new MessageChannel(),canvas=document.createElement('canvas');
 canvas.width=512;canvas.height=384;document.body.appendChild(canvas);
 const actor=state.raid.animals[0],camera={x:actor.x+7,y:12,z:actor.z+12,targetX:actor.x,targetY:0,targetZ:actor.z};
 const gpu=createWebGpuWorldClient({canvas,session,snapshot,width:512,height:384,camera,
  experimentalAllActors:true,remoteDraw:true,animalMotionPort:port2,quality:'baja',
  onError:report,onResourceError:(name,e)=>report(name+':'+String(e?.message??e))});
 const runtime=createWorkerHostedRuntime({session,confirmedReceiver:createConfirmedStateReceiver(state,session),
  clientOptions:{...savedNativeAuthorityOptions(snapshot),snapshot,dynamicPhysics:true,presentation:'none'},
  runtimeOptions:{stepSeconds:.05,maxBatchSteps:16,nightFastForward:false,coalescePublications:true},
  terrainPort:gpu.terrainPort,presentationPort:gpu.presentationPort,
  onConfirmedEvents:batch=>events.push(...batch),onError:report});
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function until(fn){
  const end=performance.now()+80000;
  while(!await fn()){
   if(errors.length||performance.now()>=end)throw Error('World stalled '+JSON.stringify({elapsed:state.elapsed,errors,latest}));
   await wait(50);
  }
 }
 let latest;
 async function inspect(){
  const p=await gpu.inspect(),draw=p.drawExecution?.consumer;
  latest={actors:p.actors,draw:draw?.frameTime,motion:draw?.observedTime,observedBindings:draw?.observedBindings,bindings:draw?.clockBindings,vendor:draw?.adapterInfo?.vendor,gpuErrors:draw?.gpuErrors};
  return latest;
 }
 try{
  await gpu.ready;
  const first=await runtime.start();
  runtime.observeAnimalMotion(port1);
  await until(()=>state.elapsed>=first.elapsed+.4);
  const pause=await runtime.submit({kind:'pause',reason:'menu'});
  await until(async()=>{
   const p=await inspect();
   // A pause may catch a stationary participant between two programs.
   // Require every live body and every program actually declared at this cut.
   const observed=p.actors?.observation;
   return observed?.count===3&&observed.requestedPrograms>0&&p.actors.programs===observed.requestedPrograms&&
    p.actors.visible===3&&p.observedBindings>=observed.requestedPrograms&&p.motion?.sequence===observed.serial&&
    p.motion.elapsed===pause.elapsed&&p.draw?.elapsed===pause.elapsed;
  });
  const held=latest;
  await runtime.submit({kind:'resume',reason:'menu'});
  await until(async()=>{
   const p=await inspect();
   return p.motion?.elapsed>pause.elapsed&&p.actors.programs>0;
  });
  const moving=latest;
  await until(()=>events.some(e=>e.type==='RaidEnded'));
  await until(async()=>!(await inspect()).actors.count);
  const stopped=await runtime.submit({kind:'pause',reason:'menu'});
  await until(async()=>{
   const p=await inspect();
   return p.actors.count===0&&p.motion?.sequence===p.actors.observation.serial&&
    p.motion.elapsed===stopped.elapsed&&p.draw?.elapsed===stopped.elapsed&&p.observedBindings===0;
  });
  const hits=events.filter(e=>e.type==='AnimalLogicalHit').length;
  if(errors.length||hits!==8||latest.gpuErrors||events.filter(e=>e.type==='RaidEnded').length!==1)
   throw Error('Invalid observed world '+JSON.stringify({errors,hits,latest}));
  return {held,moving,final:latest,end:stopped.elapsed,hits,errors};
 }finally{runtime.dispose();gpu.dispose();}
}
