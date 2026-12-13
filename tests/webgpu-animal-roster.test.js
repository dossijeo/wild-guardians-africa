import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Mesh,BoxGeometry,MeshBasicMaterial,Scene,PerspectiveCamera} from 'three';
import {createWebGpuAnimalBank} from '../src/rendering/webgpu-animal-bank.js';
import {createWebGpuAnimalRoster} from '../src/rendering/webgpu-animal-roster.js';
import {createWebGpuPipelineAdmission} from '../src/rendering/webgpu-pipeline-admission.js';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {createConfirmedHistoricalClock} from '../src/rendering/confirmed-historical-clock.js';
import {beginWebGpuGuardianImpact} from '../src/rendering/webgpu-guardian-impact.js';
import {actorTickState} from '../src/simulation/worker-actor-tick-states.js';
import {confirmedAnimalRunningSamples} from '../src/rendering/confirmed-animation-samples.js';
import {raidFootprintRadius} from '../src/simulation/raid-wave-profile.js';
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('a pending departure waits for the previous attack admission on the same rig',async()=>{
 const animal={id:'animal-36',species:'hyena',status:'attacking',animation:'Attack',attackId:'attack-1',x:1,z:2,heading:.25,path:null};
 const state={raid:{animals:[animal]}},root=new Group(),calls=[];
 let release,running=false;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:{tick(){},dispose(){}},
  pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get:async()=>({})},bakedRunBank:{get:async()=>({})},
  bakedAttackBank:{get:()=>new Promise(resolve=>{release=resolve;})},
  createAnimal:()=>({root,dispose(){},update(){root.visible=true;root.position.set(1,0,2);root.rotation.y=.25;},
   isBakedRunning:()=>running,isBakedWalking:()=>false,
   async installBakedWalk(){calls.push('walk');return true;},
   async installBakedRun(){calls.push('run');running=true;return true;},
   async installBakedAttack(){calls.push('attack');return true;}})});
 try{
  roster.sync();await flush();
  assert.equal(typeof release,'function');
  animal.status='retreating';roster.sync();
  const ref={actorId:36,x:1,z:2,yaw:.25,purpose:'retreat'};
  const pending=roster.prepareRecoveredStationaryCrop(ref,{pending:true,isCurrent:()=>true});
  setImmediate(()=>release({}));
  const rig=await pending;
  assert.equal(rig.root,root);
  assert(rig.current());
  assert.deepEqual(calls,['attack','walk','run']);
  root.position.x+=.125;
  assert(!rig.current());
 }finally{roster.dispose();}
});

test('Desert center birth admits Walking before demanding a historical transform',async()=>{
 const animal={id:'animal-21',species:'warthog',radius:raidFootprintRadius('warthog'),status:'entering',targetId:'structure-2',reservation:'s',x:4,z:7,heading:0,motionPhase:0,path:null};
 const center={id:'structure-2',kind:'center',status:'intact',hp:600,maxHp:600,x:10,z:10};
 const state={biome:'desierto',structures:[center],plants:[],workers:[],spells:[],events:[],tasks:[],elapsed:1,
  raid:{daytime:false,pressureFacts:{introductory:true},introCropLimit:2,waves:[{}],animals:[animal],reservations:{s:animal.id}}};
 const scene=new Scene(),root=new Group(),material=new MeshBasicNodeMaterial(),geometry=new BoxGeometry();
 const mesh=new Mesh(geometry,material),clock=createConfirmedHistoricalClock({initialElapsed:1}),admitted=[];
 root.position.set(animal.x,2,animal.z);root.add(mesh);scene.add(root);
 const roster=createWebGpuAnimalRoster({state,scene,residency:{},assetBank:{tick(){},dispose(){}},
  renderer:{backend:{isWebGPUBackend:true},library:{fromMaterial:value=>value.clone()}},bakedWalkBank:{get:async()=>({meta:{species:'warthog'}})},
  experimentalHistoricalMotion:{actorId:animal.id,clock},
  pipelineAdmission:{prepare(){throw Error('Use the initial ticket');},async prepareTicket(){admitted.push(mesh.material);return {valid:()=>true};},
   async prepareAndPublish(_root,_options,publish){admitted.push('historical');publish();}},
  async createAnimal(){return {root,update(){root.visible=true;},hasBakedWalking:()=>true,admissionObjects:()=>[mesh],dispose(){}};}});
 function preview(distance){
  const start=1,end=1.02,x=animal.x+distance,z=animal.z;
  const segments=[{at:end,t0:start,t1:end,x0:animal.x,z0:z,x1:x,z1:z}];
  return [{sequence:1,start,end,clockSegments:{start,end,complete:true,segments:[{realDuration:.02}]},trace:{actors:[{
   actorId:animal.id,startStatus:animal.status,endStatus:animal.status,continuous:true,timed:true,
   start:{at:start,x:animal.x,z},end:{at:end,x,z},segments}],actorTickStates:{complete:true,actors:[{
    actorId:animal.id,samples:[actorTickState(animal,start),actorTickState({...animal,x},end)]}]}}},
  {sequence:1,valid:()=>true,actors:[{actorId:animal.id,startHeight:2,segments}]}];
 }
 try{
  roster.sync();await flush();
  assert.equal(roster.get(animal.id)?.root,root);
  assert.equal(admitted.length,1);
  assert.equal(admitted[0],material,'the initial ticket must compile the Walking material used on return');
  assert.equal(roster.prepareHistoricalMotion(...preview(0)).ok,true);
  assert.equal(admitted.length,1);
  const moving=preview(.02);
  assert.equal(roster.prepareHistoricalMotion(...moving).ok,false);
  await flush();
  assert.equal(admitted[1],'historical');
  assert.equal(roster.prepareHistoricalMotion(...moving).ok,true);
 }finally{roster.dispose();clock.dispose();geometry.dispose();material.dispose();}
});

for(const outcome of ['ready','changed','removed','cancelled'])test(`Desert center Route26 waits on ordinary rig admission (${outcome})`,async()=>{
 const animal={id:'animal-21',species:'warthog',status:'entering',targetId:'structure-2',reservation:'s',hitsRemaining:1,x:4,z:7,radius:1.1};
 const center={id:'structure-2',kind:'center',status:'intact',hp:600,maxHp:600,x:10,z:10};
 const state={biome:'desierto',structures:[center],plants:[],workers:[],spells:[],elapsed:1,
  raid:{daytime:false,pressureFacts:{introductory:true},introCropLimit:2,waves:[{}],animals:[animal],reservations:{s:animal.id}}};
 const reference={kind:26,purpose:'center',actorId:21,targetId:2,centerId:2,centerX:10,centerZ:10,targetX:10,targetZ:10,x:4,z:7,phase:0,yaw:0,radius:1.1};
 const controller=new AbortController(),root=new Group(),priority=new Set();
 let finishRun,runInstalled=false,done=false;
 const run=new Promise(resolve=>{finishRun=resolve;});
 const roster=createWebGpuAnimalRoster({state,scene:new Scene(),residency:{},assetBank:{tick(){},dispose(){}},
  bakedWalkBank:{get:async()=>({})},bakedRunBank:{get:async()=>({})},pipelineAdmission:{async prepare(){},
   prioritizeNativeDependency(object){priority.add(object);return ()=>priority.delete(object);}},
  async createAnimal(){return {root,update(){root.visible=true;},dispose(){},
   hasBakedWalking:()=>true,async installBakedRun(){await run;runInstalled=true;return true;}};}});
 try{
  roster.sync();
  assert.equal(await roster.waitInitialCenterRouteRig({...reference,x:5},controller.signal),null);
  const pending=roster.waitInitialCenterRouteRig(reference,controller.signal);
  const rejected=outcome==='ready'?null:assert.rejects(pending,{name:'AbortError'});
  void pending.then(()=>{done=true;},()=>{});
  await flush();
  assert.equal(done,false);assert.deepEqual([...priority],[root]);
  assert.equal(roster.nativeCropReference(),null);
  if(outcome==='cancelled')controller.abort();
  if(outcome==='removed'){state.raid.animals=[];roster.sync();}
  if(outcome==='changed'){state.raid.animals=[{...animal,x:5}];roster.sync();}
  if(outcome==='cancelled'||outcome==='removed')await rejected;
  finishRun();
  if(outcome==='ready'){
   const check=await pending;assert.equal(runInstalled,true);check();
   state.raid.animals=[{...animal,x:5}];roster.sync();
   assert.throws(check,{name:'AbortError'});
  }else await rejected;
  assert.deepEqual([...priority],[]);
 }finally{controller.abort();finishRun();roster.dispose();}
});

for(const loading of [true,false])test(`native animal preparation prioritizes only its ${loading?'loading':'queued'} rig and releases it on abort`,async()=>{
 const state={elapsed:10,biome:'sabana',structures:[],workers:[],spells:[],raid:{animals:[1,2].map(i=>({
  id:`animal-${i}`,species:'warthog',status:'walking',targetId:`plant-${i}`
 }))}},scene=new Scene(),roots=new Map(state.raid.animals.map(({id})=>[id,new Group()]));
 let finishCreation;
 const creation=new Promise(resolve=>{finishCreation=resolve;}),queued=[],priority=new Set();
 function admit(root,{signal}){
  queued.push(root);
  return new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
 }
 const roster=createWebGpuAnimalRoster({state,scene,residency:{},renderer:{},assetBank:{tick(){},dispose(){}},
  bakedWalkBank:{get:async()=>{}},bakedRunBank:{get:async()=>{}},
  pipelineAdmission:{prepare:admit,prioritizeNativeDependency(root,signal){
   assert.equal(signal.aborted,false);priority.add(root);return ()=>priority.delete(root);
  }},async createAnimal({actorId}){
   if(loading&&actorId==='animal-2')await creation;
   return {root:roots.get(actorId),dispose(){},update(){}};
  }});
 const controller=new AbortController();
 try{
  roster.sync();await flush();
  const root=roots.get('animal-2');
  assert.equal(queued.includes(root),!loading);
  const pending=roster.prepareAnimalCrop({reference:{actorId:2,kind:26,targetId:2}},{valid:()=>true},{signal:controller.signal});
  const rejected=assert.rejects(pending,{name:'AbortError'});
  finishCreation();await flush();
  assert.deepEqual([...priority],[root]);
  assert.equal(queued.includes(root),true);
  controller.abort();
  assert.equal(priority.size,0);
  assert.equal(queued.length,2);
  roster.dispose();await rejected;
 }finally{controller.abort();roster.dispose();}
});

for(const readyWithRig of [true,false])test(`sheltered nocturnal Walking uses ${readyWithRig?'the first hidden root ticket':'the ordinary late ticket'}`,async()=>{
 const animal={id:'animal-21',species:'lion',radius:raidFootprintRadius('lion'),status:'entering',targetId:'structure-2'},
  state={biome:'sabana',structures:[{kind:'center',id:'structure-2'}],workers:[],plants:[],spells:[],events:[],
  raid:{daytime:false,introCropLimit:4,animals:[animal]}};
 const root=new Group(),source=new Mesh(new BoxGeometry(),new MeshBasicMaterial()),walking=new Mesh(source.geometry,source.material);
 root.add(source,walking);
 const baked={meta:{species:'lion'}},admissions=[],errors=[];
 let finishBake,finishRig,finishAdmission,loads=0,lateInstalls=0;
 const bakeReady=new Promise(resolve=>{finishBake=resolve;});
 const rigReady=new Promise(resolve=>{finishRig=resolve;});
 const roster=createWebGpuAnimalRoster({scene:new Scene(),state,residency:{},assetBank:{tick(){},dispose(){}},
  bakedWalkBank:{get(species){assert.equal(species,'lion');loads++;return bakeReady;}},
  pipelineAdmission:{prepare(){throw Error('Expected the initial pipeline ticket');},prepareTicket(object,{include}){
   assert.equal(object,root);assert.equal(root.visible,false);admissions.push(include);
   return new Promise(resolve=>{finishAdmission=()=>resolve({valid:()=>true});});
  }},onError:error=>errors.push(error),async createAnimal({readInitialBakedWalk}){
   assert.equal(typeof readInitialBakedWalk,'function');
   await rigReady;
   const selected=readInitialBakedWalk();
   assert.equal(selected,readyWithRig?baked:null);
   return {root,update(){root.visible=true;},hasBakedWalking:()=>!!selected,admissionObjects:()=>selected?[source,walking]:[source],
    installBakedWalk(value){assert.equal(value,baked);lateInstalls++;return true;},dispose(){}};
  }});
 try{
  roster.sync();await flush();
  assert.equal(loads,1);assert.equal(roster.get(animal.id),null);assert.deepEqual(admissions,[]);
  if(readyWithRig){finishBake(baked);await flush();}
  finishRig();await flush();
  assert.deepEqual(admissions,[readyWithRig?[source,walking]:[source]]);assert.equal(roster.get(animal.id),null);
  finishAdmission();await flush();
  assert.equal(roster.get(animal.id).root,root);assert(root.visible);
  assert.equal(lateInstalls,0);
  if(!readyWithRig){finishBake(baked);await flush();}
  assert.equal(loads,readyWithRig?1:2);assert.equal(lateInstalls,readyWithRig?0:1);assert.deepEqual(errors,[]);
 }finally{roster.dispose();source.geometry.dispose();source.material.dispose();}
});

for(const target of ['center','crop'])for(const mode of ['ready','late','different pose','cancelled','unrequested',...(target==='crop'?['crop lost','crop moved']:[])])test(`only the current born ${target} route can include locomotion in its first rig ticket (${mode})`,async()=>{
 const animal={id:'animal-21',species:'warthog',radius:raidFootprintRadius('warthog'),status:'entering',targetId:target==='center'?'structure-2':'plant-3',hitsRemaining:1,x:4,z:7};
 const center={id:'structure-2',kind:'center',status:'intact',hp:600,maxHp:600,x:10,z:10};
 const plant={id:'plant-3',alive:true,x:12,z:14};
 const state={biome:'sabana',structures:[center],plants:target==='crop'?[plant]:[],workers:[],spells:[],elapsed:1,
  raid:{daytime:false,pressureFacts:{introductory:false},waves:[[{species:animal.species},{species:animal.species}]],animals:[animal,{...animal,id:'animal-22'}]}};
 const sourceRequest={kind:26,actorId:21,centerId:2,centerX:10,centerZ:10,x:4,z:7,phase:0,
  ...(target==='center'?{purpose:'center',targetId:2,targetX:10,targetZ:10}:{targetId:3,targetX:plant.x,targetZ:plant.z})};
 const abort=new AbortController(),readyWithRig=!['late','cancelled'].includes(mode),initial=['ready','late'].includes(mode);
 const root=new Group(),source=new Mesh(new BoxGeometry(),new MeshBasicMaterial()),walking=new Mesh(source.geometry,source.material),running=new Mesh(source.geometry,source.material);
 root.add(source,walking,running);
 const baked={meta:{species:'warthog'}},run={meta:{species:'warthog',clip:'Running'}},admissions=[],errors=[];
 let finishBake,finishRun,finishRig,finishAdmission,loads=0,runLoads=0,lateInstalls=0,lateRuns=0;
 const bakeReady=new Promise(resolve=>{finishBake=resolve;});
 const runReady=new Promise(resolve=>{finishRun=resolve;});
 const rigReady=new Promise(resolve=>{finishRig=resolve;});
 const roster=createWebGpuAnimalRoster({scene:new Scene(),state,residency:{},onlyActorId:animal.id,assetBank:{tick(){},dispose(){}},
  bakedWalkBank:{get(species){assert.equal(species,'warthog');loads++;return bakeReady;}},
  bakedRunBank:{get(species){assert.equal(species,'warthog');runLoads++;return runReady;}},
  pipelineAdmission:{prepare(){throw Error('Expected the initial pipeline ticket');},prepareTicket(object,{include}){
   assert.equal(object,root);assert.equal(root.visible,false);admissions.push(include);
   return new Promise(resolve=>{finishAdmission=()=>resolve({valid:()=>true});});
  }},onError:error=>errors.push(error),async createAnimal({loadInitialBakedLocomotion}){
   if(target==='center'||initial)assert.equal(typeof loadInitialBakedLocomotion,'function');
   await rigReady;
   const locomotion=await loadInitialBakedLocomotion?.(),selected=locomotion?.walk??null,selectedRun=locomotion?.run??null;
   assert.equal(selected,initial?baked:null);
   assert.equal(selectedRun,initial?run:null);
   return {root,update(){root.visible=true;},hasBakedWalking:()=>!!selected,bakedRunningMeshes:()=>selectedRun?[running]:[],
    admissionObjects:()=>selected?[source,walking,running]:[source],
    installBakedWalk(value){assert.equal(value,baked);lateInstalls++;return true;},
    installBakedRun(value){assert.equal(value,run);lateRuns++;return true;},dispose(){}};
  }});
 try{
  const release=mode==='unrequested'?null:roster.initialCropRouteRig({...sourceRequest,x:mode==='different pose'?5:4},abort.signal);
  assert.equal(typeof release,mode==='unrequested'?'object':'function');
  roster.sync();
  await flush();
  const started=target==='center'||initial||mode==='cancelled'||mode.startsWith('crop ')?1:0;
  assert.equal(loads,started);assert.equal(runLoads,started);assert.equal(roster.get(animal.id),null);assert.deepEqual(admissions,[]);
  if(readyWithRig){finishBake(baked);finishRun(run);await flush();}
  if(mode==='crop lost')plant.alive=false;
  if(mode==='crop moved')plant.x+=1;
  finishRig();await flush();
  if(!readyWithRig){
   assert.deepEqual(admissions,[]);
   if(mode==='cancelled')abort.abort();else{finishBake(baked);finishRun(run);}
   await flush();
  }
  assert.deepEqual(admissions,[initial?[source,walking,running]:[source]]);assert.equal(roster.get(animal.id),null);
  finishAdmission();await flush();
  assert.equal(roster.get(animal.id).root,root);assert(root.visible);
  if(mode==='cancelled'){finishBake(baked);finishRun(run);await flush();}
  assert.equal(loads,initial?1:started+1);assert.equal(lateInstalls,initial?0:1);assert.deepEqual(errors,[]);
  assert.equal(runLoads,initial?1:started+1);assert.equal(lateRuns,initial?0:1);
  release?.();
 }finally{abort.abort();roster.dispose();source.geometry.dispose();source.material.dispose();}
});

test('a demanded attack clip survives strike rollover and stays reusable after the actor stops attacking',async()=>{
 for(const nextStatus of ['attacking','walking']){
  const animal={id:'a',species:'hyena',status:'attacking',animation:'Weapon_Combo',attackId:'first'},state={raid:{animals:[animal]}},installed=new Set(),root=new Group();let finish,attempts=0,loads=0;
  const roster=createWebGpuAnimalRoster({scene:new Scene(),residency:{},state,assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedAttackBank:{get:async(_species,clip)=>{loads++;return {meta:{clip}};}},createAnimal:()=>({root,update(){},isPhysical:()=>false,installBakedAttack(bake,{isCurrent}){attempts++;return new Promise((resolve,reject)=>{finish=()=>{if(!isCurrent())reject(new DOMException('Admission obsolete','AbortError'));else{installed.add(bake.meta.clip);resolve(true);}};});},dispose(){}})});
  try{roster.sync();await flush();await flush();assert.equal(attempts,1);animal.attackId='second';animal.status=nextStatus;roster.sync();finish();await flush();await flush();assert.equal(attempts,1,'a new strike must not recreate the same clip preparation');assert.equal(installed.has('Weapon_Combo'),true);
   animal.status='attacking';animal.attackId='third';roster.sync();await flush();assert.equal(attempts,1);assert.equal(loads,1);
  }finally{roster.dispose();}
 }
});

test('reusable attack preparation still rejects physical ownership changes and removed actors',async()=>{
 for(const change of ['physical','remove']){
  const animal={id:'a',species:'hyena',status:'attacking',animation:'Weapon_Combo',attackId:'first'},state={raid:{animals:[animal]}};let finish,physical=false,installed=0,attempts=0;
  const roster=createWebGpuAnimalRoster({scene:new Scene(),residency:{},state,assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedAttackBank:{get:async()=>({})},createAnimal:()=>({root:new Group(),update(){},isPhysical:()=>physical,installBakedAttack(_bake,{isCurrent}){attempts++;return new Promise((resolve,reject)=>{finish=()=>{if(!isCurrent())reject(new DOMException('Admission invalid','AbortError'));else{installed++;resolve(true);}};});},dispose(){}})});
  try{roster.sync();await flush();await flush();assert.equal(attempts,1);if(change==='physical')physical=true;else{state.raid.animals=[];roster.sync();}finish();await flush();await flush();assert.equal(installed,0,change);assert.equal(attempts,1,change);}finally{roster.dispose();}
 }
});
test('one-tick waiting-to-walking keeps the baked waiting phase until the confirmed boundary',async()=>{
 let now=0,phaseSource;const scene=new Scene(),animal={id:'a',species:'warthog',status:'waiting',path:null,x:0,z:0,heading:0,attackRemaining:0},state={elapsed:5,raid:{animals:[animal]},tasks:[]},clock=createConfirmedHistoricalClock({initialElapsed:5,now:()=>now}),source=new MeshBasicNodeMaterial(),geometry=new BoxGeometry(),root=new Group();root.position.set(0,2,0);root.add(new Mesh(geometry,source));scene.add(root);
 const roster=createWebGpuAnimalRoster({scene,state,residency:{},renderer:{backend:{isWebGPUBackend:true},library:{fromMaterial:material=>material.clone()}},assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get:async()=>({})},experimentalHistoricalMotion:{actorId:'a',clock},createAnimal:options=>(phaseSource=options.phaseSource,{root,update(){root.visible=true;},isBakedWalking:()=>true,isBakedRunning:()=>false,isPhysical:()=>false,installBakedWalk:async()=>false,dispose(){root.removeFromParent();}})});
 try{roster.sync();await flush();await flush();const end=5.02,next={...animal,status:'walking',path:[{x:1,z:0}],x:.07,motionPhase:.02},path={actorId:'a',startStatus:'waiting',endStatus:'walking',continuous:true,timed:true,start:{at:5,x:0,z:0},end:{at:end,x:.07,z:0},segments:[{at:end,t0:5,t1:end,x0:0,z0:0,x1:.07,z1:0}]},preview={sequence:1,start:5,end,safeForAutonomousPlayback:true,reasons:[],clockSegments:{version:1,start:5,end,startPauses:[],endPauses:[],complete:true,segments:[{start:5,end,realDuration:.02,rate:1}]},trace:{actors:[path],actorTickStates:{complete:true,actors:[{actorId:'a',samples:[actorTickState(animal,5),actorTickState(next,end)]}]}},certificates:{actorId:'a',sequence:1,animationSynchronized:true,otherActorsSynchronized:true,effectsSynchronized:true,continuousCollision:true,inputSynchronized:true}},support={sequence:1,valid:()=>true,actors:[{actorId:'a',startHeight:2,endHeight:2,segments:[{...path.segments[0],y0:2,y1:2}]}]};clock.begin(preview);assert.equal(roster.startHistoricalMotion(preview,support),true);now=10;clock.advance();assert.equal(phaseSource.sample(),0);assert.equal(animal.status,'waiting');assert.equal(roster.historicalMotionCurrent(preview),true);now=20;clock.advance();roster.finishHistoricalMotion(preview,{deferHandoff:true});assert.equal(phaseSource.sample(),0,'phase remains owned until the boundary commits');assert.equal(roster.prepareHistoricalMotion(preview,support).reason,'roster-busy');assert.throws(()=>roster.historicalBoundaryCommitted({...preview}),/handoff mismatch/);assert.equal(phaseSource.sample(),0,'failed handoff does not release the phase');roster.historicalBoundaryCommitted(preview);assert.throws(()=>phaseSource.sample(),/unavailable/);assert.equal(animal.status,'waiting');}finally{roster.dispose();clock.dispose();geometry.dispose();source.dispose();}
});
test('frames update only animals with an active visual reconciliation',async()=>{
 const animals=Array.from({length:12},(_,i)=>({id:String(i),species:'hyena',status:'walking',x:i,z:0})),state={elapsed:0,raid:{animals}},actors=new Map(),roster=createWebGpuAnimalRoster({scene:{},residency:{get:()=>null},state,assetBank:{tick(){},dispose(){}},createAnimal:({actorId})=>{const actor={updates:0,checks:0,reconciling:false,update(){this.updates++;},isReconciling(){this.checks++;return this.reconciling;},dispose(){}};actors.set(actorId,actor);return actor;}});
 try{roster.sync();await flush();await flush();for(const actor of actors.values()){actor.updates=0;actor.checks=0;}for(let i=0;i<4;i++)roster.tick(i);assert.ok([...actors.values()].every(actor=>actor.updates===0&&actor.checks===0));const active=actors.get('3');active.reconciling=true;roster.get('3').update();assert.equal(active.updates,1);assert.equal(roster.beginImpact({kind:'castAttack',id:'impact',targetId:'3'}),true);roster.tick(5);assert.equal(active.updates,2);assert.ok([...actors].filter(([id])=>id!=='3').every(([,actor])=>actor.updates===0&&actor.checks===0));roster.resolveImpact('impact',false);assert.equal(active.updates,3);active.reconciling=false;roster.tick(6);assert.equal(active.updates,4);const checks=active.checks;roster.tick(7);assert.equal(active.updates,4);assert.equal(active.checks,checks);state.raid.animals=state.raid.animals.filter(a=>a.id!=='3');roster.sync();roster.tick(8);assert.equal(roster.get('3'),null);}finally{roster.dispose();}
});
test('confirmed uninterrupted attack installs its GPU phase and rejects changed identity',async()=>{
 let now=0,phaseSource,finishWalk,walkInstalls=0,attackingReady=true;const scene=new Scene(),animal={id:'a',species:'hyena',status:'attacking',animation:'Weapon_Combo',attackId:'strike',attackDuration:2,attackRemaining:1.5,x:0,z:0,heading:0},state={elapsed:5,raid:{animals:[animal]}},clock=createConfirmedHistoricalClock({initialElapsed:5,now:()=>now}),source=new MeshBasicNodeMaterial(),geometry=new BoxGeometry(),root=new Group(),mesh=new Mesh(geometry,source);root.position.set(0,2,0);root.add(mesh);scene.add(root);
 const roster=createWebGpuAnimalRoster({scene,state,residency:{},renderer:{backend:{isWebGPUBackend:true},library:{fromMaterial:m=>m.clone()}},assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get:()=>new Promise(resolve=>{finishWalk=resolve;})},experimentalHistoricalMotion:{actorId:'a',clock},createAnimal:options=>(phaseSource=options.phaseSource,{root,update(){root.visible=true;},isBakedWalking:()=>false,isBakedAttacking:()=>attackingReady,bakedAttackClip:()=>animal.animation,isPhysical:()=>false,installBakedWalk:async()=>{walkInstalls++;return true;},dispose(){root.removeFromParent();}})});
 try{roster.sync();await flush();await flush();const path={actorId:'a',startStatus:'attacking',endStatus:'attacking',continuous:true,timed:true,start:{at:5,x:0,z:0},end:{at:5.1,x:0,z:0},segments:[{t0:5,t1:5.1,x0:0,z0:0,x1:0,z1:0}]},samples=[actorTickState(animal,5),actorTickState({...animal,attackRemaining:1.4},5.1)],preview={sequence:1,safeForAutonomousPlayback:true,reasons:[],start:5,end:5.1,clockSegments:{version:1,start:5,end:5.1,startPauses:[],endPauses:[],complete:true,segments:[{start:5,end:5.1,realDuration:.1,rate:1}]},trace:{actors:[path],actorTickStates:{complete:true,actors:[{actorId:'a',samples}]}},certificates:{actorId:'a',sequence:1,animationSynchronized:true,otherActorsSynchronized:true,effectsSynchronized:true,continuousCollision:true,inputSynchronized:true}},support={sequence:1,valid:()=>true,actors:[{actorId:'a',startHeight:2,endHeight:2,segments:[{...path.segments[0],y0:2,y1:2}]}]};clock.begin(preview);attackingReady=false;assert.equal(roster.startHistoricalMotion(preview,support),false);attackingReady=true;assert.equal(roster.startHistoricalMotion(preview,support),true);assert.ok(phaseSource.status().installed);finishWalk({meta:{species:"hyena"}});await flush();assert.equal(walkInstalls,0);assert.equal(roster.historicalMotionCurrent(preview),true);now=50;clock.advance();assert.ok(phaseSource.sample()>.5);clock.suspend();const held=phaseSource.sample();now=1000;clock.advance();assert.equal(phaseSource.sample(),held);clock.resume();now=1010;clock.advance();assert.ok(phaseSource.sample()>held);animal.attackId='other';assert.equal(roster.historicalMotionCurrent(preview),false);const abortedPhase=phaseSource.sample();roster.abortHistoricalMotion();now=1030;clock.advance();assert.equal(phaseSource.sample(),abortedPhase,'aborted animation stays at its displayed phase even if the clock changes');roster.cancelHistoricalMotion();assert.equal(phaseSource.status().installed,null,'cancel releases the retained phase');await flush();await flush();assert.equal(walkInstalls,1);roster.dispose();assert.equal(phaseSource.status().closed,true,'roster disposal releases the retained phase');}finally{roster.dispose();clock.dispose();geometry.dispose();source.dispose();}
});
test('attack clip preparation is retained across confirmed action changes',async()=>{
 const animal={id:'a',species:'hyena',status:'attacking',animation:'Weapon_Combo',attackId:'first'},state={raid:{animals:[animal]}},loads=[],installs=[];let finish;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedAttackBank:{get(species,clip){loads.push([species,clip]);return new Promise(resolve=>{finish=resolve;});}},createAnimal:()=>({root:new Group(),update(){},installBakedAttack:async(_bake,{isCurrent})=>{installs.push(isCurrent());return true;},dispose(){}})});
 try{roster.sync();await flush();await flush();assert.deepEqual(loads,[['hyena','Weapon_Combo']]);animal.status='walking';roster.sync();finish({});await flush();assert.deepEqual(installs,[true]);animal.status='attacking';animal.attackId='second';roster.sync();await flush();assert.deepEqual(installs,[true]);roster.sync();await flush();assert.equal(loads.length,1);}finally{roster.dispose();}
});
test('production provisional fall bank is shared and does not enable geometric support',async()=>{
 const animals=['a','b'].map(id=>({id,species:'hyena',status:'walking',x:0,z:0,radius:.7})),state={elapsed:1,raid:{animals}},before=structuredClone(state),created=[],bank=new Map([['hyena:front',{}]]);let loads=0,finish;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{get:()=>null},state,assetBank:{tick(){},dispose(){}},provisionalBakedFall:true,loadProvisionalFalls:()=>{loads++;return new Promise(resolve=>{finish=resolve;});},createAnimal:options=>{created.push(options);return {update(){},dispose(){}};}});
 try{roster.sync();await flush();assert.equal(loads,0);assert.equal(created.length,2);for(const options of created){assert.equal(options.experimentalPoseReconciliation,false);assert.equal(options.reconcileImpactPose,true);assert.equal(options.getFalls(),null);}assert.equal(roster.beginImpact({kind:'castAttack',id:'one',targetId:'a'}),true);assert.equal(roster.beginImpact({kind:'castAttack',id:'two',targetId:'b'}),true);await flush();assert.equal(loads,1);finish(bank);await flush();for(const options of created)assert.equal(options.getFalls(),bank);assert.equal(roster.status().fallsReady,true);assert.deepEqual(state,before);}
 finally{roster.dispose();}
});
test('selecting Attack requests the shared fall bank without delaying an impact',async()=>{
 const animal={id:'a',species:'hyena',status:'walking',x:0,z:0,radius:.7},state={elapsed:1,raid:{animals:[animal]}},before=structuredClone(state);let loads=0,finish;const roster=createWebGpuAnimalRoster({scene:{},residency:{get:()=>null},state,assetBank:{tick(){},dispose(){}},provisionalBakedFall:true,loadProvisionalFalls:()=>{loads++;return new Promise(resolve=>{finish=resolve;});},createAnimal:()=>({update(){},dispose(){}})});
 try{roster.sync();await flush();assert.equal(roster.prepareProvisionalFalls(),true);assert.equal(roster.prepareProvisionalFalls(),true);assert.equal(roster.beginImpact({kind:'castAttack',id:'immediate',targetId:'a'}),true);await flush();assert.equal(loads,1);assert.equal(roster.status().fallsReady,false);finish(new Map());await flush();assert.equal(roster.status().fallsReady,true);assert.deepEqual(state,before);}finally{roster.dispose();}assert.equal(roster.prepareProvisionalFalls(),false);
});
test('a late provisional fall bank cannot publish after roster disposal',async()=>{
 let finish;const animal={id:'a',species:'hyena',status:'walking',x:0,z:0,radius:.7},roster=createWebGpuAnimalRoster({scene:{},residency:{get:()=>null},state:{elapsed:1,raid:{animals:[animal]}},assetBank:{tick(){},dispose(){}},provisionalBakedFall:true,loadProvisionalFalls:()=>new Promise(resolve=>{finish=resolve;}),createAnimal:()=>({update(){},dispose(){}})});roster.sync();await flush();assert.equal(roster.beginImpact({kind:'castAttack',id:'one',targetId:'a'}),true);await flush();roster.dispose();finish(new Map());await flush();assert.equal(roster.status().fallsReady,false);
});
test('a failed fall bank retries on a later attack without changing authority',async()=>{
 const animals=['a','b'].map(id=>({id,species:'hyena',status:'walking',x:0,z:0,radius:.7})),state={elapsed:1,raid:{animals}},before=structuredClone(state);let attempts=0;const roster=createWebGpuAnimalRoster({scene:{},residency:{get:()=>null},state,assetBank:{tick(){},dispose(){}},provisionalBakedFall:true,loadProvisionalFalls:async()=>{if(++attempts===1)throw Error('unavailable');return new Map();},createAnimal:()=>({update(){},dispose(){}})});
 try{roster.sync();await flush();assert.equal(roster.beginImpact({kind:'castAttack',id:'one',targetId:'a'}),true);await flush();assert.equal(roster.status().fallLoadError,'unavailable');assert.equal(roster.beginImpact({kind:'castAttack',id:'two',targetId:'b'}),true);await flush();assert.equal(attempts,2);assert.equal(roster.status().fallsReady,true);assert.equal(roster.status().fallLoadError,null);assert.deepEqual(state,before);}finally{roster.dispose();}
});
test('deferred provisional impact retains its original gesture start time',async()=>{
 const animal={id:'a',species:'hyena',status:'walking',x:2,z:3,radius:.7},state={elapsed:10,raid:{animals:[animal]}};let sample;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{get:()=>null},state,assetBank:{tick(){},dispose(){}},createAnimal:options=>{sample=options.getProvisional;return {update(){},dispose(){}};}});
 try{roster.sync();await flush();const startedAt=performance.now()-1000;assert.equal(roster.beginImpact({kind:'castAttack',id:'deferred',targetId:'a',selection:{origin:{x:0,y:1,z:0},contact:{x:2,y:1,z:3}}},{startedAt}),true);assert.ok(sample(animal,state.elapsed)?.elapsed>.9);}
 finally{roster.dispose();}
});
test('stationary and gone animals participate without requiring walking rigs',async()=>{
 const scene=new Scene(),clock=createConfirmedHistoricalClock({initialElapsed:5}),geometry=new BoxGeometry(),material=new MeshBasicNodeMaterial(),waiting={id:'waiting',species:'hyena',status:'waiting',x:2,z:0,motionPhase:0,heading:0},gone={id:'gone',species:'lion',status:'gone',x:100,z:0,heading:0},state={elapsed:5,raid:{animals:[waiting,gone]}},root=new Group();root.position.set(2,2,0);root.add(new Mesh(geometry,material));scene.add(root);
 const roster=createWebGpuAnimalRoster({scene,state,residency:{},renderer:{backend:{isWebGPUBackend:true}},assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get:async()=>({meta:{species:'hyena'}})},experimentalHistoricalMotion:{actorIds:['waiting','gone'],clock},createAnimal:()=>({root,update(){root.visible=true;},isBakedWalking:()=>false,isPhysical:()=>false,dispose(){root.removeFromParent();}})});
 const paths=[waiting,gone].map(actor=>({actorId:actor.id,start:{at:5,x:actor.x,z:actor.z},end:{at:5.1,x:actor.x,z:actor.z},startStatus:actor.status,endStatus:actor.status,continuous:true,timed:true,segments:[]})),preview={sequence:1,safeForAutonomousPlayback:true,start:5,end:5.1,clockSegments:{start:5,end:5.1,complete:true,segments:[{realDuration:.1}]},trace:{actors:paths,actorTickStates:{complete:true,actors:[waiting,gone].map(actor=>({actorId:actor.id,samples:[actorTickState(actor,5),actorTickState(actor,5.1)]}))}},certificates:{actorIds:['waiting','gone'],sequence:1,animationSynchronized:true,otherActorsSynchronized:true,effectsSynchronized:true,continuousCollision:true,inputSynchronized:true}},support={sequence:1,valid:()=>true,actors:[{actorId:'waiting',startHeight:2,endHeight:2,segments:[{t0:5,t1:5.1,x0:2,z0:0,x1:2,z1:0,y0:2,y1:2}]}]};
 try{roster.sync();await flush();await flush();assert.equal(roster.status().ready,1);assert.equal(roster.get('gone'),null);roster.setPoses(new Map([['waiting',{actorId:'waiting',active:true,visualTransition:'recovery-exit'}]]));assert.equal(roster.prepareHistoricalMotion(preview,support).ok,false);roster.setPoses(new Map());assert.equal(roster.startHistoricalMotion(preview,support),true);assert.equal(roster.historicalMotionCurrent(preview),true);waiting.path=[{x:2,z:5}];assert.equal(roster.historicalMotionCurrent(preview),false);roster.cancelHistoricalMotion();delete waiting.path;preview.trace.actorTickStates.actors[0].samples[1].falling=true;assert.equal(roster.prepareHistoricalMotion(preview,support).ok,false);}
 finally{roster.dispose();clock.dispose();geometry.dispose();material.dispose();}
});
test('a failed impact start rolls back the provisional guardian gesture',()=>{
 const calls=[],guardian={begin:()=>{calls.push('begin');return true;},resolve:(id,accepted)=>calls.push([id,accepted])},roster={canBeginImpact:()=>true,beginImpact:()=>false};
 assert.equal(beginWebGpuGuardianImpact(guardian,roster,{id:'attack'}),false);assert.deepEqual(calls,['begin',['attack',false]]);
});
test('guardian gesture is not started for a physically down or pending visual target',async()=>{
 const animal={id:'a',species:'hyena',status:'walking',x:2,z:3,radius:.7},state={elapsed:10,raid:{animals:[animal]}},calls=[],roster=createWebGpuAnimalRoster({scene:{},residency:{get:()=>null},state,assetBank:{tick(){},dispose(){}},createAnimal:()=>({update(){},dispose(){}})}),guardian={begin(command){calls.push(['begin',command.id]);return true;},resolve(id,accepted){calls.push(['resolve',id,accepted]);}};
 const command={kind:'castAttack',id:'one',targetId:'a',selection:{origin:{x:0,y:1,z:0},contact:{x:2,y:1,z:3}}};
 try{roster.sync();await flush();roster.setPoses(new Map([['a',{actorId:'a',active:true}]]));assert.equal(beginWebGpuGuardianImpact(guardian,roster,command),false);assert.deepEqual(calls,[]);
  roster.setPoses(new Map());assert.equal(beginWebGpuGuardianImpact(guardian,roster,command),true);assert.equal(beginWebGpuGuardianImpact(guardian,roster,{...command,id:'two'}),false);assert.deepEqual(calls,[['begin','one']]);
  roster.resolveImpact('one',false);roster.setPoses(new Map([['a',{actorId:'a',active:true,visualTransition:'recovery-exit'}]]));assert.equal(beginWebGpuGuardianImpact(guardian,roster,{...command,id:'three'}),true);assert.deepEqual(calls,[['begin','one'],['begin','three']]);
 }finally{roster.dispose();}
});
test('multiple historical rigs start and invalidate together without modifying shared material',async()=>{
 const scene=new Scene(),state={elapsed:5,raid:{animals:['a','b'].map((id,i)=>({id,species:'hyena',status:'walking',motionPhase:0,x:i*3,z:0}))}},clock=createConfirmedHistoricalClock({initialElapsed:5}),source=new MeshBasicNodeMaterial(),geometry=new BoxGeometry(),roots=new Map(),renderer={backend:{isWebGPUBackend:true},library:{fromMaterial:material=>material.clone()}},bank={tick(){},dispose(){}};
 const roster=createWebGpuAnimalRoster({scene,residency:{},state,renderer,assetBank:bank,pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get:async()=>({meta:{species:'hyena'}})},experimentalHistoricalMotion:{actorIds:['a','b'],clock},createAnimal:({actorId})=>{const root=new Group();root.position.set(actorId==='a'?0:3,2,0);root.add(new Mesh(geometry,source));scene.add(root);roots.set(actorId,root);return {root,update(){root.visible=true;},isBakedWalking:()=>true,isPhysical:()=>false,installBakedWalk:async()=>false,dispose(){root.removeFromParent();}};}});
 try{roster.sync();await flush();await flush();assert.equal(roster.status().ready,2);assert.equal(source.positionNode,null);for(const root of roots.values())assert.notEqual(root.children[0].material,source);
  const paths=['a','b'].map((actorId,i)=>({actorId,startStatus:'walking',endStatus:'walking',continuous:true,timed:true,start:{at:5,x:i*3,z:0},end:{at:6,x:i*3+1,z:0},segments:[{t0:5,t1:6,x0:i*3,z0:0,x1:i*3+1,z1:0}]}));
  const support={sequence:1,valid:()=>true,actors:paths.map(path=>({actorId:path.actorId,startHeight:2,endHeight:2,segments:path.segments.map(segment=>({...segment,y0:2,y1:2}))}))};
  const preview={sequence:1,safeForAutonomousPlayback:true,start:5,end:6,trace:{actors:paths,actorTickStates:{complete:true,actors:paths.map(({actorId})=>({actorId,samples:[{...actorTickState(state.raid.animals.find(a=>a.id===actorId),5),yaw:0},{...actorTickState({...state.raid.animals.find(a=>a.id===actorId),x:state.raid.animals.find(a=>a.id===actorId).x+1,motionPhase:1},6),yaw:0}]}))}},certificates:{actorIds:['a','b'],sequence:1,animationSynchronized:true,otherActorsSynchronized:true,effectsSynchronized:true,continuousCollision:true,inputSynchronized:true}};
  assert.equal(roster.startHistoricalMotion(preview,{...support,actors:support.actors.slice(0,1)}),false);
  const bad=structuredClone(support.actors);bad[1].segments[0].y1=99;assert.equal(roster.startHistoricalMotion(preview,{...support,actors:bad}),false);assert.deepEqual(roots.get('a').position.toArray(),[0,2,0]);assert.deepEqual(roots.get('b').position.toArray(),[3,2,0]);
  preview.sequence=2;preview.certificates.sequence=2;support.sequence=2;assert.equal(roster.startHistoricalMotion(preview,support),true);assert.throws(()=>roster.setHistoricalActors(['a']),/busy/);assert.equal(roster.historicalMotionCurrent(preview),true);roots.get('b').visible=false;assert.equal(roster.historicalMotionCurrent(preview),false);roster.abortHistoricalMotion();roster.setHistoricalActors(['a','c']);state.raid.animals=[state.raid.animals[0],{id:'c',species:'hyena',status:'walking',motionPhase:0,x:3,z:0}];roster.sync();await flush();await flush();assert.equal(roster.get('b'),null);assert.ok(roster.get('c'));assert.notEqual(roots.get('c').children[0].material,source);assert.throws(()=>roster.setHistoricalActors(['a','a']),/selection/);
 }finally{roster.dispose();clock.dispose();geometry.dispose();source.dispose();}
});
test('selected real roster binding requires every historical certificate and retains fallback',async()=>{
 let finishWalk,walkReady=false;const scene=new Scene(),animal={id:'a',species:'hyena',status:'walking',motionPhase:0,x:0,z:0},state={elapsed:5,raid:{animals:[animal]}},clock=createConfirmedHistoricalClock({initialElapsed:5}),source=new MeshBasicNodeMaterial(),mesh=new Mesh(new BoxGeometry(),source),unrelated=new Mesh(mesh.geometry,source),root=new Group();root.position.set(0,2,0);root.add(mesh);scene.add(root,unrelated);const bank={tick(){},dispose(){}},renderer={backend:{isWebGPUBackend:true},library:{fromMaterial:material=>material.clone()}},roster=createWebGpuAnimalRoster({scene,residency:{},state,renderer,assetBank:bank,pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get:()=>new Promise(resolve=>{finishWalk=resolve;})},experimentalHistoricalMotion:{actorId:'a',clock},createAnimal:()=>({root,update(){root.visible=true;},isBakedWalking:()=>walkReady,isBakedAttacking:()=>!walkReady,isPhysical:()=>false,installBakedWalk:async()=>false,dispose(){root.removeFromParent();}})});
 try{roster.sync();await flush();await flush();assert.equal(roster.status().ready,1);assert.notEqual(mesh.material,source);assert.equal(unrelated.material,source);assert.equal(source.positionNode,null);assert.ok(mesh.material.positionNode);const path={actorId:'a',startStatus:'walking',endStatus:'walking',continuous:true,timed:true,start:{at:5,x:0,z:0},end:{at:6,x:1,z:0},segments:[{t0:5,t1:6,x0:0,z0:0,x1:1,z1:0}]},preview={sequence:1,safeForAutonomousPlayback:true,start:5,end:6,trace:{actors:[path],actorTickStates:{complete:true,actors:[{actorId:path.actorId,samples:[{...actorTickState(animal,5),yaw:0},{...actorTickState({...animal,x:1,motionPhase:1},6),yaw:0}]}]}}},support={sequence:1,valid:()=>true,actors:[{actorId:'a',startHeight:2,endHeight:3,segments:[{...path.segments[0],y0:2,y1:3}]}]};assert.equal(roster.startHistoricalMotion(preview,support),false);preview.certificates={actorId:'a',sequence:1,animationSynchronized:true,otherActorsSynchronized:true,effectsSynchronized:true,continuousCollision:true,inputSynchronized:true};assert.equal(roster.startHistoricalMotion(preview,support),false);walkReady=true;finishWalk({meta:{species:'hyena'}});await flush();await flush();assert.equal(roster.startHistoricalMotion(preview,support),true);assert.equal(roster.historicalMotionCurrent(preview),true);assert.deepEqual(root.position.toArray(),[0,2,0]);roster.finishHistoricalMotion(preview);assert.equal(roster.historicalMotionCurrent(preview),false);
 }finally{roster.dispose();clock.dispose();mesh.geometry.dispose();source.dispose();}
});
test('historical animal appears before a delayed bake and cannot install it after removal',async()=>{
 const scene=new Scene(),state={raid:{animals:[{id:'a',species:'hyena',status:'walking'}]}},clock=createConfirmedHistoricalClock({initialElapsed:5}),pending={},bank={tick(){},dispose(){}},root=new Group(),geometry=new BoxGeometry(),material=new MeshBasicNodeMaterial();let installs=0,disposed=0;root.add(new Mesh(geometry,material));scene.add(root);
 const roster=createWebGpuAnimalRoster({scene,residency:{},state,renderer:{backend:{isWebGPUBackend:true},library:{fromMaterial:m=>m.clone()}},assetBank:bank,pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get:()=>new Promise(resolve=>pending.resolve=resolve)},experimentalHistoricalMotion:{actorIds:['a'],clock},createAnimal:async()=>({root,update(){root.visible=true;},isPhysical:()=>false,installBakedWalk(){installs++;return true;},dispose(){disposed++;root.removeFromParent();}})});
 try{roster.sync();await flush();await flush();assert.equal(roster.status().ready,1);assert.ok(roster.get('a'));assert.equal(typeof pending.resolve,'function');roster.setHistoricalActors([]);state.raid.animals=[];roster.sync();pending.resolve({meta:{species:'hyena'}});await flush();await flush();assert.equal(installs,0);assert.equal(disposed,1);assert.equal(roster.status().count,0);}finally{roster.dispose();clock.dispose();geometry.dispose();material.dispose();}
});
test('single-species walking requests only hyena and keeps CPU actors after a failed bake',async()=>{
 const state={raid:{animals:[{id:'h',species:'hyena',status:'walking'},{id:'l',species:'lion',status:'walking'}]}},calls=[],errors=[],bank={tick(){},dispose(){}},roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:bank,bakedWalkSpecies:'hyena',bakedWalkBank:{get(species){calls.push(species);return Promise.reject(Error('unavailable'));}},pipelineAdmission:{prepare:async()=>{}},onBakedWalkError:(species,error)=>errors.push([species,error.message]),createAnimal:()=>({root:new Group(),update(){this.root.visible=true;},dispose(){}})});
 try{roster.sync();await flush();await flush();assert.deepEqual(calls,['hyena']);assert.deepEqual(errors,[['hyena','unavailable']]);assert.equal(roster.status().ready,2);assert.equal(roster.get('h').root.visible,true);assert.equal(roster.get('l').root.visible,true);}finally{roster.dispose();}
});
test('all-species walking requests each confirmed species and preserves CPU fallback on failure',async()=>{
 const species=['buffalo','hyena','lion','rhino','warthog'],state={raid:{animals:species.map((name,index)=>({id:`a${index}`,species:name,status:'walking'}))}},calls=[],errors=[],bank={tick(){},dispose(){}},roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:bank,bakedWalkBank:{get(name){calls.push(name);return Promise.reject(Error('unavailable'));}},pipelineAdmission:{prepare:async()=>{}},onBakedWalkError:(name,error)=>errors.push([name,error.message]),createAnimal:()=>({root:new Group(),update(){this.root.visible=true;},dispose(){}})});
 try{roster.sync();await flush();await flush();assert.deepEqual(calls,species);assert.deepEqual(errors,species.map(name=>[name,'unavailable']));assert.equal(roster.status().ready,5);for(let index=0;index<species.length;index++)assert.equal(roster.get(`a${index}`).root.visible,true);}finally{roster.dispose();}
});
test('animal baked walking can retry on a confirmed status change before its timer and keeps its rig',async()=>{
 const entity={id:'a',species:'hyena',status:'walking'},state={raid:{animals:[entity]}},bank={tick(){},dispose(){}},errors=[];let requests=0,installed=0,created=0;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:bank,pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get(){if(++requests===1)return Promise.reject(Error('temporary'));return Promise.resolve({meta:{species:'hyena'}});}},onBakedWalkError:(_,error)=>errors.push(error.message),createAnimal:()=>{created++;return {root:new Group(),update(){this.root.visible=true;},async installBakedWalk(){installed++;return true;},dispose(){}};}});
 try{roster.sync();await flush();await flush();assert.deepEqual(errors,['temporary']);assert.equal(requests,1);for(let i=0;i<10;i++)roster.sync();await flush();assert.equal(requests,1);entity.status='waiting';roster.sync();await flush();await flush();assert.equal(requests,2);assert.equal(installed,1);assert.equal(created,1);entity.status='walking';roster.sync();await flush();assert.equal(requests,2);}finally{roster.dispose();}
});
test('a transient walking download is retried without a new publication',async()=>{
 const entity={id:'a',species:'hyena',status:'walking'},state={raid:{animals:[entity]}},bank={tick(){},dispose(){}};let requests=0,installed=0,created=0;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:bank,walkRetryDelay:5,pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get(){if(++requests===1)return Promise.reject(Error('temporary'));return Promise.resolve({meta:{species:'hyena'}});}},createAnimal:()=>{created++;return {root:new Group(),update(){this.root.visible=true;},async installBakedWalk(){installed++;return true;},dispose(){}};}});
 try{roster.sync();await flush();await flush();assert.equal(requests,1);await new Promise(resolve=>setTimeout(resolve,35));await flush();assert.equal(requests,2);assert.equal(installed,1);assert.equal(created,1);}finally{roster.dispose();}
});
test('walking download retries are bounded and cancelled on removal',async t=>{
 let time=0;
 t.mock.method(performance,'now',()=>time);
 t.mock.timers.enable({apis:['setTimeout']});
 const animals=[{id:'a',species:'hyena',status:'walking'},{id:'b',species:'lion',status:'walking'}],state={raid:{animals}},calls=[],bank={tick(){},dispose(){}};
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:bank,walkRetryDelay:5,pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get(species){calls.push(species);return Promise.reject(Error('unavailable'));}},createAnimal:()=>({root:new Group(),update(){this.root.visible=true;},dispose(){}})});
 try{
  roster.sync();await flush();
  assert.deepEqual(calls,['hyena','lion']);
  animals.pop();roster.sync();
  for(const delay of [5,10,20,100]){
   time+=delay;
   t.mock.timers.tick(delay);
   await flush();
  }
  assert.deepEqual(calls,['hyena','lion','hyena','hyena','hyena']);
  assert.equal(roster.get('b'),null);
  assert.equal(roster.get('a').root.visible,true);
 }finally{roster.dispose();}
});
test('a status change during a failed animal bake is retained for one retry',async()=>{
 const entity={id:'a',species:'hyena',status:'walking'},state={raid:{animals:[entity]}},bank={tick(){},dispose(){}};let fail,requests=0,installs=0;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:bank,pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get(){if(++requests===1)return new Promise((_,reject)=>{fail=reject;});return Promise.resolve({meta:{species:'hyena'}});}},createAnimal:()=>({root:new Group(),update(){this.root.visible=true;},async installBakedWalk(){installs++;return true;},dispose(){}})});
 try{roster.sync();await flush();await flush();entity.status='waiting';roster.sync();fail(Error('temporary'));await flush();await flush();assert.equal(requests,2);assert.equal(installs,1);}finally{roster.dispose();}
});
test('the roster publishes its actor inside the admission callback',async()=>{
 const state={raid:{animals:[{id:'a',species:'hyena',status:'walking'}]}},bank={tick(){},dispose(){}},root=new Group();let commit,ready=0;
 const admission={prepare(){throw Error('non-atomic admission used');},prepareAndPublish(object,options,publish){assert.equal(object,root);return new Promise(resolve=>{commit=()=>{publish();resolve();};});}},roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:bank,pipelineAdmission:admission,onReady(){ready++;},createAnimal:()=>({root,update(){root.visible=true;},dispose(){}})});
 try{roster.sync();await flush();assert.equal(roster.status().ready,0);commit();assert.equal(roster.status().ready,1);assert.equal(root.visible,true);assert.equal(ready,1);await flush();}finally{roster.dispose();}
});
test('animal presentation receives the latest confirmed entity during delayed admission',async()=>{
 const first={id:'a',species:'hyena',status:'walking',x:1},state={raid:{animals:[first]}},seen=[],bank={tick(){},dispose(){}};let finish,read;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:bank,createAnimal:options=>{read=options.getEntity;return new Promise(resolve=>{finish=resolve;});}});
 roster.sync();await flush();const next={...first,x:7};state.raid.animals=[next];roster.sync();assert.equal(read(),next);finish({root:new Group(),update(){seen.push(read());},dispose(){}});await flush();assert.deepEqual(seen,[next]);state.raid.animals=[];roster.sync();assert.equal(read(),null);roster.dispose();
});
test('a cancelled actor retains its bank lease until its real admission settles',async()=>{
 const scene=new Scene(),state={raid:{animals:[{id:'a',species:'hyena',status:'walking'}]}},source=new Group();source.add(new Mesh(new BoxGeometry(),new MeshBasicMaterial()));let finish,assetDisposed=0,actorDisposed=0;
 const bank=createWebGpuAnimalBank({renderer:{backend:{isWebGPUBackend:true}},loadAsset:async()=>({scene:source,clips:[],dispose(){assetDisposed++;}})}),admission=createWebGpuPipelineAdmission({scene,camera:new PerspectiveCamera(),renderer:{backend:{isWebGPUBackend:true},compileAsync:()=>new Promise(resolve=>{finish=resolve;})}}),roster=createWebGpuAnimalRoster({scene,residency:{},state,assetBank:bank,pipelineAdmission:admission,createAnimal:async()=>{const lease=await bank.acquire('hyena'),root=new Group();root.add(lease.model);scene.add(root);return {root,update(){},dispose(){actorDisposed++;lease.release();}};}});
 roster.sync();await flush();assert.equal(typeof finish,'function');roster.dispose();assert.equal(scene.children.length,0);assert.equal(actorDisposed,0);assert.equal(assetDisposed,0);finish();await flush();assert.equal(actorDisposed,1);assert.equal(assetDisposed,1);admission.dispose();
});
test('on-demand walking keeps the original actor visible until its replacement is admitted',async()=>{
 const state={raid:{animals:[{id:'a',species:'hyena',status:'walking'}]}},assetBank={tick(){},dispose(){}},ready=[],changes=[];let finishLoad,finishAdmission;
 const bakedWalkBank={get:()=>new Promise(resolve=>{finishLoad=resolve;})},roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank,bakedWalkBank,pipelineAdmission:{prepare:()=>Promise.resolve()},onReady:id=>ready.push(id),onSelectableChange:()=>changes.push('change'),createAnimal:()=>({root:new Group(),update(){this.root.visible=true;},installBakedWalk(bake,{signal}){assert.equal(bake.meta.species,'hyena');return new Promise((resolve,reject)=>{finishAdmission=resolve;signal.addEventListener('abort',()=>reject(new DOMException('cancelled','AbortError')),{once:true});});},dispose(){}})});
 roster.sync();await flush();assert.deepEqual(ready,['a']);assert.equal(roster.get('a').root.visible,true);finishLoad({meta:{species:'hyena'}});await flush();assert.equal(roster.get('a').root.visible,true);assert.equal(changes.length,1);finishAdmission(true);await flush();assert.equal(changes.length,2);roster.dispose();
});
test('a removed actor cannot receive a late on-demand walking asset',async()=>{
 const state={raid:{animals:[{id:'a',species:'hyena',status:'walking'}]}},assetBank={tick(){},dispose(){}},calls=[];let finishLoad;const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank,bakedWalkBank:{get:()=>new Promise(resolve=>{finishLoad=resolve;})},pipelineAdmission:{prepare:()=>Promise.resolve()},createAnimal:()=>({root:new Group(),update(){},installBakedWalk(){calls.push('install');},dispose(){calls.push('dispose');}})});
 roster.sync();await flush();state.raid.animals=[];roster.sync();finishLoad({meta:{species:'hyena'}});await flush();assert.deepEqual(calls,['dispose']);roster.dispose();
});
test('animal remains hidden until admission and cancelled actors never return',async()=>{
 const state={raid:{animals:[{id:'a',species:'hyena',status:'walking'}]}},bank={tick(){},dispose(){}},pending=[],disposed=[],ready=[];
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,renderer:{},assetBank:bank,onReady:id=>ready.push(id),pipelineAdmission:{prepare(root,{signal}){assert.equal(root.visible,false);return new Promise((resolve,reject)=>{pending.push({resolve,signal});signal.addEventListener('abort',()=>reject(new DOMException('cancelled','AbortError')),{once:true});});}},createAnimal:({actorId})=>({root:new Group(),update(){this.root.visible=true;},dispose(){disposed.push(actorId);}})});
 roster.sync();await flush();assert.equal(roster.status().ready,0);assert.deepEqual(ready,[]);
 state.raid.animals=[];roster.sync();await flush();assert.equal(pending[0].signal.aborted,true);assert.deepEqual(disposed,['a']);
 state.raid.animals=[{id:'b',species:'hyena',status:'walking'}];roster.sync();await flush();assert.equal(roster.status().ready,0);pending[1].resolve();await flush();assert.equal(roster.status().ready,1);assert.equal(roster.get('b').root.visible,true);assert.deepEqual(ready,['b']);roster.dispose();assert.deepEqual(disposed,['a','b']);
});
test('selectable generation observes rig admission, removal and provisional impact',async()=>{
 const animal={id:'a',species:'hyena',status:'walking',x:0,z:0},state={elapsed:1,raid:{animals:[animal]}},bank={tick(){},dispose(){}},changes=[],roster=createWebGpuAnimalRoster({scene:{},residency:{get:()=>null},state,renderer:{},assetBank:bank,onSelectableChange:()=>changes.push('change'),createAnimal:async()=>({update(){},dispose(){}})});
 roster.sync();await flush();assert.equal(changes.length,1);assert.equal(roster.beginImpact({kind:'castAttack',id:'attack',targetId:'a',x:0,z:0}),true);assert.equal(changes.length,2);roster.resolveImpact('attack',false);assert.equal(changes.length,3);state.raid.animals=[];roster.sync();assert.equal(changes.length,4);roster.dispose();
});
test('shares geometry and material per species while actor roots are independent',async()=>{
 let loads=0,disposed=0;const geometry=new BoxGeometry(),material=new MeshBasicMaterial(),source=new Group();source.add(new Mesh(geometry,material));const bank=createWebGpuAnimalBank({renderer:{backend:{isWebGPUBackend:true}},loadAsset:async()=>{loads++;return {scene:source,clips:[],dispose(){disposed++;geometry.dispose();material.dispose();}};}});
 const [a,b]=await Promise.all([bank.acquire('hyena'),bank.acquire('hyena')]);assert.equal(loads,1);assert.notEqual(a.model,b.model);assert.equal(a.model.children[0].geometry,b.model.children[0].geometry);assert.equal(a.model.children[0].material,b.model.children[0].material);assert.equal(bank.status().species[0].refs,2);a.release();a.release();assert.equal(bank.status().species[0].refs,1);b.release();assert.equal(disposed,1);assert.equal(bank.status().species.length,0);bank.dispose();assert.equal(disposed,1);
});
test('reconciles appearances, updates and removal and discards late loads',async()=>{
 const state={raid:{animals:[{id:'a',species:'hyena',status:'entering'}]}},pending=new Map(),disposed=[],updates=[],bank={tick(){},dispose(){this.closed=true;}},roster=createWebGpuAnimalRoster({scene:{},residency:{},state,renderer:{},assetBank:bank,createAnimal:({actorId})=>new Promise(resolve=>pending.set(actorId,resolve))});
 roster.sync();await flush();state.raid.animals=[];roster.sync();pending.get('a')({update(){updates.push('a');},dispose(){disposed.push('a');}});await flush();assert.deepEqual(disposed,['a']);assert.equal(roster.status().count,0);
 state.raid.animals=[{id:'b',species:'hyena',status:'entering'}];roster.sync();await flush();pending.get('b')({update(){updates.push('b');},dispose(){disposed.push('b');}});await flush();assert.equal(roster.status().ready,1);roster.sync();assert.deepEqual(updates,['b','b']);state.raid.animals[0].status='gone';roster.sync();assert.deepEqual(disposed,['a','b']);roster.dispose();assert.equal(bank.closed,true);
});
test('disposal during a shared load releases the late resource without publishing a model',async()=>{
 let resolve,disposed=0;const wait=new Promise(r=>{resolve=r;}),bank=createWebGpuAnimalBank({renderer:{backend:{isWebGPUBackend:true}},loadAsset:()=>wait});const pending=bank.acquire('buffalo');bank.dispose();resolve({scene:new Group(),clips:[],dispose(){disposed++;}});await assert.rejects(pending,{name:'AbortError'});assert.equal(disposed,1);
});
test('late-loading actor receives the latest confirmed physical pose and releases it',async()=>{
 const state={raid:{animals:[{id:'a',species:'hyena',status:'entering'}]}},bank={tick(){},dispose(){}},values=[];let resolve;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,renderer:{},assetBank:bank,createAnimal:({getPose})=>new Promise(done=>{resolve=()=>done({update(){values.push(getPose());},validatePose(pose){if(pose.bad)throw Error('bad rig');},dispose(){}});})});
 roster.sync();await flush();const first={actorId:'a',active:true},latest={actorId:'a',active:true,revision:2};roster.setPoses(new Map([['a',first]]));roster.setPoses(new Map([['a',latest]]));resolve();await flush();assert.equal(values.at(-1),latest);assert.throws(()=>roster.validatePoses(new Map([['a',{bad:true}]])),/bad rig/);roster.setPoses(new Map());roster.sync();assert.equal(values.at(-1),null);roster.dispose();
});
test('provisional attack is visual only, rejects cleanly and yields to confirmed physics',async()=>{
 const animal={id:'a',species:'hyena',status:'walking',x:2,z:3,radius:.7},state={elapsed:10,raid:{animals:[animal]}},before=JSON.stringify(state),bank={tick(){},dispose(){}};let hooks,updates=0;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{get:()=>null},state,assetBank:bank,createAnimal:args=>{hooks=args;return {update(){updates++;if(hooks.getPose())hooks.onPhysical();},dispose(){}};}});roster.sync();await flush();
 const command={kind:'castAttack',id:'one',targetId:'a',selection:{origin:{x:0,y:1,z:0},contact:{x:2,y:1,z:3}}};assert.equal(roster.beginImpact(command),true);assert.equal(roster.beginImpact(command),false);assert.equal(roster.status().provisionalImpacts,1);assert.equal(JSON.stringify(state),before);
 roster.resolveImpact('one',false);assert.equal(roster.status().provisionalImpacts,0);assert.ok(updates>=2);assert.equal(JSON.stringify(state),before);
 assert.equal(roster.beginImpact({...command,id:'two'}),true);roster.resolveImpact('two',true);assert.equal(roster.status().provisionalImpacts,1);roster.setPoses(new Map([['a',{actorId:'a',active:true}]]));roster.sync();assert.equal(roster.status().provisionalImpacts,0);assert.equal(JSON.stringify(state),before);
 roster.setPoses(new Map());animal.magicDown={phase:'falling'};assert.equal(roster.beginImpact({...command,id:'three'}),false);roster.dispose();
});
test('a repeated attack ID cannot start a guardian gesture for another beast',async()=>{
 const animals=['a','b'].map((id,index)=>({id,species:'hyena',status:'walking',x:index*3,z:0,radius:.7})),state={elapsed:10,raid:{animals}},before=JSON.stringify(state),calls=[];
 const roster=createWebGpuAnimalRoster({scene:{},residency:{get:()=>null},state,assetBank:{tick(){},dispose(){}},createAnimal:()=>({update(){},dispose(){}})});
 const guardian={begin:command=>{calls.push(command.id);return true;},resolve(){throw Error('unexpected rollback');}};
 try{roster.sync();await flush();const command={kind:'castAttack',id:'hit',targetId:'a'};assert.equal(beginWebGpuGuardianImpact(guardian,roster,command),true);assert.equal(beginWebGpuGuardianImpact(guardian,roster,{...command,targetId:'b'}),false);assert.deepEqual(calls,['hit']);assert.equal(roster.status().provisionalImpacts,1);roster.resolveImpact('hit',false);assert.equal(roster.status().provisionalImpacts,0);assert.equal(beginWebGpuGuardianImpact(guardian,roster,{...command,id:'next',targetId:'b'}),true);assert.equal(JSON.stringify(state),before);}finally{roster.dispose();}
});
test('a visual recovery exit does not impose another attack cooldown',async()=>{
 const animal={id:'a',species:'hyena',status:'walking',x:2,z:3,radius:.7},state={elapsed:10,raid:{animals:[animal]}},bank={tick(){},dispose(){}},roster=createWebGpuAnimalRoster({scene:{},residency:{get:()=>null},state,assetBank:bank,createAnimal:()=>({update(){},validatePose(){},dispose(){}})});
 try{roster.sync();await flush();const pose={actorId:'a',active:true,visualTransition:'recovery-exit'};roster.setPoses(new Map([['a',pose]]));assert.equal(roster.status().physical,0);const command={kind:'castAttack',id:'new-hit',targetId:'a',selection:{origin:{x:0,y:1,z:0},contact:{x:2,y:1,z:3}}};assert.equal(roster.beginImpact(command),true);assert.equal(roster.status().provisionalImpacts,1);roster.resolveImpact('new-hit',false);roster.setPoses(new Map([['a',{actorId:'a',active:true}]]));assert.equal(roster.beginImpact({...command,id:'physical'}),false);}finally{roster.dispose();}
});
test('delayed impacts remain pending until rejection, physics, actor removal or disposal',async()=>{
 const animal={id:'a',species:'hyena',status:'walking',x:2,z:3,radius:.7},state={elapsed:10,raid:{animals:[animal]}},bank={tick(){},dispose(){}},roster=createWebGpuAnimalRoster({scene:{},residency:{get:()=>null},state,assetBank:bank,createAnimal:()=>({update(){},dispose(){}})});
 roster.sync();await flush();const command={kind:'castAttack',id:'delayed',targetId:'a',selection:{origin:{x:0,y:1,z:0},contact:{x:2,y:1,z:3}}};assert.equal(roster.beginImpact(command),true);roster.tick(performance.now()+20000);assert.equal(roster.status().provisionalImpacts,1);assert.equal(roster.beginImpact({...command,id:'duplicate'}),false);roster.resolveImpact('delayed',false);assert.equal(roster.status().provisionalImpacts,0);
 assert.equal(roster.beginImpact({...command,id:'removed'}),true);state.raid.animals=[];roster.sync();assert.equal(roster.status().provisionalImpacts,0);roster.dispose();
});

test('historical GPU motion rejects provisional impact until the boundary',async()=>{let now=0,captured=null,readPose=null;const scene=new Scene(),animal={id:'a',species:'hyena',status:'walking',motionPhase:0,x:0,z:0},state={elapsed:5,raid:{animals:[animal]}},clock=createConfirmedHistoricalClock({initialElapsed:5,now:()=>now}),source=new MeshBasicNodeMaterial(),mesh=new Mesh(new BoxGeometry(),source),root=new Group();root.position.set(0,2,0);root.add(mesh);scene.add(root);const roster=createWebGpuAnimalRoster({scene,residency:{get:()=>null},state,renderer:{backend:{isWebGPUBackend:true},library:{fromMaterial:m=>m.clone()}},assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get:async()=>({meta:{species:'hyena'}})},experimentalHistoricalMotion:{actorId:'a',clock},createAnimal:({getPose})=>(readPose=getPose,{root,update(){root.visible=true;},isBakedWalking:()=>true,isPhysical:()=>false,installBakedWalk:async()=>false,dispose(){root.removeFromParent();}})});try{roster.sync();await flush();await flush();const path={actorId:'a',startStatus:'walking',endStatus:'walking',continuous:true,timed:true,start:{at:5,x:0,z:0},end:{at:6,x:1,z:0},segments:[{t0:5,t1:6,x0:0,z0:0,x1:1,z1:0}]},preview={sequence:1,safeForAutonomousPlayback:true,reasons:[],start:5,end:6,clockSegments:{version:1,start:5,end:6,startPauses:[],endPauses:[],complete:true,segments:[{start:5,end:6,realDuration:1,rate:1}]},trace:{actors:[path],actorTickStates:{complete:true,actors:[{actorId:'a',samples:[{...actorTickState(animal,5),yaw:0},{...actorTickState({...animal,x:1,motionPhase:1},6),yaw:0}]}]}},certificates:{actorId:'a',sequence:1,animationSynchronized:true,otherActorsSynchronized:true,effectsSynchronized:true,continuousCollision:true,inputSynchronized:true}},support={sequence:1,valid:()=>true,actors:[{actorId:'a',startHeight:2,endHeight:2,segments:[{...path.segments[0],y0:2,y1:2}]}]};clock.begin(preview);assert.equal(roster.startHistoricalMotion(preview,support),true);now=500;clock.suspend();assert.equal(roster.beginImpact({kind:'castAttack',id:'hit',targetId:'a',selection:{origin:{x:0,y:3,z:0},contact:{x:.5,y:2,z:0}}}),false);assert.equal(roster.status().provisionalImpacts,0);assert.equal(roster.historicalMotionCurrent(preview),true);}finally{roster.dispose();clock.dispose();mesh.geometry.dispose();source.dispose();}});

test('historical stationary animal waits until asynchronous baked admission has settled',async()=>{
 const scene=new Scene(),clock=createConfirmedHistoricalClock({initialElapsed:5}),geometry=new BoxGeometry(),material=new MeshBasicNodeMaterial(),animal={id:'a',species:'hyena',status:'waiting',x:2,z:0,motionPhase:0,heading:0},state={elapsed:5,raid:{animals:[animal]}},root=new Group();root.position.set(2,2,0);root.add(new Mesh(geometry,material));scene.add(root);let finishInstall,started=false;
 const roster=createWebGpuAnimalRoster({scene,state,residency:{},renderer:{backend:{isWebGPUBackend:true}},assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get:async()=>({})},experimentalHistoricalMotion:{actorIds:[],clock},createAnimal:()=>({root,update(){root.visible=true;},isBakedWalking:()=>false,isPhysical:()=>false,installBakedWalk:()=>{started=true;return new Promise(resolve=>{finishInstall=resolve;});},dispose(){root.removeFromParent();}})});
 const path={actorId:'a',start:{at:5,x:2,z:0},end:{at:5.1,x:2,z:0},startStatus:'waiting',endStatus:'waiting',continuous:true,timed:true,segments:[]},preview={sequence:1,safeForAutonomousPlayback:true,start:5,end:5.1,clockSegments:{start:5,end:5.1,complete:true,segments:[{realDuration:.1}]},trace:{actors:[path],actorTickStates:{complete:true,actors:[{actorId:'a',samples:[actorTickState(animal,5),actorTickState(animal,5.1)]}]}},certificates:{actorIds:['a'],sequence:1,animationSynchronized:true,otherActorsSynchronized:true,effectsSynchronized:true,continuousCollision:true,inputSynchronized:true}},support={sequence:1,valid:()=>true,actors:[{actorId:'a',startHeight:2,endHeight:2,segments:[{t0:5,t1:5.1,x0:2,z0:0,x1:2,z1:0,y0:2,y1:2}]}]};
 try{roster.sync();await flush();await flush();assert.equal(started,true);roster.setHistoricalActors(['a']);assert.equal(roster.prepareHistoricalMotion(preview,support).ok,false);finishInstall(false);await flush();assert.equal(roster.prepareHistoricalMotion(preview,support).ok,true);assert.equal(roster.startHistoricalMotion(preview,support),true);roster.cancelHistoricalMotion();}finally{roster.dispose();clock.dispose();geometry.dispose();material.dispose();}
});

test('late animal selection keeps its published rig and facial pose while motion materials compile',async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera(),clock=createConfirmedHistoricalClock({initialElapsed:5}),geometry=new BoxGeometry(),material=new MeshBasicNodeMaterial(),animal={id:'late',species:'hyena',status:'walking',x:0,z:0,motionPhase:0,heading:0},state={elapsed:5,raid:{animals:[animal]}},root=new Group(),mesh=new Mesh(geometry,material);root.position.set(0,2,0);root.add(mesh);scene.add(root);let finish,calls=0,disposed=0;
 const renderer={backend:{isWebGPUBackend:true},library:{fromMaterial:m=>m.clone()},compileAsync(object){assert.equal(object,root);if(++calls===1)return Promise.resolve();assert.notEqual(mesh.material,material);return new Promise(resolve=>{finish=resolve;});}},admission=createWebGpuPipelineAdmission({renderer,scene,camera}),roster=createWebGpuAnimalRoster({scene,residency:{},state,renderer,assetBank:{tick(){},dispose(){}},pipelineAdmission:admission,bakedWalkBank:{get:async()=>({})},bakedWalkSpecies:'lion',experimentalHistoricalMotion:{actorIds:[],clock},createAnimal:async()=>({root,update(){root.visible=true;},isBakedWalking:()=>false,isPhysical:()=>false,dispose(){disposed++;root.removeFromParent();}})});
 try{roster.sync();await flush();await flush();const actor=roster.get('late'),raycast=mesh.raycast;mesh.morphTargetInfluences=[.25];roster.setHistoricalActors(['late']);await flush();assert.equal(calls,2);assert.equal(roster.get('late'),actor);assert.equal(mesh.material,material);assert.equal(mesh.raycast,raycast);mesh.morphTargetInfluences[0]=.75;finish();await flush();await flush();assert.equal(roster.get('late'),actor);assert.equal(mesh.morphTargetInfluences[0],.75);assert.notEqual(mesh.material,material);assert.notEqual(mesh.raycast,raycast);assert.equal(disposed,0);}
 finally{roster.dispose();admission.dispose();clock.dispose();geometry.dispose();material.dispose();}
});

test('a baked animal selected later retains its rig and historical phase',async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera(),clock=createConfirmedHistoricalClock({initialElapsed:5}),geometry=new BoxGeometry(),material=new MeshBasicNodeMaterial(),animal={id:'late',species:'hyena',status:'walking',x:0,z:0,motionPhase:0,heading:0},state={elapsed:5,raid:{animals:[animal]}},root=new Group(),mesh=new Mesh(geometry,material);root.position.set(0,2,0);root.add(mesh);scene.add(root);let source;
 const renderer={backend:{isWebGPUBackend:true},library:{fromMaterial:m=>m.clone()},compileAsync:()=>Promise.resolve()},admission=createWebGpuPipelineAdmission({renderer,scene,camera}),roster=createWebGpuAnimalRoster({scene,residency:{},state,renderer,assetBank:{tick(){},dispose(){}},pipelineAdmission:admission,bakedWalkBank:{get:async()=>({})},bakedWalkSpecies:'lion',experimentalHistoricalMotion:{actorIds:[],clock},createAnimal:async options=>(source=options.phaseSource,{root,update(){root.visible=true;},isBakedWalking:()=>true,isPhysical:()=>false,dispose(){root.removeFromParent();}})});
 try{roster.sync();await flush();await flush();const actor=roster.get('late');assert.ok(source);assert.equal(source.status().installed,null);roster.setHistoricalActors(['late']);await flush();await flush();assert.equal(roster.get('late'),actor);const path={actorId:'late',startStatus:'walking',endStatus:'walking',continuous:true,timed:true,start:{at:5,x:0,z:0},end:{at:5.1,x:1,z:0},segments:[{t0:5,t1:5.1,x0:0,z0:0,x1:1,z1:0}]},preview={sequence:1,start:5,end:5.1,safeForAutonomousPlayback:true,trace:{actors:[path],actorTickStates:{complete:true,actors:[{actorId:'late',samples:[{...actorTickState(animal,5),yaw:0},{...actorTickState({...animal,x:1,motionPhase:1},5.1),yaw:0}]}]}},certificates:{actorIds:['late'],sequence:1,animationSynchronized:true,otherActorsSynchronized:true,effectsSynchronized:true,continuousCollision:true,inputSynchronized:true}},support={sequence:1,valid:()=>true,actors:[{actorId:'late',startHeight:2,endHeight:2,segments:[{...path.segments[0],y0:2,y1:2}]}]};assert.equal(roster.startHistoricalMotion(preview,support),true);assert.deepEqual(source.status().installed,{start:5,end:5.1});roster.cancelHistoricalMotion();assert.equal(source.status().installed,null);}
 finally{roster.dispose();admission.dispose();clock.dispose();geometry.dispose();material.dispose();}
});

test('a selected animal retries its bake without replacing an already bound motion rig',async()=>{
 const scene=new Scene(),clock=createConfirmedHistoricalClock({initialElapsed:5}),geometry=new BoxGeometry(),material=new MeshBasicNodeMaterial(),animal={id:'a',species:'hyena',status:'waiting',x:0,z:0,motionPhase:0,heading:0},state={elapsed:5,raid:{animals:[animal]}},root=new Group();root.position.set(0,2,0);root.add(new Mesh(geometry,material));scene.add(root);let calls=0,installed=0,created=0,gotBinding=null;const renderer={backend:{isWebGPUBackend:true},library:{fromMaterial:m=>m.clone()}},bank={get(){if(++calls===1)return Promise.reject(Error('temporary'));return Promise.resolve({meta:{species:'hyena'}});}},roster=createWebGpuAnimalRoster({scene,residency:{},state,renderer,assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:bank,experimentalHistoricalMotion:{actorIds:['a'],clock},createAnimal:async()=>{created++;return {root,update(){root.visible=true;},isPhysical:()=>false,installBakedWalk:async(_bake,options)=>{gotBinding=options.motionBinding;installed++;return true;},dispose(){root.removeFromParent();}};}});
 try{roster.sync();for(let i=0;i<10&&calls<1;i++)await flush();assert.equal(installed,0);animal.status='walking';roster.sync();for(let i=0;i<10&&!installed;i++)await flush();assert.equal(installed,1);assert.ok(gotBinding);assert.equal(typeof gotBinding.extend,'function');assert.equal(created,1);assert.equal(roster.get('a').root,root);}finally{roster.dispose();clock.dispose();geometry.dispose();material.dispose();}
});


test('running bake admission discards a stale action without mutating authority',async()=>{
 const animal={id:'a',species:'hyena',status:'entering',motionPhase:0,x:0,z:0},state={elapsed:1,raid:{animals:[animal]}},before=structuredClone(state);let finish,install=0;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedRunBank:{get:()=>new Promise(resolve=>{finish=resolve;})},createAnimal:()=>({root:new Group(),update(){},installBakedRun:async()=>{install++;return true;},dispose(){}})});
 try{roster.sync();await flush();assert.equal(typeof finish,'function');assert.deepEqual(state,before);animal.status='walking';roster.sync();finish({meta:{species:'hyena',clip:'Running'}});await flush();await flush();assert.equal(install,0);assert.equal(state.raid.animals[0].status,'walking');}finally{roster.dispose();}
});


test('running history requires ordered continuous phases and rejects action changes',()=>{
 const animal={id:'a',species:'hyena',status:'entering',motionPhase:.2,x:0,z:0},first=actorTickState(animal,5),last=actorTickState({...animal,motionPhase:.4},6),preview={start:5,end:6,trace:{actorTickStates:{complete:true,actors:[{actorId:'a',samples:[first,last]}]}}};
 assert.deepEqual(confirmedAnimalRunningSamples(preview,'a',animal),[{at:5,phase:.2},{at:6,phase:.4}]);
 for(const change of [{status:'attacking'},{motionPhase:.1},{falling:true},{taskId:'changed'}]){Object.assign(last,change);assert.equal(confirmedAnimalRunningSamples(preview,'a',animal),null);Object.assign(last,actorTickState({...animal,motionPhase:.4},6));}
 preview.trace.actorTickStates.complete=false;assert.equal(confirmedAnimalRunningSamples(preview,'a',animal),null);
});

test('a walk bake deferred by a physical pose resumes when the same animal is safe',async()=>{
 const animal={id:'a',species:'hyena',status:'walking'},state={raid:{animals:[animal]}},calls=[],errors=[];let physical=true;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{async get(){calls.push('load');return {meta:{species:'hyena'}};}},onBakedWalkError:(_,error)=>errors.push(error),createAnimal:()=>({root:new Group(),update(){this.root.visible=true;},isPhysical:()=>physical,installBakedWalk:async()=>{calls.push('install');return true;},dispose(){}})});
 try{roster.sync();await flush();await flush();assert.deepEqual(calls,['load']);assert.equal(errors.length,0);roster.sync();await flush();assert.deepEqual(calls,['load']);physical=false;roster.sync();await flush();await flush();assert.deepEqual(calls,['load','install']);assert.equal(errors.length,0);roster.sync();await flush();assert.deepEqual(calls,['load','install']);}finally{roster.dispose();}
});

test('a walk bake deferred by visual reconciliation resumes when its frame completes',async()=>{
 const state={raid:{animals:[{id:'a',species:'hyena',status:'walking'}]}},calls=[];let reconciling=true,finish=false;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{async get(){calls.push('load');return {meta:{species:'hyena'}};}},createAnimal:()=>({root:new Group(),update(){this.root.visible=true;if(finish)reconciling=false;},isPhysical:()=>false,isReconciling:()=>reconciling,installBakedWalk:async()=>{calls.push('install');return true;},dispose(){}})});
 try{roster.sync();await flush();await flush();assert.deepEqual(calls,['load']);finish=true;roster.tick(1);await flush();await flush();assert.deepEqual(calls,['load','install']);}finally{roster.dispose();}
});

test('a slow walk download does not block the current attack bake and installs remain ordered',async()=>{
 const animal={id:'a',species:'hyena',status:'attacking',attackId:'attack-1',animation:'Bite'},state={raid:{animals:[animal]}},calls=[];let finishWalk,finishAttack;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get(){calls.push('walk-load');return new Promise(resolve=>{finishWalk=resolve;});}},bakedAttackBank:{get(){calls.push('attack-load');return Promise.resolve({});}},createAnimal:()=>({root:new Group(),update(){this.root.visible=true;},isPhysical:()=>false,installBakedAttack:()=>{calls.push('attack-install');return new Promise(resolve=>{finishAttack=resolve;});},installBakedWalk:async()=>{calls.push('walk-install');return true;},dispose(){}})});
 try{roster.sync();await flush();await flush();assert.deepEqual(calls,['walk-load','attack-load','attack-install']);finishWalk({meta:{species:'hyena'}});await flush();assert.deepEqual(calls,['walk-load','attack-load','attack-install']);finishAttack(true);await flush();await flush();assert.deepEqual(calls,['walk-load','attack-load','attack-install','walk-install']);}finally{roster.dispose();}
});

test('waiting animal with a path keeps its original mixer pose during confirmed movement',async()=>{
 let now=0,updates=0;const scene=new Scene(),animal={id:'a',species:'warthog',status:'waiting',path:[{x:0,z:2}],x:0,z:0,heading:0,motionPhase:3,attackId:'old',attackRemaining:0,attackDuration:1.5,animation:'Right_Hand_Sword_Slash'},state={elapsed:5,raid:{animals:[animal]},tasks:[]},clock=createConfirmedHistoricalClock({initialElapsed:5,now:()=>now}),source=new MeshBasicNodeMaterial(),geometry=new BoxGeometry(),root=new Group();root.position.set(0,2,0);root.add(new Mesh(geometry,source));scene.add(root);
 const roster=createWebGpuAnimalRoster({scene,state,residency:{},renderer:{backend:{isWebGPUBackend:true},library:{fromMaterial:material=>material.clone()}},assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get:async()=>{throw Error('no bake');}},historicalDiagnostics:true,experimentalHistoricalMotion:{actorId:'a',clock},createAnimal:()=>({root,update(){updates++;root.visible=true;},isBakedWalking:()=>false,isBakedRunning:()=>false,isBakedAttacking:()=>false,isPhysical:()=>false,dispose(){root.removeFromParent();}})});
 try{roster.sync();await flush();await flush();await flush();const end=5.04,next={...animal,z:.06,motionPhase:3.04},path={actorId:'a',startStatus:'waiting',endStatus:'waiting',continuous:true,timed:true,start:{at:5,x:0,z:0},end:{at:end,x:0,z:.06},segments:[{at:end,t0:5,t1:end,x0:0,z0:0,x1:0,z1:.06}]},preview={sequence:1,start:5,end,safeForAutonomousPlayback:true,reasons:[],clockSegments:{version:1,start:5,end,startPauses:[],endPauses:[],complete:true,segments:[{start:5,end,realDuration:.04,rate:1}]},trace:{actors:[path],actorTickStates:{complete:true,actors:[{actorId:'a',samples:[actorTickState(animal,5),actorTickState(next,end)]}]}},certificates:{actorId:'a',sequence:1,animationSynchronized:true,otherActorsSynchronized:true,effectsSynchronized:true,continuousCollision:true,inputSynchronized:true}},support={sequence:1,valid:()=>true,actors:[{actorId:'a',startHeight:2,endHeight:2,segments:[{...path.segments[0],y0:2,y1:2}]}]};const bad=structuredClone(preview);bad.trace.actorTickStates.actors[0].samples[1].attackRemaining=.1;assert.equal(roster.prepareHistoricalMotion(bad,support).reason,'animal-participant');assert.equal(roster.auditHistoricalRejection().latest.detail,'participant');Object.defineProperty(bad,'historicalEventSlice',{value:true});assert.equal(roster.prepareHistoricalMotion(bad,support).ok,false);const later=structuredClone(bad);later.sequence=2;const otherSupport={...support,sequence:2};assert.equal(roster.prepareHistoricalMotion(later,otherSupport).ok,false);const audit=roster.auditHistoricalRejection();assert.equal(audit.event.preview.sequence,1);assert.equal(audit.latest.preview.sequence,2);const count=updates;clock.begin(preview);assert.equal(roster.startHistoricalMotion(preview,support),true);now=20;clock.advance();assert.equal(roster.historicalMotionCurrent(preview),true);assert.equal(updates,count);assert.equal(animal.motionPhase,3);now=40;clock.advance();roster.finishHistoricalMotion(preview);assert.equal(updates,count);assert.equal(animal.status,'waiting');}finally{roster.dispose();clock.dispose();geometry.dispose();source.dispose();}
});

test('real animal roster continues two confirmed slices under one publication version',async()=>{let now=0,updates=0;const scene=new Scene(),animal={id:'a',species:'warthog',status:'waiting',path:[{x:0,z:2}],x:0,z:0,heading:0,motionPhase:3,attackRemaining:0},state={elapsed:5,raid:{animals:[animal]},tasks:[]},clock=createConfirmedHistoricalClock({initialElapsed:5,now:()=>now}),material=new MeshBasicNodeMaterial(),geometry=new BoxGeometry(),root=new Group();root.position.set(0,2,0);root.add(new Mesh(geometry,material));scene.add(root);const roster=createWebGpuAnimalRoster({scene,state,residency:{},renderer:{backend:{isWebGPUBackend:true},library:{fromMaterial:m=>m.clone()}},assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get:async()=>{throw Error('no bake');}},historicalDiagnostics:true,experimentalHistoricalMotion:{actorId:'a',clock},createAnimal:()=>({root,update(){updates++;root.visible=true;root.position.set(animal.x,2,animal.z);},isBakedWalking:()=>false,isBakedRunning:()=>false,isBakedAttacking:()=>false,isPhysical:()=>false,dispose(){root.removeFromParent();}})});const make=(start,end,first,last)=>{const path={actorId:'a',startStatus:'waiting',endStatus:'waiting',continuous:true,timed:true,start:{at:start,x:first.x,z:first.z},end:{at:end,x:last.x,z:last.z},segments:[{at:end,t0:start,t1:end,x0:first.x,z0:first.z,x1:last.x,z1:last.z}]},preview={sequence:1,start,end,safeForAutonomousPlayback:true,reasons:[],clockSegments:{version:1,start,end,startPauses:[],endPauses:[],complete:true,segments:[{start,end,realDuration:end-start,rate:1}]},trace:{actors:[path],actorTickStates:{complete:true,actors:[{actorId:'a',samples:[actorTickState(first,start),actorTickState(last,end)]}]}},certificates:{actorId:'a',sequence:1,animationSynchronized:true,otherActorsSynchronized:true,effectsSynchronized:true,continuousCollision:true,inputSynchronized:true}},support={sequence:1,valid:()=>true,actors:[{actorId:'a',startHeight:2,endHeight:2,segments:[{...path.segments[0],y0:2,y1:2}]}]};return {preview,support};};try{roster.sync();await flush();await flush();await flush();const first={...animal},middle={...animal,z:.06,motionPhase:3.04},last={...animal,z:.12,motionPhase:3.08},a=make(5,5.04,first,middle),b=make(5.04,5.08,middle,last),full={...a.preview,end:5.08,clockSegments:{version:1,start:5,end:5.08,startPauses:[],endPauses:[],complete:true,segments:[{start:5,end:5.08,realDuration:.08,rate:1}]}};clock.begin(full);assert.equal(roster.prepareHistoricalMotion(a.preview,a.support).ok,true,JSON.stringify(roster.prepareHistoricalMotion(a.preview,a.support)));assert.equal(roster.startHistoricalMotion(a.preview,a.support),true,'first start');now=40;assert.equal(clock.advanceUntil(5.04),5.04);assert.equal(roster.canFinishHistoricalMotion(a.preview,{continuation:true}),true);roster.finishHistoricalMotion(a.preview,{continuation:true});Object.assign(animal,middle);state.elapsed=5.04;roster.sync();assert.equal(root.position.z,.06);assert.equal(roster.startHistoricalMotion(b.preview,b.support),true);roster.cancelHistoricalMotion();assert.equal(root.position.z,.06,'rollback preserves the committed endpoint');assert.equal(clock.elapsed,5.04);assert.ok(clock.status().active,'the shared clock is not cancelled');assert.deepEqual(animal,middle,'rollback does not mutate the authoritative actor');assert.equal(roster.startHistoricalMotion(b.preview,b.support),true,'the same continuation can be reinstalled');clock.releaseLimit(5.04);now=80;assert.equal(clock.advanceUntil(5.08),5.08);roster.finishHistoricalMotion(b.preview);assert.equal(root.position.z,.06);assert.ok(updates>0);}finally{roster.dispose();clock.dispose();geometry.dispose();material.dispose();}});

test('real animal roster carries continuation across a certified stationary slice',async()=>{let now=0,updates=0;const scene=new Scene(),animal={id:'a',species:'warthog',status:'waiting',path:[{x:0,z:2}],x:0,z:0,heading:0,motionPhase:3,attackRemaining:0},state={elapsed:5,raid:{animals:[animal]},tasks:[]},clock=createConfirmedHistoricalClock({initialElapsed:5,now:()=>now}),material=new MeshBasicNodeMaterial(),geometry=new BoxGeometry(),root=new Group();root.position.set(0,2,0);root.add(new Mesh(geometry,material));scene.add(root);const roster=createWebGpuAnimalRoster({scene,state,residency:{},renderer:{backend:{isWebGPUBackend:true},library:{fromMaterial:m=>m.clone()}},assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get:async()=>{throw Error('no bake');}},historicalDiagnostics:true,experimentalHistoricalMotion:{actorId:'a',clock},createAnimal:()=>({root,update(){updates++;root.visible=true;root.position.set(animal.x,2,animal.z);},isBakedWalking:()=>false,isBakedRunning:()=>false,isBakedAttacking:()=>false,isPhysical:()=>false,dispose(){root.removeFromParent();}})});const make=(start,end,first,last)=>{const path={actorId:'a',startStatus:'waiting',endStatus:'waiting',continuous:true,timed:true,start:{at:start,x:first.x,z:first.z},end:{at:end,x:last.x,z:last.z},segments:[{at:end,t0:start,t1:end,x0:first.x,z0:first.z,x1:last.x,z1:last.z}]},preview={sequence:1,start,end,safeForAutonomousPlayback:true,reasons:[],clockSegments:{version:1,start,end,startPauses:[],endPauses:[],complete:true,segments:[{start,end,realDuration:end-start,rate:1}]},trace:{actors:[path],actorTickStates:{complete:true,actors:[{actorId:'a',samples:[actorTickState(first,start),actorTickState(last,end)]}]}},certificates:{actorId:'a',sequence:1,animationSynchronized:true,otherActorsSynchronized:true,effectsSynchronized:true,continuousCollision:true,inputSynchronized:true}},support={sequence:1,valid:()=>true,actors:[{actorId:'a',startHeight:2,endHeight:2,segments:[{...path.segments[0],y0:2,y1:2}]}]};return {preview,support};};try{roster.sync();await flush();await flush();await flush();const first={...animal},middle={...animal,z:.06,motionPhase:3.04},last={...animal,z:.12,motionPhase:3.08},a=make(5,5.04,first,middle),b=make(5.04,5.06,middle,middle),c=make(5.06,5.1,middle,last),full={...a.preview,end:5.1,clockSegments:{version:1,start:5,end:5.1,startPauses:[],endPauses:[],complete:true,segments:[{start:5,end:5.1,realDuration:.1,rate:1}]}};clock.begin(full);assert.equal(roster.prepareHistoricalMotion(a.preview,a.support).ok,true,JSON.stringify(roster.prepareHistoricalMotion(a.preview,a.support)));assert.equal(roster.startHistoricalMotion(a.preview,a.support),true,'first start');now=40;assert.equal(clock.advanceUntil(5.04),5.04);assert.equal(roster.canFinishHistoricalMotion(a.preview,{continuation:true}),true);roster.finishHistoricalMotion(a.preview,{continuation:true});Object.assign(animal,middle);state.elapsed=5.04;roster.sync();assert.equal(roster.startHistoricalMotion(b.preview,b.support),true);clock.releaseLimit(5.04);now=60;assert.equal(clock.advanceUntil(5.06),5.06);assert.equal(roster.canFinishHistoricalMotion(b.preview,{continuation:true}),true);roster.finishHistoricalMotion(b.preview,{continuation:true});state.elapsed=5.06;roster.sync();assert.equal(roster.startHistoricalMotion(c.preview,c.support),true);clock.releaseLimit(5.06);now=100;assert.equal(clock.advanceUntil(5.1),5.1);roster.finishHistoricalMotion(c.preview);assert.equal(root.position.z,.06);assert.ok(updates>0);}finally{roster.dispose();clock.dispose();geometry.dispose();material.dispose();}});

test('committing a removed or replaced animal never resets its successor phase',async()=>{
 for(const replacement of [false,true]){
  let now=0;const phases=[],scene=new Scene(),animal={id:'a',species:'warthog',status:'waiting',path:null,x:0,z:0,heading:0,attackRemaining:0},state={elapsed:5,raid:{animals:[animal]}},clock=createConfirmedHistoricalClock({initialElapsed:5,now:()=>now}),source=new MeshBasicNodeMaterial(),geometry=new BoxGeometry();
  const roster=createWebGpuAnimalRoster({scene,state,residency:{},renderer:{backend:{isWebGPUBackend:true},library:{fromMaterial:material=>material.clone()}},assetBank:{tick(){},dispose(){}},pipelineAdmission:{prepare:async()=>{}},bakedWalkBank:{get:async()=>({})},experimentalHistoricalMotion:{actorId:'a',clock},createAnimal:options=>{phases.push(options.phaseSource);const root=new Group();root.position.set(0,2,0);root.add(new Mesh(geometry,source));scene.add(root);return {root,update(){root.visible=true;},isBakedWalking:()=>true,isBakedRunning:()=>false,isPhysical:()=>false,installBakedWalk:async()=>false,dispose(){root.removeFromParent();}};}});
  try{roster.sync();await flush();await flush();const end=5.02,next={...animal,status:'walking',path:[{x:1,z:0}],x:.07,motionPhase:.02},path={actorId:'a',startStatus:'waiting',endStatus:'walking',continuous:true,timed:true,start:{at:5,x:0,z:0},end:{at:end,x:.07,z:0},segments:[{at:end,t0:5,t1:end,x0:0,z0:0,x1:.07,z1:0}]},preview={sequence:1,start:5,end,safeForAutonomousPlayback:true,reasons:[],clockSegments:{version:1,start:5,end,startPauses:[],endPauses:[],complete:true,segments:[{start:5,end,realDuration:.02,rate:1}]},trace:{actors:[path],actorTickStates:{complete:true,actors:[{actorId:'a',samples:[actorTickState(animal,5),actorTickState(next,end)]}]}},certificates:{actorId:'a',sequence:1,animationSynchronized:true,otherActorsSynchronized:true,effectsSynchronized:true,continuousCollision:true,inputSynchronized:true}},support={sequence:1,valid:()=>true,actors:[{actorId:'a',startHeight:2,endHeight:2,segments:[{...path.segments[0],y0:2,y1:2}]}]};clock.begin(preview);assert.equal(roster.startHistoricalMotion(preview,support),true);now=20;clock.advance();roster.finishHistoricalMotion(preview,{deferHandoff:true});const oldPhase=phases[0];assert.ok(oldPhase.status().installed);state.raid.animals=replacement?[{...animal,species:'hyena'}]:[];roster.sync();assert.equal(oldPhase.status().closed,true);await flush();await flush();if(replacement){assert.equal(phases.length,2);phases[1].install([{at:5,phase:3},{at:end,phase:3.02}],preview);assert.ok(phases[1].status().installed);}assert.doesNotThrow(()=>roster.historicalBoundaryCommitted(preview));if(replacement)assert.ok(phases[1].status().installed,'successor animation must remain installed');assert.throws(()=>roster.historicalBoundaryCommitted(preview),/handoff mismatch/);
  }finally{roster.dispose();clock.dispose();geometry.dispose();source.dispose();}
 }
});

test('animal run download retries without a publication and keeps the confirmed rig',async()=>{
 const entity={id:'a',species:'hyena',status:'entering'},state={raid:{animals:[entity]}},bank={tick(){},dispose(){}};let requests=0,installs=0,created=0;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:bank,walkRetryDelay:5,pipelineAdmission:{prepare:async()=>{}},bakedRunBank:{get(){if(++requests===1)return Promise.reject(Error('temporary'));return Promise.resolve({meta:{species:'hyena'}});}},createAnimal:()=>{created++;return {root:new Group(),update(){this.root.visible=true;},async installBakedRun(){installs++;return true;},dispose(){}};}});
 try{roster.sync();await flush();await flush();assert.equal(requests,1);assert.equal(roster.get('a').root.visible,true);await new Promise(resolve=>setTimeout(resolve,35));await flush();assert.equal(requests,2);assert.equal(installs,1);assert.equal(created,1);}finally{roster.dispose();}
});
test('run retries are bounded, stop on removal, and do not retry admission errors',async t=>{
 let time=0;
 t.mock.method(performance,'now',()=>time);
 t.mock.timers.enable({apis:['setTimeout']});
 const animals=[{id:'a',species:'hyena',status:'entering'},{id:'b',species:'lion',status:'entering'},{id:'c',species:'rhino',status:'entering'}],state={raid:{animals}},calls=[],bank={tick(){},dispose(){}};
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:bank,walkRetryDelay:5,pipelineAdmission:{prepare:async()=>{}},bakedRunBank:{get(species){calls.push(species);return species==='rhino'?Promise.resolve({}):Promise.reject(Error('unavailable'));}},createAnimal:()=>({root:new Group(),update(){this.root.visible=true;},async installBakedRun(){throw Error('admission failed');},dispose(){}})});
 try{roster.sync();await flush();await flush();animals.splice(1,1);roster.sync();
  for(const delay of [5,10,20,100]){
   time+=delay;t.mock.timers.tick(delay);await flush();
  }
  assert.equal(calls.filter(x=>x==='hyena').length,4);assert.equal(calls.filter(x=>x==='lion').length,1);assert.equal(calls.filter(x=>x==='rhino').length,1);assert.equal(roster.get('a').root.visible,true);}finally{roster.dispose();}
});

test('leaving a running state cancels a pending run download retry',async()=>{
 const entity={id:'a',species:'hyena',status:'entering'},state={raid:{animals:[entity]}},bank={tick(){},dispose(){}};let attempts=0;
 const roster=createWebGpuAnimalRoster({scene:{},residency:{},state,assetBank:bank,walkRetryDelay:30,pipelineAdmission:{prepare:async()=>{}},bakedRunBank:{get(){attempts++;return Promise.reject(Error('temporary'));}},createAnimal:()=>({root:new Group(),update(){this.root.visible=true;},dispose(){}})});
 try{roster.sync();await flush();await flush();entity.status='attacking';roster.sync();await new Promise(resolve=>setTimeout(resolve,100));assert.equal(attempts,1);assert.equal(roster.get('a').root.visible,true);}finally{roster.dispose();}
});
