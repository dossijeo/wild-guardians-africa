import {createWorkerHostedRuntime} from '../../src/simulation/worker-hosted-runtime.js';
import {createConfirmedStateReceiver} from '../../src/simulation/confirmed-state-receiver.js';
import {deserializeConfirmedState} from '../../src/simulation/confirmed-live-state.js';
import {savedNativeAuthorityOptions} from '../../src/simulation/native-authority-checkpoint.js';
import {createSceneMotionView} from '../../src/rendering/scene-motion-view.js';

// A real timer owns all advances. Neither the page nor Draw injects steps.
export async function auditHostedMotion(snapshot,{stallWorld=false}={}){
 const session='hosted-motion',state=deserializeConfirmedState(snapshot);
 let delivered=0;
 const events=[],errors=[],fail=e=>errors.push(String(e?.stack??e));
 const receiver=createConfirmedStateReceiver(state,session);
 const world=stallWorld?new MessageChannel():null;
 const visualState=deserializeConfirmedState(snapshot);
 const visualReceiver=createConfirmedStateReceiver(visualState,session);
 const visualEvents=[];
 let pending=0,commands=0,worldSequence=0,worldHits=0,worldEnd=0,worldDeliveries=0,release=false;
 function acknowledge(){
  world.port2.postMessage({kind:'publicationAck',session,sequence:pending});
  pending=0;
 }
 if(world)world.port2.onmessage=({data})=>{
  if(data.kind!=='publication'||pending||data.publication.sequence<=worldSequence){
   fail(Error(data.message??'Invalid world delivery'));return;
  }
  try{
   const p=data.publication;
   const accepted=(p.unchanged?visualReceiver.acceptUnchanged:visualReceiver.accept)(p,{firstSequence:data.firstSequence});
   if(!accepted.accepted)throw Error('Rejected scene '+accepted.reason);
   visualEvents.push(...p.events.map(e=>e.id));
  }catch(error){fail(error);return;}
  worldDeliveries++;
  worldSequence=pending=data.publication.sequence;
  worldHits+=data.publication.events.filter(e=>e.type==='AnimalLogicalHit').length;
  worldEnd+=data.publication.events.filter(e=>e.type==='RaidEnded').length;
  if(release)acknowledge();
 };
 const runtime=createWorkerHostedRuntime({session,confirmedReceiver:receiver,presentationPort:world?.port1,
  clientOptions:{...savedNativeAuthorityOptions(snapshot),snapshot,dynamicPhysics:true,presentation:'none'},
  runtimeOptions:{stepSeconds:.05,maxBatchSteps:16,nightFastForward:false,coalescePublications:true},
  onConfirmedState:()=>delivered++,onConfirmedEvents:batch=>events.push(...batch),onError:fail});
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function until(fn){
  const deadline=performance.now()+90000;
  while(!fn()){
   if(errors.length||performance.now()>=deadline)throw Error('Hosted clock stalled '+JSON.stringify({errors,elapsed:state.elapsed,status:runtime.status()}));
   await wait(10);
  }
 }
 const ports=[],subscribe=()=>{
  const {port1,port2}=new MessageChannel();
  ports.push(port2);
  runtime.observeSceneMotion(port1);
  return port2;
 };
 let viewer;
 try{
  await runtime.prepare();
  const first=await runtime.start();
  await until(()=>state.elapsed>=first.elapsed+.15);
  const unread=subscribe(),attached=state.elapsed;
  await until(()=>state.elapsed>=attached+.5);
  const paused=await runtime.submit({kind:'pause',reason:'menu'});
  if(world){
   // Exceed the old hard limit of 256 queued snapshots.
   // Do not acknowledge even the first scene until the whole raid is over.
   let timer;
   try{
    await Promise.race([(async()=>{
     while(commands<400){await runtime.submit({kind:'snapshot'});commands++;}
    })(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Stalled after '+commands+' snapshots')),50000);})]);
   }finally{clearTimeout(timer);}
  }
  const delayed=[];
  unread.onmessage=e=>delayed.push(e.data);
  await until(()=>delayed.length>0);
  await wait(150);
  if(delayed.length!==1||delayed[0].kind!=='sceneMotion'||delayed[0].elapsed>=paused.elapsed||state.elapsed!==paused.elapsed)
   throw Error('A silent viewer changed the clock or accumulated traffic');
  const current=subscribe(),received=[];
  current.addEventListener('message',e=>received.push(e.data));
  let loads=0,retired=0;
  // The replacement reads packets but never finishes a single asset load.
  viewer=createSceneMotionView(current,{onError:fail,prepare:(_program,signal)=>new Promise(resolve=>{
   loads++;
   signal.addEventListener('abort',()=>{retired++;resolve(null);},{once:true});
  })});
  await until(()=>viewer.clock()?.paused&&delayed.at(-1)?.kind==='motionClosed');
  const recovery=received[0];
  if(recovery.elapsed!==paused.elapsed||!recovery.actors.some(a=>a.program)||
    recovery.actors.some(a=>a.ticket&&!a.program))throw Error('Replacement missing current programs');
  await runtime.submit({kind:'resume',reason:'menu'});
  await until(()=>events.some(e=>e.type==='RaidEnded'));
  await until(()=>viewer.status().count===0);
  const last=await runtime.submit({kind:'pause',reason:'menu'});
  const hits=events.filter(e=>e.type==='AnimalLogicalHit').length;
  if(errors.length||hits!==8||events.filter(e=>e.type==='RaidEnded').length!==1)throw Error('Incomplete raid '+JSON.stringify({hits,errors}));
  if(!loads||retired!==loads||delivered>=last.sequence-first.sequence+1)
   throw Error('Stale preparation or missing coalescing '+JSON.stringify({loads,retired,delivered}));
  if(world){
   if(!pending||worldDeliveries!==1)throw Error('Missing silent consumer');
   release=true;
   acknowledge();
   await until(()=>worldSequence===last.sequence);
   if(worldHits!==hits||worldEnd!==1||JSON.stringify(visualEvents)!==JSON.stringify(events.map(e=>e.id)))
    throw Error('Visual events lost on catch-up');
   if(visualState.elapsed!==last.elapsed||visualState.raid||!visualState.pauses.includes('menu'))
    throw Error('Stale visual state on catch-up');
   if(worldDeliveries>2)throw Error('Obsolete scenes replayed '+worldDeliveries);
  }
  return {...(world?{commands,worldSequence,worldHits,worldEnd,worldDeliveries}:{}),loads,retired,start:first.elapsed,attached,unread:delayed[0].elapsed,replacement:recovery.elapsed,
   actors:recovery.actors.length,publications:last.sequence-first.sequence+1,delivered,packets:received.filter(p=>p.kind==='sceneMotion').length,
   fullPrograms:received.flatMap(p=>p.actors??[]).filter(a=>a.program).length,hits,end:last.elapsed,errors};
 }finally{world?.port2.close();viewer?.close();for(const p of ports)p.close();runtime.dispose();}
}
