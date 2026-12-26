import {createWebGpuWorldClient} from '../../src/rendering/webgpu-world-client.js';
import {createWorkerHostedRuntime} from '../../src/simulation/worker-hosted-runtime.js';
import {createConfirmedStateReceiver} from '../../src/simulation/confirmed-state-receiver.js';
import {deserializeConfirmedState} from '../../src/simulation/confirmed-live-state.js';
import {savedNativeAuthorityOptions} from '../../src/simulation/native-authority-checkpoint.js';

export async function auditObservedWorld(snapshot,{barriers=false,workerWorld=false,contact=false,carry=false,task=null,campaign=false,rejoin=false,stallWorld=false,singleRaid=false,shield=false}={}){
 const session='observed-world',state=deserializeConfirmedState(snapshot);
 const damagedWalls=singleRaid==='gates'&&state.structures.some(s=>s.kind==='wall'&&!s.gate&&s.hp===45);
 const collapseBudget=singleRaid==='gates'&&state.structures.some(s=>s.gate&&s.status==='collapsing')?
  state.raid.animals.reduce((sum,a)=>sum+a.hitsRemaining,0):null;
 const divert=shield==='divert',wave=shield==='wave'||divert;
 const errors=[],events=[],report=e=>errors.push(String(e?.message??e));
 const {port1,port2}=new MessageChannel(),canvas=document.createElement('canvas');
 canvas.width=512;canvas.height=384;document.body.appendChild(canvas);
 const actor=state.raid?.animals.find(a=>a.magicDown)??(campaign?state.structures[0]:workerWorld?state.workers[0]:barriers==='slope'?{x:110,z:20}:barriers?{x:99,z:-9}:wave?state.structures[0]:shield==='civil'?state.plants.find(p=>p.alive):singleRaid||shield?state.plants.at(-1):state.raid.animals[0]),camera={x:actor.x+7,y:12,z:actor.z+12,targetX:actor.x,targetY:0,targetZ:actor.z};
 if(barriers==='slope')Object.assign(camera,{y:18,targetY:9.5});
 let losing=false,replacement=null;
 const loss=[];
 const open=(canvas,scene)=>createWebGpuWorldClient({canvas,session,width:512,height:384,camera,
  experimentalAllActors:true,remoteDraw:true,quality:'baja',...scene,
  onError:e=>losing?loss.push(String(e.message??e)):report(e),onResourceError:(name,e)=>report(name+':'+String(e?.message??e))});
 let gpu=open(canvas,{snapshot,sceneMotionPort:port2});
 // Hold a real Surface acknowledgement while motion, terrain and Main
 // continue on their own ports. Do not retain or rewrite scene packets.
 const bridge=stallWorld?new MessageChannel():null;
 let hold=false,withheld=null,catchup=null;
 const sceneEvents=[];
 if(bridge){
  const scene=gpu.presentationPort;
  scene.onmessage=({data})=>{
   if(hold&&data.kind==='publicationAck'){
    if(withheld)throw Error('Multiple visual publications outstanding');
    withheld=data;
   }else bridge.port2.postMessage(data);
  };
  bridge.port2.onmessage=({data})=>{
   if(data.kind==='publication')sceneEvents.push(...data.publication.events.map(e=>e.id));
   if(data.kind==='publication'&&catchup&&!catchup.sequence){
    const p=data.publication;
    Object.assign(catchup,{first:data.firstSequence,sequence:p.sequence,elapsed:p.elapsed,
     events:p.events.map(e=>e.id),facts:p.presentationJournal?.length});
   }
   scene.postMessage(data);
  };
 }
 const runtime=createWorkerHostedRuntime({session,confirmedReceiver:createConfirmedStateReceiver(state,session),
  clientOptions:{...savedNativeAuthorityOptions(snapshot),snapshot,dynamicPhysics:true,authoredCenterTemplates:true,presentation:'none'},
  runtimeOptions:{stepSeconds:.05,maxBatchSteps:16,nightFastForward:false,coalescePublications:!workerWorld},
  terrainPort:gpu.terrainPort,presentationPort:bridge?.port1??gpu.presentationPort,
  onConfirmedEvents:batch=>events.push(...batch),onError:report});
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function until(fn,timeout=80000){
  const end=performance.now()+timeout;
  while(!await fn()){
   if(errors.length||performance.now()>=end)throw Error('World stalled '+JSON.stringify({elapsed:state.elapsed,errors,latest}));
   await wait(50);
  }
 }
 async function replaceViewer({paused=false,duringLoss=null,resume=false}={}){
  losing=true;gpu.loseDeviceForQa();
  await until(()=>gpu.status().phase==='failed');
  if(!/device lost/i.test(gpu.status().failure))throw Error('Missing device loss '+JSON.stringify(loss));
  const lost=state.elapsed;
  gpu.dispose();losing=false;
  if(resume)await runtime.submit({kind:'resume',reason:'menu'});
  if(duringLoss)await until(async()=>state.elapsed>lost&&await duringLoss());
  if(!paused)await until(()=>state.elapsed>=lost+2);
  const attach=runtime.openLiveScene();
  if(!await runtime.openLiveScene().then(()=>false,()=>true))throw Error('Concurrent viewer admitted');
  const scene=await attach,at=JSON.parse(scene.snapshot).elapsed;
  if(!paused)await until(()=>state.elapsed>=at+1);
  const next=canvas.cloneNode();canvas.replaceWith(next);
  gpu=open(next,scene);
  await gpu.ready;
  replacement={loss,lost,at,sequence:scene.initialSequence+1};
  if(wave){
   const ids=scene.liveEffects.map(e=>e.id);
   const confirmed=events.filter(e=>e.type==='AnimalLogicalHit'&&e.presentation.elapsed<=at&&at-e.presentation.elapsed<3);
   if(!confirmed.length||new Set(ids).size!==ids.length||confirmed.some(e=>!ids.includes(e.id)))
    throw Error('Missing or duplicated effect on rejoin '+JSON.stringify({ids,at,confirmed}));
   replacement.effects=ids;
  }
 }
 function stationaryAt(p,time){
  const cycle=p.workers?.stationary?.[0];
  return !!cycle&&time>=cycle.start&&time<cycle.end&&Math.abs(cycle.age-(time-cycle.start))<1e-5&&
   p.motion?.elapsed===time&&p.observedBindings>0;
 }
 let latest;
 async function inspect(){
  const p=await gpu.inspect(),draw=p.drawExecution?.consumer;
  latest={actors:p.actors,...(singleRaid==='gates'?{visibleRuins:p.visibleRuins,selectable:p.settlements?.selectableReady,sceneSequence:p.state?.sequence}:{}),...(carry||typeof campaign==='string'?{crates:p.crates}:{}),...(shield?{effects:p.agricultureVfx?.active}:{}),...(shield==='civil'?{workers:p.workers}:{}),...(workerWorld?{workers:p.workers,observedGates:p.settlements?.observedGates,wallCount:p.settlements?.walls,workerStatus:state.workers[0]?.status,gate:state.structures.find(s=>s.gate)?.gateOpen}:{}),...(barriers?{sceneSequence:p.state?.sequence,plants:p.crops?.confirmedPlants,walls:p.settlements?.walls,selectable:p.settlements?.selectableReady,wallTextured:p.settlements?.wallTextured}:{}),draw:draw?.frameTime,motion:draw?.observedTime,observedBindings:draw?.observedBindings,bindings:draw?.clockBindings,vendor:draw?.adapterInfo?.vendor,gpuErrors:draw?.gpuErrors};
  return latest;
 }
 try{
  await gpu.ready;
  const first=await runtime.start();
  runtime.observeSceneMotion(port1,{workers:!!campaign||workerWorld||shield==='civil'||barriers==='slope'});
  if(contact){
   const paused=await runtime.submit({kind:'pause',reason:'menu'});
   const id=state.raid.animals[0].id,worker=state.workers[0].id;
   await until(async()=>{
    const p=await inspect();
    return p.draw?.elapsed===paused.elapsed&&p.actors?.visible&&p.motion?.elapsed===paused.elapsed;
   });
   const before=latest;
   await replaceViewer({resume:true,paused:true,duringLoss:async()=>{
    if(state.elapsed<paused.elapsed+2)return false;
    await runtime.submit({kind:'pause',reason:'menu'});
    if(!state.raid)throw Error('Missed live encounter before rejoin');
    return true;
   }});
   await until(async()=>{
    const p=await inspect();
    // The lion can already be at its destination. A stopped body has no active route.
    return p.draw?.elapsed===replacement.at&&p.motion?.elapsed===replacement.at&&
      p.actors?.observation?.count===2&&p.actors.visible===1&&p.workers?.ready===1;
   });
   const after=latest;
   await runtime.submit({kind:'resume',reason:'menu'});
   await until(()=>events.some(e=>e.type==='RaidEnded'),160000);
   const strikes=events.filter(e=>e.type==='AnimalLogicalHit');
   const damage=events.filter(e=>e.type==='StructureHit'&&e.animalId===id);
   if(events.some(e=>e.type==='WorkerHit'||e.type==='WorkerIncapacitated')||state.workers.find(w=>w.id===worker)?.hits!==1||
      strikes.length!==3||damage.length!==3||strikes.some((e,i)=>e.targetId!==damage[i].targetId||e.simulationTime!==damage[i].simulationTime)||
      new Set(strikes.map(e=>e.attackId)).size!==3||after.gpuErrors||errors.length)
     throw Error('Invalid encounter resumption '+JSON.stringify({strikes,worker:state.workers[0],errors}));
   return {id,worker,before,replacement,after,attacks:strikes.map(e=>e.attackId),hp:damage.map(e=>e.structureHit.hp),elapsed:state.elapsed,errors};
  }
  if(actor?.magicDown){
   const {id,magicHealth}=actor;
   const paused=await runtime.submit({kind:'pause',reason:'menu'});
   await until(async()=>{
    const p=await inspect();
    return p.draw?.elapsed===paused.elapsed&&p.actors?.visible&&p.actors.physicalApplied>0;
   });
   const before=latest;
   await runtime.submit({kind:'resume',reason:'menu'});
   await until(async()=>{
    const p=await inspect();
    return !state.raid?.animals.find(a=>a.id===id)?.magicDown&&p.draw?.elapsed>paused.elapsed&&p.actors?.visible&&p.observedBindings>0;
   });
   const current=state.raid.animals.find(a=>a.id===id);
   if(current.magicDown||current.magicHealth!==magicHealth||events.some(e=>e.type==='GuardianMagicHit')||
      latest.gpuErrors||errors.length)throw Error('Invalid restored fall '+JSON.stringify({current,events,errors}));
   return {id,magicHealth,before,after:latest,errors};
  }
  if(carry){
   const paused=await runtime.submit({kind:'pause',reason:'menu'});
   const id=state.workers[0].crateId;
   if(!id)throw Error('Missing delivery before device loss');
   await until(async()=>{
    const p=await inspect();
    return p.workers?.native===1&&p.crates?.count===0&&p.motion?.elapsed===paused.elapsed&&p.draw?.elapsed===paused.elapsed;
   });
   const before=latest;
   await replaceViewer({resume:true,duringLoss:()=>events.some(e=>e.type==='RaidSpawned')});
   await until(async()=>{
    const p=await inspect();
    return p.crates?.ready===1&&p.crates.count===1&&p.draw?.elapsed>=replacement.at;
   });
   const after=latest;
   await until(()=>events.some(e=>e.type==='RaidEnded'),160000);
   const drops=events.filter(e=>e.type==='CrateDropped');
   if(drops.length!==1||drops[0].targetId!==id||drops[0].simulationTime<=replacement.lost||
      drops[0].simulationTime>replacement.at||events.some(e=>e.type==='CrateDelivered')||
      events.filter(e=>e.type==='RaidSpawned').length!==1||events.filter(e=>e.type==='RaidEnded').length!==1||
      after.gpuErrors||errors.length)throw Error('Invalid detached carry '+JSON.stringify({drops,errors,replacement}));
   return {before,after,replacement,drops,events:events.map(e=>[e.id,e.type,e.targetId]),errors};
  }
  if(campaign){
   const {chooseGuardianAttack,chooseAwakening}=await import('../../tools/guardian/campaign-actions.mjs');
   const startDay=state.day,initial=state.awakenings.progress,spells=new Set(),hits=[];
   async function attack(){
    const command=chooseGuardianAttack(state,'guardian-'+hits.length);
    if(!command)return false;
    const from=events.length,receipt=await runtime.submit(command);
    if(!receipt.value)throw Error('Guardian attack failed '+receipt.rejection);
    const hit=events.slice(from).find(e=>e.targetId===command.targetId&&e.type==='GuardianMagicHit');
    if(!events.slice(from).some(e=>e.commandId===command.id&&e.type==='SpellActivated'&&e.targetId===command.targetId)||!hit||!hit.damage||spells.has(hit.id))throw Error('Missing unique damage '+JSON.stringify(hit));
    spells.add(hit.id);hits.push({id:hit.id,at:receipt.elapsed,hp:hit.health});
    return true;
   }
   const afterShift=campaign==='shift',evacuation=afterShift||campaign==='evacuation';
   const crew=state.workers.length,expectedDrops=afterShift?0:2;
   if(evacuation){
    const paused=await runtime.submit({kind:'pause',reason:'menu'});
    await until(async()=>{
     const p=await inspect();
     return p.crates?.count===0&&p.motion?.elapsed===paused.elapsed&&p.draw?.elapsed===paused.elapsed;
    });
    await replaceViewer({resume:true,duringLoss:()=>events.some(e=>e.type==='RaidSpawned')});
   }else{
    await until(async()=>state.raid&&await attack());
    await replaceViewer({duringLoss:attack});
   }
   let visible=null,seen=null;
   await until(async()=>{
    if(!state.raid)return true;
    if(!visible){
     const p=await inspect();
     if(!seen||p.observedBindings>seen.bindings||p.actors?.visible>seen.visible)
      seen={at:p.draw?.elapsed,visible:p.actors?.visible,bindings:p.observedBindings,physical:p.actors?.physicalApplied,programs:p.actors?.programs,observation:p.actors?.observation};
     // During knockdown the skeleton is driven by the physics pose instead of a locomotion binding.
     if(p.draw?.elapsed>=replacement.at&&p.motion?.elapsed>=replacement.at&&p.actors?.visible>0&&
        (p.observedBindings>0||p.actors.physicalApplied>0)&&(!evacuation||p.crates?.count===expectedDrops&&(!expectedDrops||p.crates.ready===expectedDrops)))
      visible={at:p.draw.elapsed,count:p.actors.visible,bindings:p.observedBindings,physical:p.actors.physicalApplied,crates:p.crates};
    }
    await attack();return false;
   },evacuation?330000:80000);
   if(evacuation){
    const drops=events.filter(e=>e.type==='CrateDropped');
    const births=events.filter(e=>e.type==='RaidSpawned');
    const shelter=state.workers.filter(w=>w.status==='home').length;
    const deliveries=events.filter(e=>e.type==='CrateDelivered').map(e=>e.targetId);
    if(!visible||!hits.length||hits.length!==events.filter(e=>e.type==='GuardianMagicHit').length||
       shelter!==crew||births.length!==1||births[0].raidFacts.actors.length!==12||events.filter(e=>e.type==='RaidEnded').length!==1||
       afterShift&&(deliveries.length!==2||new Set(deliveries).size!==2)||
       drops.length!==expectedDrops||new Set(drops.map(e=>e.targetId)).size!==expectedDrops||drops.some(e=>e.simulationTime!==births[0].simulationTime||
        e.simulationTime<=replacement.lost||e.simulationTime>replacement.at)||latest.gpuErrors||errors.length)
     throw Error('Invalid evacuation '+JSON.stringify({errors,visible,seen,drops,shelter,replacement,hits,latest}));
    return {hits,replacement,visible,drops,deliveries,shelter,errors};
   }
   runtime.setNightFastForward(true);
   await until(()=>state.day>startDay);
   runtime.setNightFastForward(false);
   if(state.pauses.includes('hiring'))await runtime.submit({kind:'hire',id:'next-day',selection:{olderFemale:7}});
   const blessing=chooseAwakening(state,'earned');
   if(!blessing)throw Error('No earned charge '+JSON.stringify({at:state.elapsed,progress:state.awakenings.progress}));
   const applied=await runtime.submit(blessing),duplicate=await runtime.submit(blessing);
   await until(async()=>{const p=await inspect();return p.draw?.elapsed>applied.elapsed&&p.motion?.elapsed>applied.elapsed;});
   const count=type=>events.filter(e=>e.type===type).length;
   if(!visible||!applied.value||duplicate.value||!hits.some(h=>h.at>replacement.lost&&h.at<=replacement.at)||
      count('GuardianMagicHit')!==hits.length||count('AwakeningReady')!==1||count('BlessingApplied')!==1||
      count('RaidSpawned')!==1||count('RaidEnded')!==1||state.awakenings.progress!==0||
      latest.gpuErrors||errors.length)throw Error('Invalid campaign '+JSON.stringify({errors,visible,seen,counts:events.reduce((a,e)=>(a[e.type]=(a[e.type]??0)+1,a),{}),progress:state.awakenings.progress,gpu:latest.gpuErrors,hits,replacement,initial,blessing,applied:applied.value,duplicate:duplicate.value}));
   return {initial,hits,replacement,visible,blessing,at:applied.elapsed,progress:state.awakenings.progress,final:latest,errors};
  }
  if(task){
   const expected=task==='water'?'Water':'Harvest';
   await until(()=>state.workers[0].nativeRouteAdmission==='native-action'&&state.elapsed>first.elapsed);
   const pause=await runtime.submit({kind:'pause',reason:'menu'});
   const action={...state.workers[0].nativeTaskAction};
   await until(async()=>{
    const p=await inspect(),program=p.workers?.stationary?.[0];
    return program?.clip===expected&&stationaryAt(p,pause.elapsed)&&
      Math.abs(program.end-pause.elapsed-(action.duration-action.elapsed))<1e-5;
   });
   const held=latest;
   if(rejoin){
    await replaceViewer({paused:true});
    await until(async()=>{
     const p=await inspect();
     return p.workers?.stationary?.[0]?.clip===expected&&stationaryAt(p,pause.elapsed)&&p.draw?.elapsed===pause.elapsed;
    });
    replacement.visible=latest;
    if(state.elapsed!==pause.elapsed||replacement.at!==pause.elapsed)throw Error('User pause changed on replacement');
   }
   await runtime.submit({kind:'resume',reason:'menu'});
   const count=type=>events.filter(e=>e.type===type).length;
   await until(()=>count(task==='water'?'WaterSatisfied':'CrateDelivered')===1);
   await until(()=>state.workers[0].nativeRouteAdmission==='native-idle');
   const stopped=await runtime.submit({kind:'pause',reason:'menu'});
   await until(async()=>{
    const p=await inspect();
    return ['Idle','Alert'].includes(p.workers?.stationary?.[0]?.clip)&&stationaryAt(p,stopped.elapsed);
   });
   if(errors.length||latest.gpuErrors||count('CropPicked')!==(task==='water'?0:1))throw Error('Observed task failed '+JSON.stringify(errors));
   return {task,action,held,...(replacement?{replacement}:{}),final:latest,water:count('WaterSatisfied'),picked:count('CropPicked'),delivered:count('CrateDelivered'),errors};
  }
  if(workerWorld){
   const pause=await runtime.submit({kind:'pause',reason:'menu'});
   await until(async()=>{
    const p=await inspect();
    return p.workers?.native===1&&p.workers.ready===1&&p.gate>0&&p.gate<1&&Math.abs(p.observedGates?.[0]?.opening-p.gate)<1e-5&&p.observedBindings>=2&&p.motion?.elapsed===pause.elapsed&&p.draw?.elapsed===pause.elapsed;
   });
   const held=latest;
   await runtime.submit({kind:'resume',reason:'menu'});
   await until(async()=>{
    const p=await inspect();
    return p.motion?.elapsed>pause.elapsed+.6&&p.gate===1&&p.observedGates?.[0]?.opening===1&&p.observedBindings>=2;
   });
   const moving=latest;
   await until(()=>state.elapsed>=41.50);
   const closing=await runtime.submit({kind:'pause',reason:'menu'});
   if(closing.elapsed>=42)throw Error('Missed motor window '+closing.elapsed);
   await until(async()=>{
    const p=await inspect();
    return stationaryAt(p,closing.elapsed)&&p.observedBindings>=held.observedBindings&&
      p.gate>0&&p.gate<1&&Math.abs(p.observedGates?.[0]?.opening-p.gate)<1e-5;
   });
   const motor=latest;
   await runtime.submit({kind:'resume',reason:'menu'});
   await until(()=>state.elapsed>43);
   const stopped=await runtime.submit({kind:'pause',reason:'menu'});
   await until(async()=>{
    const p=await inspect();
    return p.workerStatus==='idle'&&p.gate===0&&stationaryAt(p,stopped.elapsed)&&!p.observedGates&&!p.workers.nativePreparing;
   });
   if(errors.length||latest.gpuErrors)throw Error('Observed worker failed '+JSON.stringify(errors));
   return {held,moving,motor,final:latest,errors};
  }
  if(barriers){
   const evidence=[];
   async function confirm(walls){
    const plants=state.plants.filter(p=>p.alive).length;
    const pause=await runtime.submit({kind:'pause',reason:'menu'});
    await until(async()=>{
     const p=await inspect();
     return p.sceneSequence>=pause.sequence&&p.walls===walls&&p.plants===plants&&p.selectable&&p.draw?.elapsed===pause.elapsed&&!p.gpuErrors;
    });
    evidence.push({walls,plants,sceneSequence:latest.sceneSequence,sequence:pause.sequence,elapsed:pause.elapsed,generation:latest.draw.generation,vendor:latest.vendor,gpuErrors:latest.gpuErrors});
    await runtime.submit({kind:'resume',reason:'menu'});
   }
   await confirm(0);
   if(barriers==='slope'){
    const id='slope-gate';
    const buy=await runtime.submit({kind:'placeStructure',id,structure:{kind:'wall',gate:true,material:'zarzas',x:110,z:20,yaw:0}});
    const gate=state.structures.find(s=>s.gate&&s.x===110&&s.z===20);
    if(!buy.value||!gate||state.ledger.entries[id]?.n!=='-10')throw Error('Missing sloped gate '+buy.rejection);
    await until(()=>state.elapsed>buy.elapsed);
    await confirm(1);
    await replaceViewer();
    await confirm(1);
    if(errors.length||events.filter(e=>e.type==='PlacementCommitted'&&e.targetId===gate.id).length!==1)
     throw Error('Invalid observed mounting '+JSON.stringify(errors));
    return {evidence,target:gate.id,replacement,errors};
   }
   const id='observed-enclosure';
   const paid=await runtime.submit({kind:'buildWallChain',id,material:'zarzas',
    points:[[96,-5],[102,-5],[102,-13],[96,-13],[96,-5]],options:{smooth:false,snap:false,requireComplete:true}});
   if(!paid.value)throw Error('Enclosure not bought '+paid.rejection);
   const solid=state.structures.find(s=>s.kind==='wall'&&!s.gate);
   if(!solid||state.ledger.entries[id].n!=='-130')throw Error('Missing Game purchase');
   await until(()=>state.elapsed>paid.elapsed);
   await confirm(13);
   const refund=await runtime.submit({kind:'removeWall',id:'observed-removal',targetId:solid.id});
   if(!refund.value||state.structures.some(s=>s.id===solid.id))throw Error('Wall not removed '+refund.rejection);
   await until(()=>state.elapsed>refund.elapsed);
   await confirm(12);
   if(errors.length||events.filter(e=>e.type==='WallRemoved'&&e.targetId===solid.id&&e.refund===10).length!==1)
    throw Error('Invalid observed removal '+JSON.stringify(errors));
   const order={kind:'plant',id:'observed-plant',species:'platano',x:233.25,z:36,nearTouch:true};
   const bought=await runtime.submit(order);
   if(!bought.value||state.ledger.entries[order.id]?.n!=='-150'||!state.suppressed.includes('spatial:3:15:2'))
    throw Error('Missing plant or terrain purchase '+bought.rejection);
   await until(()=>state.elapsed>bought.elapsed);
   await confirm(12);
   if(errors.length||evidence.at(-1).plants!==evidence.at(-2).plants+1)
    throw Error('Invalid observed crop '+JSON.stringify(errors));
   return {evidence,target:solid.id,refund:10,plant:state.plants.at(-1).id,errors};
  }
  if(shield){
   if(shield==='civil'){
    const hire=await runtime.submit({kind:'hire',id:'observed-pair',selection:{youngMale:2}});
    if(state.workers.length!==2)throw Error('Missing civil hires '+hire.rejection);
   }else if(!wave)await until(()=>state.elapsed>=974);
   const animal=state.raid?.animals.find(a=>a.status==='walking'&&a.targetId?.startsWith('plant-'));
   const site=shield===true?state.plants.find(p=>p.id===animal?.targetId):actor;
   if(!site)throw Error('Missing approach at '+state.elapsed);
   const health=site.hp;
   const cast=await runtime.submit({kind:'castShield',x:site.x+(divert?5:0),z:site.z+(divert?3:0),id:'observed-shield'});
   const spell=state.spells.find(s=>s.kind==='shield');
   if(!cast.value||!spell)throw Error('Shield failed '+cast.rejection);
   if(wave)await runtime.submit({kind:'pause',reason:'menu'});
   const isShield=e=>e.family==='shield'||e.id==='shield:'+spell.id;
   await until(async()=>{const p=await inspect();return p.effects?.some(e=>isShield(e)&&e.visible&&e.sprites+e.geometryVertices>0)&&p.draw?.elapsed>=cast.elapsed&&(!wave||p.actors.visible===3&&p.actors.programs===(divert?p.actors.observation?.requestedPrograms:3));});
   const active=latest;
   if(wave){
    await runtime.submit({kind:'resume',reason:'menu'});
    if(rejoin)await replaceViewer();
   }
   if(shield==='civil'){
    await until(()=>events.some(e=>e.type==='CrateDelivered'));
    const stop=await runtime.submit({kind:'pause',reason:'menu'});
    await until(async()=>{
     const p=await inspect();
     return p.draw?.elapsed===stop.elapsed&&p.effects&&!p.effects.some(isShield)&&p.workers?.ready===2;
    });
    const facts=events.filter(e=>['SpellActivated','CropPicked','CrateDelivered'].includes(e.type)).map(e=>[e.type,e.simulationTime]);
    if(facts.length!==3||new Set(facts.map(row=>row[0])).size!==3||state.spells.some(s=>s.id===spell.id)||
       errors.length||active.gpuErrors||latest.gpuErrors)throw Error('Civil shield failed '+JSON.stringify({facts,errors}));
    return {cast:cast.elapsed,active,facts,final:latest,errors};
   }
   await until(()=>events.some(e=>e.type==='RaidEnded'));
   const stop=await runtime.submit({kind:'pause',reason:'menu'});
   await until(async()=>{const p=await inspect();return p.draw?.elapsed===stop.elapsed&&p.effects&&!p.effects.some(isShield)&&p.actors.count===0;});
   const hits=events.filter(e=>e.type==='AnimalLogicalHit');
   const after=wave?state.structures.find(s=>s.id===site.id)?.hp:null;
   const intact=wave?after===health-(divert?128:0):state.plants.find(p=>p.id===site.id)?.alive;
   if(errors.length||active.gpuErrors||latest.gpuErrors||!intact||
      hits.length!==(wave?8:3)||new Set(hits.map(e=>e.attackId)).size!==hits.length||!hits.every(e=>e.targetId===site.id&&e.presentation.shield?.id===(divert?undefined:spell.id))||
      events.filter(e=>e.type==='SpellActivated').length!==1||state.spells.some(s=>s.id===spell.id))
    throw Error('Unexpected shield outcome '+JSON.stringify({errors,hits}));
   return {cast:cast.elapsed,active,[divert?'unprotected':'absorbed']:hits.map(e=>e.simulationTime),after,replacement,final:latest,errors};
  }
  const damaged=collapseBudget!==null||singleRaid==='gates'&&state.structures.find(s=>s.gate)?.hp===40;
  if(damaged&&collapseBudget===null)await until(()=>state.structures.some(s=>s.gate&&s.status==='collapsing'));
  const actorCount=singleRaid&&!damaged?1:state.raid.animals.length;
  const group=damaged&&actorCount>1;
  await until(()=>state.elapsed>=first.elapsed+.4&&(!singleRaid||state.raid?.animals.length===actorCount));
  const pause=await runtime.submit({kind:'pause',reason:'menu'});
  await until(async()=>{
   const p=await inspect();
   // A pause may catch a stationary participant between two programs.
   // Require every live body and every program actually declared at this cut.
   const observed=p.actors?.observation;
   return observed?.count===actorCount&&observed.requestedPrograms>0&&p.actors.programs===observed.requestedPrograms&&
    p.actors.visible===actorCount&&p.observedBindings>=observed.requestedPrograms&&p.motion?.sequence===observed.serial&&
    p.motion.elapsed===pause.elapsed&&p.draw?.elapsed===pause.elapsed;
  });
  const held=latest;
  if(bridge){
   hold=true;
   await runtime.submit({kind:'snapshot'});
   await until(()=>withheld);
   for(let i=0;i<300;i++)await runtime.submit({kind:'snapshot'});
  }
  await runtime.submit({kind:'resume',reason:'menu'});
  if(rejoin){
   await replaceViewer();
   const {at}=replacement;
   await until(async()=>{
    const p=await inspect();
    if(damaged&&events.some(e=>e.type==='RaidEnded'))return !p.actors.count&&p.draw?.elapsed>=at;
    return p.actors?.observation?.count===actorCount&&p.actors.visible===actorCount&&p.actors.programs>0&&
     p.observedBindings>0&&p.motion?.elapsed>=at&&p.draw?.elapsed>=at;
   });
   replacement.visible=latest;
  }
  await until(async()=>{
   const p=await inspect();
   return damaged&&events.some(e=>e.type==='RaidEnded')||p.motion?.elapsed>pause.elapsed&&p.actors.programs>0;
  });
  const moving=latest;
  await until(()=>events.some(e=>e.type==='RaidEnded'));
  await until(async()=>!(await inspect()).actors.count);
  const stopped=await runtime.submit({kind:'pause',reason:'menu'});
  if(bridge){
   catchup={held:withheld.sequence,stopped:stopped.sequence,commands:300,earlier:sceneEvents.slice()};
   hold=false;
   bridge.port2.postMessage(withheld);
   await until(()=>catchup.sequence);
   if(catchup.first!==catchup.held+1||catchup.sequence<stopped.sequence||catchup.elapsed!==stopped.elapsed||
      JSON.stringify(sceneEvents)!==JSON.stringify(events.map(e=>e.id)))
    throw Error('Incomplete visual catch-up '+JSON.stringify({catchup,all:events.map(e=>e.id),elapsed:stopped.elapsed}));
  }
  await until(async()=>{
   const p=await inspect();
   if(damaged&&(!p.selectable||!p.visibleRuins?.includes(state.structures.find(s=>s.gate).id)||p.sceneSequence<stopped.sequence))return false;
   return p.actors.count===0&&p.motion?.sequence===p.actors.observation.serial&&
    p.motion.elapsed===stopped.elapsed&&p.draw?.elapsed===stopped.elapsed&&p.observedBindings===0;
  });
  const hits=events.filter(e=>e.type==='AnimalLogicalHit').length;
  const targets=events.filter(e=>e.type==='AnimalLogicalHit').map(e=>e.targetId);
  if(singleRaid==='gates'){
   const [target,peer]=state.structures.filter(s=>s.gate);
   const outcome=collapseBudget!==null?target.status==='ruined'&&!targets.includes(target.id)&&
    events.filter(e=>e.type==='StructureRuined'&&e.targetId===target.id).length===1:group?
    target.status==='ruined'&&targets.includes(target.id)&&new Set(targets).size>1&&
     events.filter(e=>e.type==='StructureRuined'&&e.targetId===target.id).length===1:damaged?
    target.hp===0&&target.status==='ruined'&&events.filter(e=>e.type==='StructureRuined'&&e.targetId===target.id).length===1&&
     targets[0]===target.id&&state.structures.some(s=>s.id===targets[1]&&!s.gate&&s.kind==='wall'&&s.hp===s.maxHp-20):
    target.hp===80&&targets.every(id=>id===target.id);
   const ruins=events.filter(e=>e.type==='StructureRuined').map(e=>e.targetId);
   const center=state.structures[0];
   const centerHits=events.filter(e=>e.type==='StructureHit'&&e.targetId===center.id);
   const defenses=damagedWalls?ruins.length>=4&&new Set(ruins).size===ruins.length&&
    ruins.every(id=>latest.visibleRuins.includes(id))&&center.hp<600&&centerHits.at(-1)?.structureHit.hp===center.hp:
    center.hp===600;
   if(!outcome||peer.hp!==60||peer.gateOpen!==0||!defenses||
      new Set(events.filter(e=>e.type==='AnimalLogicalHit').map(e=>e.attackId)).size!==hits)
    throw Error('Incorrect gate attack '+JSON.stringify(targets));
  }else if(singleRaid&&(!state.plants.some(p=>p.id===targets[0]&&!p.alive)||targets[1]!==state.structures[0].id||
      state.structures[0].hp!==580||state.structures[1].hp!==120))throw Error('Incorrect raid outcomes '+JSON.stringify(targets));
  if(errors.length||hits!==(collapseBudget??(group?10:singleRaid?2:8))||latest.gpuErrors||events.filter(e=>e.type==='RaidEnded').length!==1)
   throw Error('Invalid observed world '+JSON.stringify({errors,hits,latest}));
  return {held,moving,...(singleRaid?{targets}:{}),...(catchup?{catchup}:{}),...(replacement?{replacement}:{}),final:latest,end:stopped.elapsed,hits,errors};
 }finally{runtime.dispose();gpu.dispose();bridge?.port2.close();}
}
