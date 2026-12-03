// QA-only overlays. Run with Node 20 in the checkout under test, using a
// disposable browser context. No saved slots or production sources are edited.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {createServer} from 'vite';
import {firstStrikePreparation,firstStrikeTiming,matchesFirstStrikeAdmission,matchesRaidAdmission,observeStrikePipelineCompile,raidAdmissionTiming} from './first-strike-witness.mjs';
import {WILD_ENGINE_WORLD_VERSION} from '../../src/world/wild-engine/world-version.js';

const [fixture,output,playwright,mode='error']=process.argv.slice(2);
if(!fixture||!output||!playwright||!['error','silent','unstamped','mutation','gate','gate-loss','gate-resume'].includes(mode))throw Error('Usage: node audit-staged-harvest-recovery.mjs <checkpoint.json> <report.json> <playwright-core path> [error|silent|unstamped|mutation|gate|gate-loss|gate-resume]');
const gateResume=mode==='gate-resume',gateLoss=mode==='gate-loss'||gateResume,gateMode=mode==='gate'||gateLoss;
const throughRaid=process.env.QA_GATE_RAID==='1';
const firstRouteOnly=process.env.QA_GATE_FIRST_ROUTE==='1';
const hostedPacing=process.env.QA_ROUTE_HOSTED_PACING==='1';
const unheldRouteFence=process.env.QA_ROUTE_UNHELD_FENCE==='1';
const movingGatePause=process.env.QA_GATE_MOVING_PAUSE==='1';
const movingGateSpeed=process.env.QA_GATE_MOVING_SPEED==='1';
const mixedOpening=process.env.QA_MIXED_OPENING_PAUSE==='1';
const mixedSettledBoot=process.env.QA_MIXED_SETTLED_BOOT==='1';
const ordinaryMixedBoot=process.env.QA_MIXED_ORDINARY_BOOT==='1';
const ordinaryMixedRaid=process.env.QA_MIXED_ORDINARY_RAID==='1';
const mixedLiveCut=process.env.QA_MIXED_LIVE_CUT;
const pacedLiveCut=process.env.QA_MIXED_PACED_LIVE_CUT==='1';
const mixedTerminalGate=process.env.QA_MIXED_TERMINAL_GATE==='1';
const liveStrikeTrace=process.env.QA_MIXED_COMPARE_STRIKE==='1';
const strikeSurfaceTrace=process.env.QA_MIXED_STRIKE_SURFACE==='1';
const strikePipelineTrace=process.env.QA_MIXED_STRIKE_PIPELINES==='1';
const strikePipelineOwners=process.env.QA_MIXED_STRIKE_PIPELINE_OWNERS==='1';
const dismissTerminalTutorial=process.env.QA_MIXED_TERMINAL_TUTORIAL_DISMISS==='1';
if(liveStrikeTrace&&(!mixedLiveCut&&!ordinaryMixedRaid||firstRouteOnly))throw Error('QA_MIXED_COMPARE_STRIKE requires a live capture or ordinary mixed raid');
if(strikeSurfaceTrace&&!liveStrikeTrace)throw Error('QA_MIXED_STRIKE_SURFACE requires QA_MIXED_COMPARE_STRIKE');
if(strikePipelineTrace&&!strikeSurfaceTrace)throw Error('QA_MIXED_STRIKE_PIPELINES requires QA_MIXED_STRIKE_SURFACE');
if(strikePipelineOwners&&!strikePipelineTrace)throw Error('QA_MIXED_STRIKE_PIPELINE_OWNERS requires QA_MIXED_STRIKE_PIPELINES');
if(dismissTerminalTutorial&&!mixedTerminalGate)throw Error('QA_MIXED_TERMINAL_TUTORIAL_DISMISS requires QA_MIXED_TERMINAL_GATE');
if(mixedTerminalGate&&!mixedLiveCut&&!ordinaryMixedRaid)throw Error('QA_MIXED_TERMINAL_GATE requires a complete mixed raid');
if(pacedLiveCut&&!mixedLiveCut)throw Error('QA_MIXED_PACED_LIVE_CUT requires QA_MIXED_LIVE_CUT');
if(mixedLiveCut!==undefined&&(!mixedLiveCut||mode!=='gate'||ordinaryMixedBoot||mixedSettledBoot||mixedOpening||movingGatePause||movingGateSpeed))
 throw Error('QA_MIXED_LIVE_CUT requires a separate pre-raid gate control and a checkpoint output path');
if(ordinaryMixedRaid&&!ordinaryMixedBoot)throw Error('QA_MIXED_ORDINARY_RAID requires QA_MIXED_ORDINARY_BOOT');
if(ordinaryMixedBoot&&!mixedSettledBoot)throw Error('QA_MIXED_ORDINARY_BOOT requires QA_MIXED_SETTLED_BOOT');
const mixedBootstrap=mixedOpening||mixedSettledBoot;
const mixedFinish=process.env.QA_MIXED_OPENING_FINISH;
const mixedStrikeOnly=process.env.QA_MIXED_FIRST_STRIKE==='1';
if(mixedStrikeOnly&&!mixedFinish)throw Error('QA_MIXED_FIRST_STRIKE requires QA_MIXED_OPENING_FINISH');
const unheldStrike=process.env.QA_MIXED_UNHELD_STRIKE==='1';
if(unheldStrike&&!mixedFinish)throw Error('QA_MIXED_UNHELD_STRIKE requires QA_MIXED_OPENING_FINISH');
if(mixedFinish!==undefined&&(!mixedOpening||!['pause','control'].includes(mixedFinish)))
 throw Error('QA_MIXED_OPENING_FINISH requires QA_MIXED_OPENING_PAUSE and pause or control');
if(hostedPacing&&!firstRouteOnly)throw Error('QA_ROUTE_HOSTED_PACING requires QA_GATE_FIRST_ROUTE');
if(unheldRouteFence&&!firstRouteOnly)throw Error('QA_ROUTE_UNHELD_FENCE requires QA_GATE_FIRST_ROUTE');
const firstStrikeOnly=process.env.QA_GATE_FIRST_STRIKE==='1',traceRaid=throughRaid||firstStrikeOnly||firstRouteOnly;
if(movingGatePause&&(mode!=='gate'||traceRaid))throw Error('QA_GATE_MOVING_PAUSE requires a focused gate control');
if(movingGateSpeed&&(mode!=='gate'||traceRaid||movingGatePause))throw Error('QA_GATE_MOVING_SPEED requires a separate focused gate control');
if(mixedOpening&&(mode!=='gate'||traceRaid||movingGatePause||movingGateSpeed))throw Error('QA_MIXED_OPENING_PAUSE requires a separate gate control');
if(mixedSettledBoot&&(mode!=='gate'||mixedOpening||traceRaid||movingGatePause||movingGateSpeed))throw Error('QA_MIXED_SETTLED_BOOT requires a separate gate control');
if(traceRaid&&!['gate','gate-resume'].includes(mode))throw Error('Raid tracing requires gate or gate-resume');
if([throughRaid,firstStrikeOnly,firstRouteOnly].filter(Boolean).length>1)throw Error('Select full raid, first strike or first route');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',timeout:120000}).trim();
const revision=git('rev-parse','HEAD');
console.log(`Checking tracked files at ${revision.slice(0,9)}`);
const trackedChanges=git('status','--porcelain','-uno');
if(trackedChanges)throw Error('Run the audit from a clean checkout of the revision to qualify');
const raw=readFileSync(fixture),game=JSON.parse(raw),actor=game.workers.find(w=>w.nativeTaskAction?.kind==='harvest');
const gate=gateMode?game.structures.find(s=>s.gate&&s.gateOpen>0):null;
const openingMotor=mixedOpening?game.workerNativeAuthorityCheckpoint?.raidFlight?.homeOpening?.motors[0]:null;
const savedFlight=game.workerNativeAuthorityCheckpoint?.raidFlight;
if(mixedLiveCut)assert(gate?.gateOpen===1&&!game.raid&&!game.pauses.length&&game.workers.length===1&&
 game.workers[0].status==='returning'&&game.workers[0].nativeRouteAdmission==='native-home'&&game.nightPlan?.at>game.time,
 'Expected an acquired civil Home before the night raid');
else if(mixedSettledBoot)assert(gate?.gateOpen===1&&savedFlight?.version===1&&savedFlight.homePath?.length&&
 !savedFlight.homeOpening&&!savedFlight.retreat&&!savedFlight.strike&&game.workers.length===1&&game.raid?.animals.length===1&&!game.pauses.length,
 'Expected a saved acquired mixed flight with a settled open gate');
else if(mixedOpening)assert(gate&&game.workers.length===1&&game.raid?.animals.length===1&&!game.pauses.length&&
 openingMotor?.gateId===Number(gate.id.split('-').at(-1))&&openingMotor.target===1&&openingMotor.end>game.elapsed+.15&&gate.gateOpen<1,
 'Expected a saved mixed flight with a partial opening');
else if(gateMode)assert(gate&&game.workers.length>0&&game.workers.every(w=>w.status==='home')&&!game.raid&&!game.pauses.length,'Expected a closing gate with all workers at home');
else assert(actor,'Expected a native Harvest checkpoint');
// Derive a disposable night policy fixture at the same native elapsed time.
// Leave more than one full motor period before any possible raid or day change.
const gateSpeedFixture=movingGateSpeed?{originalTime:game.time,time:320,nightPlan:{done:true}}:null;
if(gateSpeedFixture){
 assert.ok(game.time<300&&game.nightPlan===null&&game.dayPlan?.done&&gate.gateOpen>.6);
 game.time=gateSpeedFixture.time;game.nightPlan=gateSpeedFixture.nightPlan;
}
// Older local QA exports predate the public wrapper tag. Leave the fixture
// and its native checkpoint untouched; add the tag only to the disposable load.
const addedWorldVersion=gateMode&&game.wildEngineWorldVersion===undefined;
if(addedWorldVersion)game.wildEngineWorldVersion=WILD_ENGINE_WORLD_VERSION;
const channel='staged-harvest-'+randomUUID(), ch=JSON.stringify(channel);
function inject(code,anchor,replacement){
 assert.equal(code.split(anchor).length,2,`Missing or ambiguous QA hook: ${anchor}`);
 return code.replace(anchor,replacement);
}
const app='src/app/main.js',worker='src/simulation/simulation-authority-worker.js',host='src/simulation/worker-runtime-host.js',windowRuntime='src/simulation/worker-hosted-runtime.js',draw='src/rendering/remote-webgpu-host.js',resources='src/simulation/native-resource-preparation-client.js',reveal='src/app/worker-loading-reveal.js';
const actorId=actor?Number(actor.id.split('-').at(-1)):null;
const broadcast=`const stagedAudit=new BroadcastChannel(${ch}); const auditSend=(kind,value)=>stagedAudit.postMessage({kind,...value});\n`;
const production='src/simulation/native-intent-production.js';
const runtimeClock='src/simulation/worker-game-runtime.js',authorityClient='src/simulation/simulation-authority-client.js';
const routeSurface='src/rendering/webgpu-world-surface.js',routeAdmission='src/world/native-resource-admission.js';
const pipelineAdmission='src/rendering/webgpu-pipeline-admission.js';
const strikePipelineOwner='globalThis.stagedAuditStrikePipelineOwners';
function traceStrikeSurface(source){
 const mark=stage=>`strikeSurface('${stage}');`;
 const instrument=kind=>`const strikeSurface=(stage)=>{if(${kind}===27&&resources.reference.purpose==='center')
  auditSend('strike-surface',{stage,boundary:resources.worldBoundary,actorId:resources.reference.actorId,
    requestSequence:resources.reference.requestSequence,sequence:stream.status().sequence,at:performance.timeOrigin+performance.now()});};`;
 const wrapper='const resources=copyNativeAnimalCropProposal(input,kind);';
 const entry='if(encounterRetreat&&(crop!==26';
 source=inject(source,wrapper,[wrapper,instrument('kind'),mark('request-received')].join('\n'));
 source=inject(source,entry,[instrument('crop'),mark('surface-entry'),entry].join('\n'));
 for(const [anchor,stage,after=false] of [
  ['await waitNativePublication(minSequence,callerSignal??new AbortController().signal);\n   // A confirmed publication','source-applied'],
  ["if(crop===27&&resources.reference.purpose==='center')await settlements.prepareCenterStrike",'gate-owners-ready'],
  ["await settlements.prepareCenterStrike(resources.reference.targetId,callerSignal);",'center-ready',true],
  ["if(!gateOwnersReady())throw Error('Native gate owner lost admission before preparation');",'publication-held',true],
  ['participants.unshift(await roster.prepareAnimalCrop','terrain-ready'],
  ['const pickup=consequence&&motionRef(resources).sourceAction','rig-ready'],
  ['try{await remoteGpu.whenFrameSettled(crop===27','tickets-ready'],
  ["if(!current()||participants.some(participant=>!participant.valid())||tickets.some(ticket=>!ticket.valid()))throw Error('Native gate changed before frame capture');",'previous-frame-settled'],
  ["if(!rendered)throw Error('Native prepared scene is not ready');preparedSequence=stream.status().sequence;",'scene-recorded',true],
  ['preparedFrame=await capturing;}catch(error){remoteGpu.cancelFrame();throw error;}','packet-ready'],
 ]){
  if(stage==='source-applied'){
   source=inject(source,anchor,anchor.replace('\n','\n   '+mark(stage)+'\n'));
  }else if(stage==='packet-ready'){
   source=inject(source,anchor,anchor.replace('capturing;}','capturing;'+mark(stage)+'}'));
  }else source=inject(source,anchor,after?anchor+'\n'+mark(stage)+'\n':mark(stage)+'\n'+anchor);
 }
 if(!strikePipelineTrace)return source;
 source=inject(source,'async function prepareFrame(){\n    for(;;){','async function prepareFrame(){\n    let ticketSerial=0;\n    for(;;){');
 const ticket='tickets[i]=await pipelineAdmission.prepareTicket(requests[i].object,requests[i].options);';
 return inject(source,ticket,`{
  const {object,options}=requests[i],owners=${strikePipelineOwner}??=new WeakMap();
  const trace=crop===27&&resources.reference.purpose==='center'&&options.signal?{boundary,actorId:resources.reference.actorId,
    requestSequence:resources.reference.requestSequence,ticketIndex:i,ticketSerial:++ticketSerial,root:object.id,nextPass:0,
    materials:options.materialAlternatives.map(({material})=>material.name||material.type)}:null;
  const markTicket=step=>auditSend('strike-pipeline',{step,...trace,at:performance.timeOrigin+performance.now()});
  if(trace){owners.set(options.signal,trace);markTicket('ticket-requested');}
  try{${ticket}if(trace)markTicket('ticket-ready');}finally{if(trace)owners.delete(options.signal);}
 }`);
}
function traceStrikePipelines(source){
 const owner=signal=>`${strikePipelineOwner}?.get(${signal})`;
 const mark=(step,fields='')=>`strikePipeline('${step}'${fields?','+fields:''});`;
 const logger=`function strikePipelineEvent(trace,step,details){
  if(trace)auditSend('strike-pipeline',{step,...trace,...details,at:performance.timeOrigin+performance.now()});
 }\n`;
 for(const [anchor,added] of [
  ['queue.push(item);',`strikePipelineEvent(${owner('item.signal')},'enqueued',{ahead:queue.length,active,inflightCompiles});`],
  ['if(selected===native)nativeBurst',`strikePipelineEvent(${owner('item.signal')},'dequeued',{});`],
  ['const post=pendingFramePost?.();',`const strikePipeline=(step,details)=>strikePipelineEvent(${owner('item.signal')},step,details);`],
  ['if(closed||item.version!==generation||item.signal?.aborted)throw new DOMException',mark('prior-post-cleared')],
 ])source=inject(source,anchor,added+'\n'+anchor);
 const execute='  const rootsAt=parent=>batchRoots.every(root=>root.parent===parent);';
 source=inject(source,execute,`  const trace=${owner('signal')},passId=trace?++trace.nextPass:null;
  const pass=requestedTarget===undefined?'color':'explicit-target';
  const strikePipeline=(step,details)=>strikePipelineEvent(trace,step,{passId,pass,...details});
${execute}`);
 for(const [anchor,step,details] of [
  ['for(const [node] of included)node.visible=true;object.visible=true;pending=withHiddenSource','compile-enter',''],
  ['await waitForCompilation(pending,signal,{serial:true,object});','compile-return',''],
  ['assertBatch();\n    if(isCurrent&&!isCurrent())return;','compile-settled',''],
  ['shadowPending=withMaterialAlternatives','compile-enter',"{pass:'shadow',light:light.id}"],
  ['await waitForCompilation(shadowPending,signal,{serial:true,object});','compile-return',"{pass:'shadow',light:light.id}"],
  ["assertBatch();\n       if(signal?.aborted)",'compile-settled',"{pass:'shadow',light:light.id}"],
 ])source=inject(source,anchor,mark(step,details)+'\n'+anchor);
 if(strikePipelineOwners){
  source=inject(source,' const retirementOwner=new AbortController();',` const animalRoots=globalThis.stagedAuditAnimalPipelineRoots??=new WeakMap();
 const pipelineOrigins=new WeakMap(),admissionCalls=new WeakMap();
 const createPipeline=renderer.backend.createRenderPipeline;
 let recording=null;
 const observeCreation=function(render,promises){
  const result=createPipeline.call(this,render,promises);
  let animal=null;
  for(let parent=render.object;parent&&!animal;parent=parent.parent)animal=animalRoots.get(parent);
  pipelineOrigins.set(render.pipeline,{at:performance.timeOrigin+performance.now(),
   animal:animal??null,mesh:render.object.id,material:render._sourceMaterial?.name??render.material.name,
   recording});
  return result;
 };
 renderer.backend.createRenderPipeline=observeCreation;
 const retirementOwner=new AbortController();
 retirementOwner.signal.addEventListener('abort',()=>{
  if(renderer.backend.createRenderPipeline===observeCreation)renderer.backend.createRenderPipeline=createPipeline;
 },{once:true});`);
  source=inject(source,'queue.push(item);',`if(item.include&&animalRoots.has(item.object)&&!admissionCalls.has(item.include)){
   admissionCalls.set(item.include,{root:item.object.id,stack:new Error().stack.split('\\n').slice(1,8)});
  }
  queue.push(item);`);
  const color='withHiddenSource(()=>sharedSceneLighting?compileWithAdmissionSceneLighting(renderer,object,passCamera,targetScene,()=>renderer.compileAsync(object,passCamera,targetScene)):renderer.compileAsync(object,passCamera,targetScene))';
  const shadow='withMaterialAlternatives(alternatives,()=>withHiddenSource(()=>compileWithAdmissionSceneLighting(renderer,object,light.shadow.camera,targetScene,compileShadow)))';
  source=inject(source,`pending=${color};`,`pending=observeCompile(pass,null,()=>${color});`);
  source=inject(source,`shadowPending=${shadow};`,`shadowPending=observeCompile('shadow',light.id,()=>${shadow});`);
  source=inject(source,"const pass=requestedTarget===undefined?'color':'explicit-target';",`const pass=requestedTarget===undefined?'color':'explicit-target';
  const observeCompile=(pass,light,operation)=>{
   const previous=recording,call=admissionCalls.get(include);
   recording=call?{...call,pass,light}:null;
   try{return trace?.ticketIndex===0?observeStrikePipelineCompile(renderer,operation,
    summary=>auditSend('strike-compile-owners',{...trace,pass,light,...summary,at:performance.timeOrigin+performance.now()}),
    pipeline=>pipelineOrigins.get(pipeline)??null):operation();}
   finally{recording=previous;}
  };`);
  return observeStrikePipelineCompile.toString()+'\n'+logger+source;
 }
 return logger+source;
}
function traceRouteSurface(source){
 const mark=stage=>`if(crop===26&&resources.reference.purpose==='center')auditSend('route-surface',{stage:'${stage}',boundary:resources.worldBoundary,sequence:stream.status().sequence,elapsed:state.elapsed,at:performance.timeOrigin+performance.now()});`;
 const anchors=[
  ["if(encounterRetreat&&(crop!==26",'surface-entry'],
  ["if(crop===27&&resources.reference.purpose==='center')await settlements.prepareCenterStrike",'publication-ready'],
  ['async function prepareFrame(){','participants-ready'],
  ["item.descriptor.phase='ready';\n    }\n    function invalidate(){if(!resumed",'packet-ready'],
 ];
  for(const [anchor,stage] of anchors)source=inject(source,anchor,mark(stage)+'\n'+anchor);
  const rigReady='checkCenterRig?.();';
  if(source.includes(rigReady))source=inject(source,rigReady,`${rigReady}
   if(checkCenterRig)auditSend('route-prehold-rig',{boundary:resources.worldBoundary,sequence:stream.status().sequence,at:performance.timeOrigin+performance.now()});`);
  const packet=stage=>`if(crop===26&&resources.reference.purpose==='center')auditSend('route-packet-stage',{stage:'${stage}',boundary:resources.worldBoundary,sequence:stream.status().sequence,at:performance.timeOrigin+performance.now()});`;
  for(const [anchor,stage] of [
   ['try{await remoteGpu.whenFrameSettled(crop===27','tickets-ready'],
   ['for(const participant of participants)participant.activate();','previous-frame-settled'],
   ["if(!rendered)throw Error('Native prepared scene is not ready');",'scene-recorded'],
   ['preparedFrame=await capturing;','packet-await'],
  ])source=inject(source,anchor,packet(stage)+'\n'+anchor);
  return source;
}
function traceRaidFence(source,{strike=false}={}){
 const mark=stage=>`if(protocol?.motionKind==='animal-crop-${strike?'strike':'route'}'&&preparedMotionTemplate?.purpose==='center')auditSend('${strike?'strike':'route'}-fence',{stage:'${stage}',boundary:preparedWorldBoundary,elapsed:simulationTime(),at:performance.timeOrigin+performance.now()});`;
 for(const [anchor,stage] of [
  ['if(source.waitForMutationOpportunity)await source.waitForMutationOpportunity','opportunity-request'],
  ['const quiescence=protocol?.deferred?source.status()', 'opportunity-ready'],
  ['let consumed=false,commitWindowOpen=true;', 'quiescence-ack'],
 ])source=inject(source,anchor,mark(stage)+'\n'+anchor);
 return source;
}
const intentBridge='src/world/wild-engine/spatial-intent-bridge.js';
const traceWake=process.env.QA_STRIKE_WAKE==='1';
if(traceWake&&!firstStrikeOnly)throw Error('QA_STRIKE_WAKE requires QA_GATE_FIRST_STRIKE');
function traceStrikeWake(source){
 source=inject(source,'function dispatch(retryActor){',`let lastWakeStamp=null;
 function strikeWake(reason,details={}){
  const animals=state.raid?.animals;if(animals?.length!==1)return;
  const actorId=animals[0].id,arrival=globalThis.stagedAuditStrikeArrivals?.get(actorId),
   stamp=JSON.stringify({actorId,arrival,reason,...details});
  if(stamp===lastWakeStamp)return;lastWakeStamp=stamp;
  auditSend('strike-wake',{actorId,reason,sequence:publicationSequence(),elapsed:state.elapsed,
   at:performance.timeOrigin+performance.now(),...details});
 }
 function dispatch(retryActor){`);
 for(const [anchor,body] of [
  ['if(active.awaitingPresentation)return active.promise;',`if(active.awaitingPresentation){strikeWake('awaiting-presentation',{activeKind:active.kind});return active.promise;}`],
  ['return active.promise;\n  }\n  if(quiescence)return Promise.resolve(null);',`strikeWake('active',{activeKind:active.kind});return active.promise;\n  }\n  if(quiescence){strikeWake('quiesced');return Promise.resolve(null);}`],
  ["if(!publication?.status().coherent||publication.status().closed||resources?.status().phase!=='running'||resources.status().pending||resources.status().retained)return Promise.resolve(null);",`const control=publication?.status(),resource=resources?.status();
   if(!control?.coherent||control.closed||resource?.phase!=='running'||resource.pending||resource.retained){
    strikeWake('owner-unavailable',{coherent:!!control?.coherent,closed:!!control?.closed,resourcePhase:resource?.phase??null,
     pending:!!resource?.pending,retained:!!resource?.retained});return Promise.resolve(null);
   }`],
  ['const manifest=terrainManifest();if(!manifest)return Promise.resolve(null);',`const manifest=terrainManifest();if(!manifest){strikeWake('terrain-unavailable');return Promise.resolve(null);}`],
  ['const request=next(retryActor)??(retryActor===null?null:next());if(!request)return Promise.resolve(null);',`const request=next(retryActor)??(retryActor===null?null:next());
   if(!request){strikeWake('no-eligible-request');return Promise.resolve(null);}
   strikeWake('eligible',{requestKind:request.kind,requestSequence:request.requestSequence});`],
 ])source=inject(source,anchor,body);
 return source;
}
function traceStrike(source){
 const requestKind=firstRouteOnly?'animal-crop-route':'animal-crop-strike';
 const rowKind=firstRouteOnly?'route-stage':'strike-stage';
 const emit=`const strikeTrace=(stage,details={})=>{
  if(request.kind==='${requestKind}')auditSend('${rowKind}',{stage,actorId:request.actorId,
   requestSequence:request.requestSequence,sequence:publicationSequence(),elapsed:state.elapsed,
   at:performance.timeOrigin+performance.now(),...details});
 };`;
 source=inject(source,'const wakeKey=request.kind===',`${emit}strikeTrace('dispatch');const wakeKey=request.kind===`);
 source=inject(source,'let preparing=resources[prepare](proposal,',`strikeTrace('prepare',{boundary:proposal.worldBoundary});let preparing=resources[prepare](proposal,`);
 source=inject(source,'if(confirmCropMotion)preparing=preparing.then(handle=>{',`if(request.kind==='${requestKind}')preparing=preparing.then(handle=>{
  strikeTrace('ready',{boundary:handle.preparedWorldBoundary});return handle;
 });
 if(confirmCropMotion)preparing=preparing.then(handle=>{`);
 const binding=firstRouteOnly?'nativeAnimalCropRouteBinding':'nativeAnimalCropStrikeBinding';
 return inject(source,"lastAnimalMotion=result.status==='committed'?",`strikeTrace('admission-result',{status:result.status,boundary:result.${binding}?.reference?.worldBoundary,
   preparedBoundary:result.${binding}?.preparedReference?.worldBoundary});
 lastAnimalMotion=result.status==='committed'?`);
}
let drawSource=readFileSync(draw,'utf8').replaceAll('\r\n','\n');
if(mode==='mutation'||gateMode){
 drawSource=inject(drawSource,'Promise.resolve(device.queue.onSubmittedWorkDone()).then(()=>{\n             if(stopped||failed||nativeMutationHold?.holdId!==message.holdId)return;',`Promise.resolve(device.queue.onSubmittedWorkDone()).then(async()=>{
     if(${gateMode?'message.preparedWorldBoundary':'message.preparedTaskConsequenceTemplate'}&&
         !(${unheldRouteFence}&&message.preparedAnimalCropRouteTemplate?.purpose==='center')&&
         !(${unheldStrike}&&message.preparedAnimalCropStrikeTemplate?.purpose==='center')){
    const boundary=message.preparedWorldBoundary,holdId=message.holdId,at=absoluteNow();
    auditSend('mutation-drained-held',{boundary,holdId,at});
    await new Promise(resolve=>setTimeout(resolve,500));
    if(!stopped&&!failed&&nativeMutationHold?.holdId===holdId)auditSend('mutation-ack',{boundary,holdId,at:absoluteNow()});
   }
   if(stopped||failed||nativeMutationHold?.holdId!==message.holdId)return;`);
 drawSource=inject(drawSource,'metrics.nativeMutationReleasedAt=absoluteNow();',`metrics.nativeMutationReleasedAt=absoluteNow();
    if(${gateMode?'message.committed&&message.worldBoundary':'message.nativeConsequences?.length'})auditSend('mutation-release',{boundary:message.worldBoundary,holdId:message.holdId,at:absoluteNow()});`);
  if(gateMode)drawSource=inject(drawSource,"port.postMessage({ type: 'presented', ...(nativeSubmission?",`if(gateMotionSubmission){seenGateEpochs.add(gateMotionSubmission.worldBoundary.authorityEpoch);auditSend('gate-submitted',{receipt:gateMotionSubmission,at:absoluteNow()});}
         port.postMessage({ type: 'presented', ...(nativeSubmission?`);
}
let authoritySource=readFileSync(worker,'utf8');
function traceRuntimeWait(source){
 source=inject(source,'function pump(){',`let auditLastWait=null;
 function auditRuntimeWait(reason){
  const head=queue[0]?.command?.kind??queue[0]?.kind??null,active=activeItem?.command?.kind??activeItem?.kind??null;
  const stamp=JSON.stringify([reason,head,active]);if(stamp===auditLastWait)return;auditLastWait=stamp;
  auditSend('runtime-dispatch-state',{session,reason,head,active,queuedSteps:queue.reduce((sum,item)=>sum+(item.kind==='steps'?item.count:0),0),at:performance.timeOrigin+performance.now()});
 }
 function pump(){`);
 for(const [anchor,replacement] of [
  ['if(!running||busy||closed||fault||!queue.length)return;','if(!running||busy||closed||fault||!queue.length){if(running&&!closed&&!fault)auditRuntimeWait(!queue.length?\'empty\':\'in-flight\');return;}'],
  ['if(index<0)return;','if(index<0){auditRuntimeWait(\'chunk-owner\');return;}'],
  ['if(!item.cropRecoverySnapshot&&!canDispatch(command))return;','if(!item.cropRecoverySnapshot&&!canDispatch(command)){auditRuntimeWait(\'host-guard\');return;}auditRuntimeWait(\'eligible\');'],
  ['if(result.tutorialUpdate!==undefined)validateTutorialUpdateStatus(result.tutorialUpdate);',`auditSend('runtime-result-received',{session,sequence:result.sequence,command:command.kind,at:performance.timeOrigin+performance.now()});
   if(result.tutorialUpdate!==undefined)validateTutorialUpdateStatus(result.tutorialUpdate);`],
 ])source=inject(source,anchor,replacement);
 return inject(source,'if(steps){const previous=queue.at(-1);',`if(steps){auditSend('step-captured',{session,clockMs:at,steps,at:performance.timeOrigin+performance.now()});const previous=queue.at(-1);`);
}
function traceHostGuard(source){
 // Preserve the short-circuit order; observe the first guard that actually rejected dispatch.
 const clauses=[['terminal-recovery','!nativeRecoveryHold?.awaitingTerminal'],['recovery-fault','!recoveryFault'],
  ['recovery-switch','!recoverySwitching'],['recovery-frozen','(!recoveryFrozen||concurrentRecovery||recoveryVisibilityFlushing)'],
  ['presentation','!visualStream?.blocked()'],['terrain','!client.terrainBlocked?.()'],
  ['terrain-checkpoint','!(command.visualTerrain===true&&(recoveryFrozen&&!recoveryVisibilityFlushing||recoveryJournal?.status().candidate!==null&&recoveryJournal?.status().candidate!==undefined))']];
 const checks=clauses.map(([_,code])=>code).join('&&');
 const body=clauses.map(([reason,code])=>`if(!(${code}))return report('${reason}');`).join('\n');
 return inject(source,'canDispatch:command=>'+checks,`canDispatch:(()=>{let last=null;return command=>{
   const report=reason=>{const stamp=command.kind+':'+reason;if(stamp!==last){last=stamp;
    auditSend('host-dispatch-guard',{session,command:command.kind,reason,at:performance.timeOrigin+performance.now()});}
    return reason==='eligible';};
   ${body}
   if(last!==null){last=null;auditSend('host-dispatch-guard',{session,command:command.kind,reason:'eligible',at:performance.timeOrigin+performance.now()});}
   return true;
  };})()`);
}
function traceVisualPressure(source){
 const decision='return !negotiated||recoveryFailure!==null||!detached&&saturated(queue.status())||candidatePressure||journal?.saturated===true&&journal?.checkpointRetry!==true&&!reserve;';
 source=inject(source,'let projectedSuppressed=[],projectedSequence=0;',
  'let projectedSuppressed=[],projectedSequence=0,auditPressure=null;');
 source=inject(source,'const acknowledgedElapsed=queue.ack(data.sequence);',`if(candidate?.sequence===data.sequence)auditSend('checkpoint-flow',{
  session,stage:'host-ack',sequence:data.sequence,deferred:!!deferred,accepted,at:performance.timeOrigin+performance.now()});
 const acknowledgedElapsed=queue.ack(data.sequence);`);
 return inject(source,decision,`let queueStatus;
  const reason=!negotiated?'negotiating':recoveryFailure!==null?'channel-failure':
   !detached&&saturated(queueStatus=queue.status())?'queue-watermark':candidatePressure?'candidate-pressure':
   journal?.saturated===true&&journal?.checkpointRetry!==true&&!reserve?'journal-saturation':null;
  if(reason!==auditPressure){auditPressure=reason;const at=performance.timeOrigin+performance.now();
   auditSend('visual-pressure',{session,reason,at,detached,queue:queueStatus??null,
    queueWatermarks:{publications:highWatermark,bytes:highWatermarkBytes},
    candidateSequence:candidate?.sequence??null,journal:journal??null,reserve,exhausted});
  }
  return reason!==null;`);
}
function traceCheckpointSurface(source){
 const mark=(stage,sequence,fields='')=>`auditSend('checkpoint-flow',{session,stage:'${stage}',sequence:${sequence},holding:!!hold,at:performance.timeOrigin+performance.now()${fields}});`;
 source=inject(source,'function admitTimeline(item){',`function admitTimeline(item){
  if(!item.replay&&item.data?.publication?.terrainCheckpoint){${mark('surface-receipt', 'item.sequence')}}`);
 source=inject(source,'function commitBody(item){',`function commitBody(item){
  if(item.ack&&item.message.terrainCheckpoint){${mark('surface-commit','item.message.sequence')}}`);
 source=inject(source,"const acknowledge=(fields={})=>port.postMessage({kind:'publicationAck',session,sequence:message.sequence,...fields,...(activation?{waterEnvironmentActivation:activation}:{})});",`const acknowledge=(fields={})=>{
  if(message.terrainCheckpoint){${mark('surface-ack','message.sequence',',deferred:fields.checkpointUnavailable===true')}}
  return port.postMessage({kind:'publicationAck',session,sequence:message.sequence,...fields,...(activation?{waterEnvironmentActivation:activation}:{})});
 };`);
 source=inject(source,'holdReleaseOnInput=releaseOnInput;hold=true;',`holdReleaseOnInput=releaseOnInput;hold=true;${mark('hold-start','receiver.status().sequence')}`);
 return inject(source,'hold=false;holdReleaseOnInput=true;if(held)',`hold=false;holdReleaseOnInput=true;${mark('hold-release','receiver.status().sequence')}if(held)`);
}
if(mode==='mutation'||gateMode){
 authoritySource=inject(authoritySource,'if(execution instanceof Promise)advanceDrawClock?.release();',`if(execution instanceof Promise){
   if(command.kind==='advance')auditSend('advance-await',{sequence:command.sequence,at:performance.timeOrigin+performance.now()});
   advanceDrawClock?.release();
  }`);
 authoritySource=inject(authoritySource,'postMessage(staged?{kind:',`if(data.command.kind==='advance')auditSend('advance-result',{session,sequence:result.sequence,elapsed:result.elapsed,motion:result.centerMotionPublication,at:performance.timeOrigin+performance.now()});
  postMessage(staged?{kind:`);
}
const overlays=new Map([
 ...(firstRouteOnly?[[
  'src/rendering/confirmed-presentation-stream.js',
  broadcast+traceCheckpointSurface(readFileSync('src/rendering/confirmed-presentation-stream.js','utf8')),
 ]]:[]),
 ...(firstRouteOnly?[[
  'src/simulation/visual-publication-stream.js',
  broadcast+traceVisualPressure(readFileSync('src/simulation/visual-publication-stream.js','utf8')),
 ]]:[]),
 ...(firstRouteOnly?[
  [runtimeClock,broadcast+traceRuntimeWait(readFileSync(runtimeClock,'utf8').replaceAll('\r\n','\n'))],
  [authorityClient,broadcast+inject(readFileSync(authorityClient,'utf8'),'worker.postMessage(message,transfer);',`worker.postMessage(message,transfer);
   if(message.kind==='command'&&message.command.kind==='advance')auditSend('advance-dispatch',{session,sequence:message.command.sequence,
    seconds:message.command.seconds,steps:message.command.steps??1,at:performance.timeOrigin+performance.now()});`)],
 ]:[]),
 ...(firstRouteOnly?[
  [routeSurface,broadcast+traceRouteSurface(readFileSync(routeSurface,'utf8').replaceAll('\r\n','\n'))],
  [routeAdmission,broadcast+traceRaidFence(readFileSync(routeAdmission,'utf8'))],
 ]:[]),
 ...(strikeSurfaceTrace?[[routeSurface,broadcast+traceStrikeSurface(readFileSync(routeSurface,'utf8').replaceAll('\r\n','\n'))]]:[]),
 ...(strikePipelineTrace?[[pipelineAdmission,broadcast+traceStrikePipelines(readFileSync(pipelineAdmission,'utf8').replaceAll('\r\n','\n'))]]:[]),
 ...(strikePipelineOwners?[[
  'src/rendering/webgpu-animal-roster.js',inject(readFileSync('src/rendering/webgpu-animal-roster.js','utf8'),
   'if((prepareWalking||prepareWaveLocomotion)&&actor.hasBakedWalking?.()===true)entry.bakeInstalled=true;',
   `const roots=globalThis.stagedAuditAnimalPipelineRoots??=new WeakMap();
    roots.set(actor.root,{id,species:entry.species,status:entry.entity.status,at:state.elapsed});
    if((prepareWalking||prepareWaveLocomotion)&&actor.hasBakedWalking?.()===true)entry.bakeInstalled=true;`),
 ]]:[]),
  ...(mixedFinish||liveStrikeTrace?[[routeAdmission,broadcast+traceRaidFence(readFileSync(routeAdmission,'utf8'),{strike:true})]]:[]),
  ...(traceRaid||mixedFinish||liveStrikeTrace?[[production,broadcast+traceStrike(traceWake?traceStrikeWake(readFileSync(production,'utf8').replaceAll('\r\n','\n')):readFileSync(production,'utf8'))]]:[]),
 ...(traceWake?[[intentBridge,broadcast+`const seenArrival=new Set(),strikeArrivals=globalThis.stagedAuditStrikeArrivals=new Map();\n`+inject(readFileSync(intentBridge,'utf8'),
  'const shieldPolygon=h[23]||0;',`if(mode===2&&purpose==='center'&&h[13]===1){
   const key=actor+':'+h[19];if(!seenArrival.has(key)){
    seenArrival.add(key);strikeArrivals.set('animal-'+actor,h[19]);auditSend('strike-native-arrival',{actorId:'animal-'+actor,requestSequence:h[19],bodyId:h[3],
     executedThrough:h[16],observedElapsed:owningState.elapsed,at:performance.timeOrigin+performance.now()});
   }
  }
  const shieldPolygon=h[23]||0;`)]]:[]),
 ...(gateLoss?[['src/simulation/simulation-authority.js',broadcast+inject(
   readFileSync('src/simulation/simulation-authority.js','utf8'),"throw Error('Closing gate submission changed the frozen clock');",
   `throw Error('Closing gate submission changed the frozen clock');
    if(owner.unattended&&globalThis.stagedAuditGateLoss){
     globalThis.stagedAuditGateLoss=false;
     auditSend('gate-authority-cut',{submission:submitted,lastResultSequence:sequence,elapsed:game.elapsed,at:performance.timeOrigin+performance.now()});
     setTimeout(()=>{throw Error('QA authority loss after first closing gate submission');},0);
     await new Promise(()=>{});
    }`)]]:[]),
 [app,broadcast+inject(inject(inject(inject(readFileSync(app,'utf8'),'void startGame(restored.state,{authorityReplacement:true});',
  `auditSend('replacement-start',{elapsed:restored.elapsed,sequence:checkpoint.sequence}); void startGame(restored.state,{authorityReplacement:true});`),
  'if(loadingToken===loadingGeneration){loadingProgress?.fail(e);',`if(loadingToken===loadingGeneration){auditSend('load-error',{message:String(e?.stack??e)});loadingProgress?.fail(e);`),
  'function cancelLoading(failure=null){',`function cancelLoading(failure=null){if(failure)auditSend('load-error',{message:String(failure?.stack??failure)});`),
  'catch{/* An invalid checkpoint leaves the durable save available. */}',`catch(e){auditSend('replacement-rejected',{message:String(e?.message??e)});}`)+`
 globalThis.stagedAuditLoad=async loaded=>{if(${mode==='unstamped'||gateLoss})await saves.save(loaded);await startGame(loaded);};
globalThis.stagedAuditSaveReceipt=async slotId=>{
 const record=await saves.records(slotId), loaded=await saves.load(slotId);
 const bytes=new TextEncoder().encode(JSON.stringify([record.primary,record.backup??null]));
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
 return {digest,elapsed:loaded.elapsed,slotId:loaded.slotId};
};
  globalThis.stagedAuditState=()=>{const s=world?.hudOnlyConfirmed?world.actorAudio:state;return {screen,starting,elapsed:s?.elapsed,pauses:s?.pauses,gateOpening:state?.structures.find(s=>s.id===${JSON.stringify(gate?.id??null)})?.gateOpen,events:s?.events?.filter(e=>['CropPicked','CrateDelivered'${throughRaid||mixedFinish||ordinaryMixedRaid||mixedLiveCut?",'RaidSpawned','RaidEnded','AnimalLogicalHit','AnimalRetreating','CropHit','WorkerHit'":''}].includes(e.type)),hasRaid:!!s?.raid,runtime:world?.workerRuntime?.status(),gpu:world?.webGpuWorld?.client.status(),notice:document.querySelector('#notices')?.innerText${dismissTerminalTutorial?",tutorialMessage:tutorial?.presentation({record:false})?.id??null":''}};};
  globalThis.stagedAuditSnapshot=async()=>JSON.parse((await world.workerRuntime.submit({kind:'snapshot'})).snapshot);
  ${mixedLiveCut?`globalThis.stagedAuditCaptureFlight=async()=>{
   const result=await world.workerRuntime.submit({kind:'snapshot',nativeAuthorityCheckpoint:true});
   const cut=result.nativeAuthorityCheckpoint?.raidFlight;
   auditSend('mixed-cut-attempt',{elapsed:result.elapsed,sequence:result.sequence,saveAvailable:result.saveAvailable,
    version:cut?.version??null,homeAcquired:!!cut?.homePath?.length,opening:cut?.gate?.opening??null});
   if(!result.saveAvailable||cut?.version!==1||!cut.homePath?.length||cut.gate?.opening!==1||cut.strike||cut.retreat)return null;
   const {prepareWorkerCheckpoint}=await import('/src/persistence/prepare-worker-checkpoint.js');
   return prepareWorkerCheckpoint(result,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
  };`:''}
   ${movingGatePause||mixedOpening?`globalThis.stagedAuditGatePause=value=>world.workerRuntime.submit({kind:value?'pause':'resume',reason:'qa-moving-gate'});`:''}
  ${movingGateSpeed?`globalThis.stagedAuditGateSpeed=async(value)=>{world.workerRuntime.setNightFastForward(value);await stagedAuditSnapshot();};`:''}
  globalThis.stagedAuditDrain=async()=>{const owner=world;await owner.workerRuntime.quiesceNativeIntentProduction();await owner.webGpuWorld.client.dispose();};\n`],
  ...(ordinaryMixedBoot?[['src/app/webgpu-native-startup.js',broadcast+inject(readFileSync('src/app/webgpu-native-startup.js','utf8'),
   'return {frame:frame.sequence,clock,home,animal};','{const witness={frame:frame.sequence,clock,home,animal};auditSend("ordinary-mixed-startup",{...witness,at:performance.timeOrigin+performance.now()});return witness;}')]]:[]),
  [reveal,broadcast+inject(readFileSync(reveal,'utf8'),`if(!current()||world.webGpuWorld!==view)throw new DOMException('Loading reveal cancelled','AbortError');`,
  `if(!current()||world.webGpuWorld!==view){auditSend('reveal-cancel',{current:current(),ownerCurrent:ownerCurrent(),aborted:signal?.aborted,viewChanged:world.webGpuWorld!==view,status:client.status()});throw new DOMException('Loading reveal cancelled','AbortError');}`)],
 [worker,broadcast+`let armed=false; stagedAudit.onmessage=({data})=>{if(data==='arm'){armed=true;${mode==='unstamped'?'globalThis.stagedAuditSkipSeal=true;':''}}${gateLoss?"if(data==='arm-gate-loss'){globalThis.stagedAuditGateLoss=true;auditSend('gate-loss-armed',{session});}":''}};\n`+
    inject(authoritySource,'postMessage(staged?{kind:',`if(armed&&staged){armed=false;auditSend('cut',{sequence:result.sequence,elapsed:result.elapsed,ticket:data.advanceDispatchTicket});${mode==='silent'?"self.close();":`setTimeout(()=>{throw Error(${JSON.stringify(mode==='unstamped'?'QA Harvest loss before shared-result stamp':'QA staged Harvest authority loss')});},0);`}return;}\n  postMessage(staged?{kind:`)],
 ...(mode==='unstamped'?[['src/simulation/authority-result-slot.js',broadcast+inject(
  readFileSync('src/simulation/authority-result-slot.js','utf8'),'Atomics.store(header,0,ticket);',
  `if(globalThis.stagedAuditSkipSeal){auditSend('unsealed-write',{ticket,stamp:Atomics.load(header,0),bytes:Atomics.load(header,1)});return true;}
   Atomics.store(header,0,ticket);`)],['src/simulation/native-intent-control-publication.js',broadcast+inject(
  readFileSync('src/simulation/native-intent-control-publication.js','utf8'),'clockReceipts.set(record.clockSequence,clock);return clock;',
  `clockReceipts.set(record.clockSequence,clock);if(globalThis.stagedAuditSkipSeal)auditSend('direct-clock',{clockSequence:record.clockSequence,committedThrough:record.committedThrough});return clock;`)]]:[]),
  [host,broadcast+`let auditNow=0,auditPacingStart=null;
  let liveClockRelease=null;
  const readLiveClock=()=>liveClockRelease===null?performance.now()/4:liveClockRelease/4+performance.now()-liveClockRelease;
  const readAuditClock=()=>auditNow+(auditPacingStart===null?0:50*Math.floor((performance.now()-auditPacingStart)/100));
  stagedAudit.onmessage=({data})=>{
   if(${pacedLiveCut}&&data==='mixed-live-clock-release'&&liveClockRelease===null){
    liveClockRelease=performance.now();auditSend('mixed-live-clock-released',{at:performance.timeOrigin+liveClockRelease});return;
   }
  if(${hostedPacing}&&data==='route-pacing-start'&&auditPacingStart===null){
   auditPacingStart=performance.now();auditSend('route-pacing-started',{session,clockMs:auditNow,at:performance.timeOrigin+auditPacingStart});return;
  }
  if(${hostedPacing}&&data==='route-pacing-stop'&&auditPacingStart!==null){
   auditNow=readAuditClock();auditPacingStart=null;
   auditSend('route-pacing-stopped',{session,clockMs:auditNow,at:performance.timeOrigin+performance.now()});return;
  }
  if(auditPacingStart!==null)return;
  if(data==='step')auditNow+=50;
  else if(${firstRouteOnly}&&data?.type==='audit-step'){
   auditNow+=50;auditSend('step-received',{session,id:data.id,clockMs:auditNow,at:performance.timeOrigin+performance.now()});
  }
 };\n`+
       inject(inject(inject(inject(firstRouteOnly?traceHostGuard(readFileSync(host,'utf8')):readFileSync(host,'utf8'),'runtime=createWorkerGameRuntime({',pacedLiveCut?'runtime=createWorkerGameRuntime({now:readLiveClock,':ordinaryMixedBoot||mixedLiveCut?'runtime=createWorkerGameRuntime({':'runtime=createWorkerGameRuntime({now:readAuditClock,'),
     'self.onmessage=async({data})=>{',`self.onmessage=async({data})=>{if(data?.kind==='command'&&data.command?.kind==='tutorialCommand')auditSend('host-tutorial',{id:data.id,action:data.command.action,hostFailed});`),
     'const current=runtime?.status();',`const current=runtime?.status();auditSend('host-terminal-state',{current});`),
     "postMessage({kind:'failure',session:failedSession",`auditSend('host-cut',{authorityCut,message:error?.message}); postMessage({kind:'failure',session:failedSession`)],
 [windowRuntime,broadcast+inject(readFileSync(windowRuntime,'utf8'),'if(!exact||!supplied&&',`auditSend('window-cut',{phase,pendingKinds:[...pending.values()].map(p=>p.kind),pendingIds:[...pending.keys()],visualFault:!!visualDispatchFault,checkpointThrough:authorityCheckpointThrough,received:currentStatus().sequence,exact:!!exact,supplied,lostHosted});
  if(!exact||!supplied&&`)],
  [resources,broadcast+inject(readFileSync(resources,'utf8'),"postMessage({kind:'commitNativeGateResources',id,commit});",`
   if(${mixedBootstrap}&&(commit.nativeHomeRouteBinding||commit.nativeAnimalCropRouteBinding))auditSend('mixed-opening-resource-commit',{id,boundary:commit.worldBoundary});
  if(commit.nativeTaskActionBinding?.reference?.request?.sourceRequest?.actorId===${actorId})auditSend('harvest-resources',{boundary:commit.worldBoundary});
  postMessage({kind:'commitNativeGateResources',id,commit});`)],
 [draw,broadcast+`const seenAuditEpochs=new Set(),seenCarry=new Set(),seenGateEpochs=new Set(),seenRaid=new Set(); let maxAuditElapsed=null,maxAuditSequence=null,maxAuditHarvestAge=null,retreatActor=null;\n`+inject(inject(drawSource,'metrics.nativeFrames++;',`if(submitted&&nativeRouteFrame){
   if(${mixedOpening})for(const row of nativeRouteFrame.bindings)if(row.nativeGate)seenGateEpochs.add(row.nativeGate.worldBoundary.authorityEpoch);
   if(${mixedSettledBoot||!!mixedLiveCut})for(const row of nativeRouteFrame.bindings)if(row.nativeHome)seenGateEpochs.add(row.nativeHome.worldBoundary.authorityEpoch);
   if(Number.isFinite(nativeRouteFrame.clockElapsed))maxAuditElapsed=Math.max(maxAuditElapsed??0,nativeRouteFrame.clockElapsed);
  maxAuditSequence=Math.max(maxAuditSequence??0,nativeRouteFrame.sequence);
   if(${traceRaid||!!mixedFinish||ordinaryMixedRaid||!!mixedLiveCut}){
   const rows=nativeRouteFrame.bindings.filter(row=>row.nativeAnimalCrop);
     for(const {nativeAnimalCrop:ref,executionEpoch,semantic,relativeTime} of rows){
     if(semantic!=='relative')continue;
    const key=ref.actorId+':'+ref.purpose+':'+ref.worldBoundary?.ticket;
      if(!seenRaid.has(key)){seenRaid.add(key);auditSend('raid-draw',{ref,executionEpoch,relativeTime,elapsed:nativeRouteFrame.clockElapsed,sequence:nativeRouteFrame.sequence});}
    if(ref.purpose==='retreat')retreatActor=ref.actorId;
   }
   if(retreatActor!==null&&!rows.some(row=>row.nativeAnimalCrop.actorId===retreatActor)){
     auditSend('raid-draw-absent',{actorId:retreatActor,elapsed:nativeRouteFrame.clockElapsed,sequence:nativeRouteFrame.sequence});retreatActor=null;
   }
  }
 }
 if(submitted&&nativeRouteFrame?.worldBoundary){
 const {authorityEpoch}=nativeRouteFrame.worldBoundary;
  const owned=nativeRouteFrame.bindings.find(row=>row.nativeAction?.request?.sourceRequest?.actorId===${actorId});
  if(Number.isFinite(owned?.relativeTime))maxAuditHarvestAge=Math.max(maxAuditHarvestAge??0,owned.relativeTime);
  if(owned&&!seenAuditEpochs.has(authorityEpoch)){seenAuditEpochs.add(authorityEpoch);auditSend('harvest-draw',{authorityEpoch,frame:nativeRouteFrame});}
  if(${mode==='mutation'}&&!seenCarry.has(authorityEpoch)){
   const carry=nativeRouteFrame.bindings.find(row=>row.nativeConsequence?.actorId===${actorId});
   if(carry){seenCarry.add(authorityEpoch);auditSend('carry-draw',{boundary:nativeRouteFrame.worldBoundary,elapsed:nativeRouteFrame.clockElapsed,carry,at:absoluteNow()});}
  }
 } metrics.nativeFrames++;`),'reply(message,{disposed:true});',`reply(message,{disposed:true});auditSend('draw-drained',{harvestEpochs:[...seenAuditEpochs],gateEpochs:[...seenGateEpochs],maxElapsed:maxAuditElapsed,maxSequence:maxAuditSequence,maxHarvestAge:maxAuditHarvestAge});`)]
]);
if(process.env.QA_CHECK_OVERLAYS==='1'){
 for(const [path,source] of overlays){
  execFileSync(process.execPath,['--check','--input-type=module'],{input:source});
  console.log(`Checked ${path}`);
 }
 process.exit(0);
}
process.env.VITE_PRESENTATION_BACKEND='webgpu-worker';
process.env.VITE_WEBGPU_REMOTE_DRAW='true';
process.env.VITE_WEBGPU_NATIVE_WORKER_LIFECYCLE='true';
// Vite uses its worker plugin pipeline independently of the window pipeline.
const overlay=()=>({name:'staged-harvest-audit',enforce:'pre',transform(_code,id){
 const path=id.replaceAll('\\','/').split('?')[0];
 for(const [suffix,code] of overlays)if(path.endsWith('/'+suffix))return code;
}});
const server=await createServer({cacheDir:'.cache/staged-harvest-vite',
 // Vite treats port 0 as its default; permit its normal occupied-port retry.
 server:{host:'127.0.0.1',strictPort:false,hmr:false},
 optimizeDeps:{noDiscovery:true,include:['three','three/webgpu','three/tsl','three/src/math/Matrix4.js','three/src/math/Vector3.js',
  'three/src/constants.js','three/src/math/Frustum.js','three/src/nodes/core/NodeUtils.js','three/src/math/Quaternion.js','three/addons/libs/ktx-parse.module.js']},
 plugins:[overlay()],worker:{plugins:()=>[overlay()]}});
const {chromium}=createRequire(import.meta.url)(resolve(playwright));
const notes=[],errors=[];
let browser,page,stage='startup';
const report={revision,mode,throughRaid,...(hostedPacing?{clockSource:'hosted-50ms-per-100ms'}:{}),...(firstRouteOnly?{routeFenceDelayMs:unheldRouteFence?0:500}:{}),fixtureSha256:createHash('sha256').update(raw).digest('hex'),...(addedWorldVersion?{addedWorldVersion:WILD_ENGINE_WORLD_VERSION}:{}),ok:false,notes,errors};
try{
 await server.listen();
 const {port}=server.httpServer.address();
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-webgpu']});
 page=await browser.newPage({viewport:{width:1024,height:768},reducedMotion:'reduce'});
 await page.exposeFunction('recordStagedAudit',event=>notes.push(event));
 await page.addInitScript(name=>{window.stagedAuditPort=new BroadcastChannel(name);stagedAuditPort.onmessage=({data})=>recordStagedAudit(data);},channel);
 page.on('pageerror',error=>errors.push(String(error)));
 page.on('console',entry=>{if(entry.type()==='error'&&errors.length<30)errors.push(entry.text());});
 page.on('response',response=>{if(response.status()>=400&&errors.length<30)errors.push(`${response.status()} ${response.url()}`);});
 await page.goto(`http://127.0.0.1:${port}/?qa-seed=714&qa-worker-game&qa-webgpu-world&qa-webgpu-picking&qa-webgpu-causal-input&wildEngineThreads=0`,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>!!window.stagedAuditLoad,undefined,{timeout:30000});
 await page.evaluate(loaded=>{stagedAuditLoad(loaded).catch(error=>recordStagedAudit({kind:'load-error',message:String(error)}));},game);
 let stepId=0;
 async function wait(label,find,{step=false,ms=90000}={}){
  stage=label;console.log(label);
  const until=Date.now()+ms;
  while(Date.now()<until){
   const failure=notes.find(note=>note.kind==='load-error');if(failure)throw Error(failure.message);
   const match=await find();if(match)return match;
   if(step)await page.evaluate(id=>{
    if(id===null){stagedAuditPort.postMessage('step');return;}
    const at=performance.timeOrigin+performance.now();
    stagedAuditPort.postMessage({type:'audit-step',id});
    void recordStagedAudit({kind:'step-requested',id,at});
   },firstRouteOnly?++stepId:null);
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error(`Timed out: ${label}`);
 }
 const published=new Set();
 async function harvestDraw(otherEpoch){
  const s=await page.evaluate(()=>stagedAuditState());
  const acquire=notes.find(n=>n.kind==='harvest-resources'&&n.boundary.authorityEpoch!==otherEpoch);
  // The reveal is waiting for this publication, so it must happen while loading.
  if(acquire&&s.runtime?.running&&!published.has(acquire.boundary.authorityEpoch)){
   published.add(acquire.boundary.authorityEpoch);
   await page.evaluate(()=>stagedAuditSnapshot());
  }
  if(s.screen==='game')return notes.find(n=>n.kind==='harvest-draw'&&n.authorityEpoch!==otherEpoch);
 }
 async function inspectFirstRoute(){
  if(hostedPacing){
   await page.evaluate(()=>stagedAuditPort.postMessage('route-pacing-start'));
   await wait('Hosted starts the Route26 clock',()=>notes.find(n=>n.kind==='route-pacing-started'),{ms:5000});
  }
  const draw=await wait('first center Route26 and its admission receipt',async()=>{
   const s=await page.evaluate(()=>stagedAuditState());if(s.runtime?.fault)throw Error(s.runtime.fault);
   const frame=notes.find(n=>n.kind==='raid-draw'&&n.ref.kind===26&&n.ref.purpose==='center');
   if(frame&&notes.some(n=>n.kind==='route-stage'&&matchesRaidAdmission(frame,n,26)))return frame;
  },{step:!hostedPacing,ms:300000});
  if(hostedPacing){
   await page.evaluate(()=>stagedAuditPort.postMessage('route-pacing-stop'));
   await wait('Hosted freezes the Route26 clock',()=>notes.find(n=>n.kind==='route-pacing-stopped'),{ms:5000});
  }
  const stages=notes.filter(n=>n.kind==='route-stage'&&n.actorId==='animal-'+draw.ref.actorId&&n.requestSequence===draw.ref.requestSequence);
  const boundary=draw.ref.worldBoundary;
  const phases=await wait('Route26 surface and fence marks',()=>{
    const rows=notes.filter(n=>['route-surface','route-fence','route-packet-stage'].includes(n.kind)&&
    n.boundary?.authorityEpoch===boundary.authorityEpoch&&n.boundary.nativeSession===boundary.nativeSession&&
    n.boundary.ticket===boundary.ticket&&n.boundary.effectiveTime===boundary.effectiveTime);
    if(['surface-entry','publication-ready','participants-ready','tickets-ready','previous-frame-settled','scene-recorded','packet-await',
     'packet-ready','opportunity-request','opportunity-ready','quiescence-ack']
     .every(stage=>rows.some(n=>n.stage===stage)))return rows;
  },{ms:5000});
   const injectedFence=notes.filter(n=>['mutation-drained-held','mutation-ack'].includes(n.kind)&&
    n.boundary?.authorityEpoch===boundary.authorityEpoch&&n.boundary.nativeSession===boundary.nativeSession&&n.boundary.ticket===boundary.ticket&&
    n.boundary.effectiveTime===boundary.effectiveTime);
   if(unheldRouteFence)assert.equal(injectedFence.length,0,'Route26 still used the injected fence delay');
   else{
    const [held,ack]=injectedFence;
    assert.ok(injectedFence.length===2&&held.kind==='mutation-drained-held'&&ack.kind==='mutation-ack'&&held.holdId===ack.holdId&&
     ack.at-held.at>=450,'Missing configured Route26 fence delay');
   }
   return {draw,stages,timing:raidAdmissionTiming({draw,stages},26),phases,injectedFence};
 }
 async function inspectFirstStrike(){
  const draw=await wait('first Strike27 and its admission receipt',async()=>{
   const s=await page.evaluate(()=>stagedAuditState());if(s.runtime?.fault)throw Error(s.runtime.fault);
   const frame=notes.find(n=>n.kind==='raid-draw'&&n.ref.kind===27);
   if(frame&&notes.some(n=>n.kind==='strike-stage'&&matchesFirstStrikeAdmission(frame,n)))return frame;
  },{step:true,ms:300000});
  const actor='animal-'+draw.ref.actorId;
  const stages=notes.filter(n=>n.kind==='strike-stage'&&n.actorId===actor&&n.requestSequence===draw.ref.requestSequence);
   const timing=firstStrikeTiming({draw,stages});
   if(!traceWake)return {draw,stages,timing};
   const arrival=await wait('native arrival observed for Strike27 source',()=>notes.find(n=>n.kind==='strike-native-arrival'&&
    n.actorId===actor&&n.requestSequence===draw.ref.requestSequence),{ms:5000});
   assert.equal(arrival.bodyId,draw.ref.bodyId);
   assert.ok(arrival.executedThrough<=timing.dispatch,'Arrived source exceeds the dispatch clock');
   const wakes=notes.filter(n=>n.kind==='strike-wake'&&n.actorId===actor&&n.elapsed<=timing.dispatch);
   assert.ok(wakes.some(n=>n.reason==='eligible'&&n.requestKind==='animal-crop-strike'&&n.requestSequence===arrival.requestSequence));
   return {draw,stages,timing,arrival,wakes};
 }
  async function finishGateRaid({restored=null,live=null}={}){
   const before=new Set(game.events.map(e=>e.id));
   const cohort=restored??live,actor=cohort?.animal.nativeAnimalCrop.actorId;
   const findAbsence=()=>notes.find(n=>n.kind==='raid-draw-absent'&&(actor===undefined||n.actorId===actor));
  await wait('first raid ends and the retreating animal leaves Draw',async()=>{
   const s=await page.evaluate(()=>stagedAuditState());if(s.runtime?.fault)throw Error(s.runtime.fault);
    return !s.hasRaid&&s.events?.some(e=>e.type==='RaidEnded'&&!before.has(e.id))&&findAbsence();
   },{ms:300000,step:!cohort});
   let terminalGate;
   if(cohort&&mixedTerminalGate){
    const absence=findAbsence(),gateId=Number(gate.id.split('-').at(-1)),epoch=cohort.clock.authorityEpoch;
    let tutorialDismissed=false;
    const finishTutorialPause=async s=>{
     if(!dismissTerminalTutorial||tutorialDismissed||s.tutorialMessage!=='magic.multiply'||
        s.pauses?.length!==1||s.pauses[0]!=='tutorial-action')return;
     const close=page.locator('#guardian-root[aria-hidden="false"] .tutorial-close');
     if(!await close.isVisible())return;
     await close.click({timeout:2000});
     notes.push({kind:'terminal-tutorial-dismissed',message:s.tutorialMessage,elapsed:s.runtime.confirmedElapsed,
      publication:s.runtime.confirmedSequence});
     tutorialDismissed=true;
    };
    const submission=await wait('post-raid closing motor submits in Draw',async()=>{
     const accepted=notes.find(n=>n.kind==='gate-submitted'&&n.receipt.worldBoundary.authorityEpoch===epoch&&
      n.receipt.gateIds.includes(gateId)&&n.receipt.sequence>=absence.sequence&&n.receipt.elapsed>=absence.elapsed);
     if(accepted)return accepted;
     if(dismissTerminalTutorial)await finishTutorialPause(await page.evaluate(()=>stagedAuditState()));
    },{ms:20000});
    terminalGate=await wait('post-raid closing reaches the same confirmed endpoint',async()=>{
     const s=await page.evaluate(()=>stagedAuditState());
     if(s.runtime?.fault)throw Error(s.runtime.fault);
     if(s.hasRaid)throw Error('Another raid began before the terminal gate cut');
     await finishTutorialPause(s);
     if(s.runtime?.confirmedElapsed<submission.receipt.elapsed+.6-1e-9)return null;
     const snapshot=await page.evaluate(()=>stagedAuditSnapshot());
     if(snapshot.raid)throw Error('Another raid began before the terminal gate cut');
     return snapshot.structures.find(row=>row.id===gate.id)?.gateOpen===0?
      {submission,elapsed:snapshot.elapsed,opening:0}:null;
    },{ms:20000});
   }
   const final=await page.evaluate(()=>stagedAuditSnapshot());
  const events=final.events.filter(e=>!before.has(e.id)&&['RaidSpawned','RaidEnded','AnimalLogicalHit','AnimalRetreating','CropHit','WorkerHit'].includes(e.type));
  const of=type=>events.filter(e=>e.type===type);
  const hits=of('AnimalLogicalHit');
   assert.equal(of('RaidSpawned').length,restored?0:1);assert.equal(of('RaidEnded').length,1);assert.equal(hits.length,2);
  assert.equal(new Set(hits.map(e=>e.attackId)).size,2);assert.ok(hits.every(e=>e.targetId==='structure-2'));
  assert.equal(of('CropHit').length+of('WorkerHit').length,0);
  const hp=final.structures.find(s=>s.id==='structure-2').hp,workerIds=value=>value.workers.map(w=>[w.id,w.personId,w.status]);
  const crops=value=>value.plants.filter(p=>p.alive).map(p=>p.id).sort();
   assert.equal(hp,560);assert.deepEqual(crops(final),crops(game));
    const expectedWorkers=workerIds(game).map(row=>cohort?[row[0],row[1],'home']:row);
   assert.deepEqual(workerIds(final),expectedWorkers);
    if(cohort)assert.deepEqual(final.workers.map(w=>w.hits),game.workers.map(w=>w.hits));
   assert.deepEqual(final.ledger,game.ledger);
   const gateOpening=final.structures.find(s=>s.id===gate.id).gateOpen;
    if(cohort&&!terminalGate)assert.ok(Number.isFinite(gateOpening)&&gateOpening>=0&&gateOpening<=1);else assert.equal(gateOpening,0);
   const draw=notes.filter(n=>n.kind==='raid-draw'&&(actor===undefined||n.ref.actorId===actor)),absence=findAbsence();
   const retreat=draw.find(n=>n.ref.purpose==='retreat');assert.ok(retreat&&retreat.ref.actorId===absence.actorId);
    if(cohort){
    assert.deepEqual(draw.map(n=>[n.ref.kind,n.ref.purpose]),[[26,'center'],[27,'center'],[26,'center'],[27,'center'],[26,'retreat']]);
     assert.ok(draw.every(n=>n.ref.bodyId===cohort.animal.nativeAnimalCrop.bodyId&&n.ref.worldBoundary.authorityEpoch===cohort.clock.authorityEpoch&&
     Number.isFinite(n.executionEpoch)&&n.executionEpoch<=n.elapsed&&n.elapsed<=absence.elapsed&&n.relativeTime===0));
   }
    let firstStrike;
    if(cohort&&liveStrikeTrace){
     const strike=draw.find(n=>n.ref.kind===27),b=strike.ref.worldBoundary;
     firstStrike=await wait('correlate first Strike27 with its admission and Draw fence',()=>{
      const stages=notes.filter(n=>n.kind==='strike-stage'&&n.actorId===`animal-${actor}`&&n.requestSequence===strike.ref.requestSequence);
      if(!stages.some(n=>matchesFirstStrikeAdmission(strike,n)))return null;
      const fence=notes.filter(n=>n.kind==='strike-fence'&&['version','authorityEpoch','nativeSession','ticket','effectiveTime'].every(k=>n.boundary?.[k]===b[k]));
      if(!['opportunity-request','opportunity-ready','quiescence-ack'].every(stage=>fence.some(n=>n.stage===stage)))return null;
      const timing=firstStrikeTiming({draw:strike,stages});
      const request=fence.find(n=>n.stage==='opportunity-request'),ready=fence.find(n=>n.stage==='opportunity-ready'),ack=fence.find(n=>n.stage==='quiescence-ack');
      const matches=n=>['version','authorityEpoch','nativeSession','ticket','effectiveTime'].every(k=>n.boundary?.[k]===b[k]);
      const hold=notes.find(n=>n.kind==='mutation-drained-held'&&matches(n));
      const release=notes.find(n=>n.kind==='mutation-ack'&&matches(n)&&n.holdId===hold?.holdId);
      if(!hold||!release)return null;
      assert.ok(request.at<=ready.at&&ready.at<=hold.at&&release.at<=ack.at&&release.at-hold.at>=450);
      const surface=notes.filter(n=>n.kind==='strike-surface'&&matches(n));
      if(strikeSurfaceTrace&&!surface.some(n=>n.stage==='packet-ready'))return null;
      const preparation=strikeSurfaceTrace?firstStrikePreparation({draw:strike,stages,surface}):null;
      const pipelines=notes.filter(n=>n.kind==='strike-pipeline'&&matches(n)&&n.actorId===strike.ref.actorId&&
       n.requestSequence===strike.ref.requestSequence);
      if(strikePipelineTrace&&!pipelines.some(n=>n.step==='ticket-ready'))return null;
      return {draw:strike,stages,fence,timing,opportunityMs:ready.at-request.at,quiescenceMs:ack.at-ready.at,injectedFenceMs:release.at-hold.at,
       ...(preparation?{surface:preparation.marks,preparationWallMilliseconds:preparation.wallMilliseconds}:{}),
       ...(strikePipelineTrace?{pipelines}:{})};
     },{ms:5000});
    }
    let allocations;
    if(firstStrike){
     const numberOf=entry=>Number(entry.id.split('-').at(-1));
     const start=Number(hits[0].attackId.slice('attack-'.length)),end=numberOf(of('RaidEnded')[0]);
     const within=entry=>numberOf(entry)>=start&&numberOf(entry)<=end;
     allocations={events:final.events.filter(within),messages:final.messages.filter(within),sequence:final.sequence};
    }
    return {events,hp,crops:crops(final),workers:workerIds(final),gateOpening,ledgerUnchanged:true,draw,absence,
     ...(terminalGate?{terminalGate}:{}),...(firstStrike?{firstStrike,allocations}:{})};
 }
 const bootPublications=new Set();
 const initial=gateMode?await wait('opening retained in game',async()=>{
  const s=await page.evaluate(()=>stagedAuditState());
  if(mixedBootstrap&&!ordinaryMixedBoot&&s.runtime?.running){
   const commit=notes.find(n=>n.kind==='mixed-opening-resource-commit'&&!bootPublications.has(n.id));
   if(commit){bootPublications.add(commit.id);await page.evaluate(()=>stagedAuditSnapshot());}
  }
  if(s.screen==='game')return s;
 }):await wait('native Harvest visible',()=>harvestDraw());
 const detail=await page.evaluate(()=>wildGuardiansEarlyGpuQa());
 report.adapter=detail.renderer.drawExecution.consumer.adapterInfo;
 assert.equal(report.adapter?.vendor,'nvidia');
   if(mixedLiveCut){
    const initialEvents=new Set(game.events.map(e=>e.id));
    const disk=await wait('capture an acquired mixed flight without pausing the live authority',async()=>{
     const s=await page.evaluate(()=>stagedAuditState());if(s.runtime?.fault)throw Error(s.runtime.fault);
     if(s.events?.some(e=>!initialEvents.has(e.id)&&['AnimalLogicalHit','RaidEnded'].includes(e.type)))
      throw Error('The live raid passed the mixed approach capture window');
     if(!s.hasRaid)return null;
     const saved=await page.evaluate(()=>stagedAuditCaptureFlight());return saved?.saved?saved:null;
    },{ms:90000});
    const cut=disk.state.workerNativeAuthorityCheckpoint.raidFlight;
    const animal=await wait('correlate the captured flight with the live Route26',()=>notes.find(n=>n.kind==='raid-draw'&&n.ref.kind===26&&
     n.ref.purpose==='center'&&n.ref.actorId===cut.animalId&&n.executionEpoch<=cut.at&&n.elapsed<=cut.at),{ms:5000});
    const {authorityEpoch}=animal.ref.worldBoundary;
    const bytes=JSON.stringify(disk.state)+'\n';
    writeFileSync(mixedLiveCut,bytes,{flag:'wx'});
    report.liveMixedCut={elapsed:cut.at,sequence:disk.sequence,fixtureSha256:createHash('sha256').update(bytes).digest('hex'),animal,
     startupPacing:pacedLiveCut?'quarter-rate wall clock until capture':'ordinary'};
    if(pacedLiveCut){
     await page.evaluate(()=>stagedAuditPort.postMessage('mixed-live-clock-release'));
     report.liveMixedCut.clockRelease=await wait('restore ordinary wall-clock pacing without a time jump',()=>notes.find(n=>n.kind==='mixed-live-clock-released'),{ms:5000});
    }
    report.raid=await finishGateRaid({live:{animal:{nativeAnimalCrop:animal.ref},clock:{authorityEpoch}}});
    await page.evaluate(()=>stagedAuditDrain());
    report.liveMixedCut.drained=await wait('live mixed raid Draw drains',()=>notes.find(n=>n.kind==='draw-drained'&&
     n.gateEpochs.includes(authorityEpoch)&&n.maxSequence>=(report.raid.terminalGate?.submission.receipt.sequence??report.raid.absence.sequence)&&
     n.maxElapsed>=(report.raid.terminalGate?.elapsed??report.raid.absence.elapsed)));
   }else if(ordinaryMixedBoot){
   const startup=await wait('ordinary Hosted startup draws both saved origins',()=>notes.find(n=>n.kind==='ordinary-mixed-startup'));
   assert.equal(startup.clock.committedThrough,game.elapsed);
   assert.equal(startup.home.nativeHome.actorId,savedFlight.actorId);assert.equal(startup.animal.nativeAnimalCrop.actorId,savedFlight.animalId);
   for(const row of [startup.home,startup.animal]){assert.equal(row.relativeTime,0);assert.equal(row.executionEpoch,game.elapsed);}
   const advanced=await wait('ordinary Hosted clock advances after the saved cut',()=>notes.find(n=>n.kind==='advance-result'&&n.elapsed>game.elapsed));
    assert.ok(advanced.at>=startup.at);assert.ok(!notes.some(n=>n.kind==='advance-result'&&n.at<startup.at));
    report.ordinaryMixedBoot={startup,advanced};
    if(ordinaryMixedRaid)report.raid=await finishGateRaid({restored:startup});
    await page.evaluate(()=>stagedAuditDrain());
    const drained=await wait('ordinary mixed startup Draw drains',()=>notes.find(n=>n.kind==='draw-drained'&&n.gateEpochs.includes(startup.clock.authorityEpoch)&&
      n.maxSequence>=(report.raid?.terminalGate?.submission.receipt.sequence??report.raid?.absence.sequence??startup.frame)&&
      n.maxElapsed>=(report.raid?.terminalGate?.elapsed??report.raid?.absence.elapsed??startup.clock.committedThrough)));
    report.ordinaryMixedBoot.drained=drained;
  }else if(mixedSettledBoot){
   const restored=await wait('restored Home18 and Route26 draw at the saved cut without advance',async()=>{
    const s=await page.evaluate(()=>stagedAuditState());
    if(s.runtime?.fault)throw Error(s.runtime.fault);
    const commit=notes.find(n=>n.kind==='mixed-opening-resource-commit'&&!bootPublications.has(n.id));
    if(commit){bootPublications.add(commit.id);await page.evaluate(()=>stagedAuditSnapshot());}
    const {nativeRouteFrame:frame,nativeCausalClock:clock}=(await page.evaluate(()=>wildGuardiansEarlyGpuQa())).renderer.drawExecution.consumer;
    const home=frame?.bindings.find(r=>r.semantic==='relative'&&r.nativeHome?.actorId===savedFlight.actorId&&r.nativeHome.sourceRequest?.raidSpawnSequence===savedFlight.spawnSequence);
    const animal=frame?.bindings.find(r=>r.semantic==='relative'&&r.nativeAnimalCrop?.kind===26&&r.nativeAnimalCrop.purpose==='center'&&r.nativeAnimalCrop.actorId===savedFlight.animalId);
    return home&&animal&&clock?{home,animal,clock,frame:{sequence:frame.sequence,elapsed:frame.clockElapsed}}:null;
   },{ms:30000});
   const {home,animal,clock,frame}=restored;
   assert.equal(clock.committedThrough,game.elapsed);assert.equal(frame.elapsed,game.elapsed);
   for(const row of [home,animal]){assert.equal(row.relativeTime,0);assert.equal(row.executionEpoch,game.elapsed);}
   const epoch=home.nativeHome.worldBoundary.authorityEpoch;
   assert.equal(animal.nativeAnimalCrop.worldBoundary.authorityEpoch,epoch);
   assert.equal(clock.authorityEpoch,epoch);
   assert.notEqual(home.nativeHome.bodyId,animal.nativeAnimalCrop.bodyId);
   const final=await page.evaluate(()=>stagedAuditSnapshot());
   assert.equal(final.elapsed,game.elapsed);
   assert.equal(final.structures.find(s=>s.id===gate.id).gateOpen,gate.gateOpen);
   for(const key of ['x','z','heading','walkPhase','runPhase'])assert.equal(final.workers[0][key],game.workers[0][key]);
   for(const key of ['x','z','heading','motionPhase','targetId'])assert.equal(final.raid.animals[0][key],game.raid.animals[0][key]);
   await page.evaluate(()=>stagedAuditDrain());
   const drained=await wait('restored mixed flight drains at the saved cut',()=>notes.find(n=>n.kind==='draw-drained'&&n.gateEpochs.includes(epoch)&&
    n.maxSequence>=frame.sequence&&n.maxElapsed===game.elapsed));
   assert.ok(!notes.some(n=>n.kind==='advance-result'),'Unexpected advance while publishing the restored cut');
   report.mixedSettledBoot={gateId:gate.id,savedAt:game.elapsed,restored,drained};
  }else if(mixedOpening){
  const actor=game.workers[0].id,beast=game.raid.animals[0].id;
  const sample=()=>page.evaluate(async({actor,beast,gateId,motorId})=>{
   const s=await stagedAuditSnapshot(),w=s.workers.find(row=>row.id===actor),a=s.raid?.animals.find(row=>row.id===beast);
   const {nativeRouteFrame:frame,nativeCausalClock:clock}= (await wildGuardiansEarlyGpuQa()).renderer.drawExecution.consumer;
   if(!frame||!clock||frame.clockElapsed!==s.elapsed||clock.committedThrough!==s.elapsed||!w||!a)return null;
   const binding=pick=>frame.bindings.find(row=>row.semantic==='relative'&&pick(row));
   const rows=[binding(row=>`worker-${row.nativeHome?.actorId}`===actor&&row.nativeHome.sourceRequest?.raidSpawnSequence),
    binding(row=>`animal-${row.nativeAnimalCrop?.actorId}`===beast&&row.nativeAnimalCrop.purpose==='center'),binding(row=>row.nativeGate?.gateId===motorId)];
   if(!rows.every(Boolean))return null;
   return {elapsed:s.elapsed,frame:frame.sequence,clock,rows,pauses:s.pauses,opening:s.structures.find(row=>row.id===gateId).gateOpen,
    pose:[w.x,w.z,w.heading,w.walkPhase,w.runPhase,a.x,a.z,a.heading,a.motionPhase]};
  },{actor,beast,gateId:gate.id,motorId:openingMotor.gateId});
  const oneStep=async()=>{const n=notes.length;await page.evaluate(()=>stagedAuditPort.postMessage('step'));
   await wait('one Hosted step completes',()=>notes.slice(n).find(row=>row.kind==='advance-result'),{ms:15000});};
  let before;
  for(let i=0;i<5&&!before;i++){
   await oneStep();
   await page.evaluate(()=>stagedAuditSnapshot());
   // A snapshot can expose the newly acquired packet without consuming time.
   try{before=await wait('three submitted bindings during the opening',sample,{ms:1600});}catch(e){if(!e.message.startsWith('Timed out:'))throw e;}
  }
  assert.ok(before&&before.opening>0&&before.opening<1&&before.elapsed+.05<openingMotor.end,'No shared Draw cut before the leaf settled');
  const pause=mixedFinish!=='control';
  let paused=null;
  const held=[];
  if(pause){
   await page.evaluate(()=>stagedAuditGatePause(true));
   paused=await wait('mixed opening pauses',async()=>{const s=await sample();return s?.clock.paused?s:null;},{ms:8000});
   const sameCut=s=>{assert.equal(s.elapsed,before.elapsed);assert.equal(s.opening,before.opening);assert.deepEqual(s.pose,before.pose);assert.deepEqual(s.rows,before.rows);};
   sameCut(paused);
   for(let i=0;i<2;i++){
    await page.evaluate(()=>stagedAuditPort.postMessage('step'));
    await new Promise(resolve=>setTimeout(resolve,120));
    const s=await wait('pause keeps both bodies and the moving leaf fixed',sample,{ms:5000});assert.ok(s.clock.paused);sameCut(s);held.push(s);
   }
   await page.evaluate(()=>stagedAuditGatePause(false));
  }
  await oneStep();
  const resumed=await wait('mixed opening advances on the same clocks',async()=>{const s=await sample();return s&&!s.clock.paused&&s.elapsed>before.elapsed?s:null;},{ms:8000});
  assert.equal(resumed.clock.rate,1);assert.ok(Math.abs(resumed.elapsed-before.elapsed-.05)<1e-9);
  assert.ok(resumed.opening<1&&Math.abs(resumed.opening-before.opening-.05/.6)<1e-9);
  for(const [i,key] of ['nativeHome','nativeAnimalCrop','nativeGate'].entries()){
   assert.deepEqual(resumed.rows[i][key],before.rows[i][key]);assert.ok(resumed.rows[i].elapsed>before.rows[i].elapsed);
  }
  const epoch=resumed.rows[2].nativeGate.worldBoundary.authorityEpoch;
  report.mixedOpening={motor:openingMotor,before,paused,held,resumed};
  if(mixedStrikeOnly){
   const strike=await inspectFirstStrike();
   assert.equal(strike.draw.ref.purpose,'center');
   assert.equal(`animal-${strike.draw.ref.actorId}`,beast);
   assert.equal(strike.draw.ref.bodyId,before.rows[1].nativeAnimalCrop.bodyId);
   assert.equal(strike.draw.ref.worldBoundary.authorityEpoch,epoch);
   assert.ok(Number.isSafeInteger(strike.draw.sequence)&&strike.draw.sequence>=resumed.frame);
   // The frame clock can advance while the first strike sample still uses
   // its acquired origin, as witnessed by the submitted relative uniform.
   assert.equal(strike.draw.relativeTime,0,'First Strike27 did not submit its acquired origin');
   const b=strike.draw.ref.worldBoundary;
   const matches=n=>['version','authorityEpoch','nativeSession','ticket','effectiveTime'].every(k=>n.boundary?.[k]===b[k]);
   const fence=await wait('first mixed Strike27 fence marks',()=>{
    const rows=notes.filter(n=>n.kind==='strike-fence'&&matches(n));
    return ['opportunity-request','opportunity-ready','quiescence-ack'].every(stage=>rows.some(n=>n.stage===stage))?rows:null;
   },{ms:5000});
   const injected=notes.filter(n=>matches(n)&&['mutation-drained-held','mutation-ack'].includes(n.kind));
   if(unheldStrike)assert.equal(injected.length,0,'Strike27 unexpectedly used the QA delay');
   else{
    const [hold,ack]=injected;
    assert.ok(injected.length===2&&hold.kind==='mutation-drained-held'&&ack.kind==='mutation-ack'&&
     hold.holdId===ack.holdId&&ack.at-hold.at>=450,'Missing Strike27 QA delay witness');
   }
   report.mixedFirstStrike={policy:mixedFinish,strikeFenceDelayMs:unheldStrike?0:500,...strike,fence,injected};
  }else if(mixedFinish){
   const savedEvents=new Set(game.events.map(e=>e.id));
   const absence=await wait('restored raid ends and the same animal retires from Draw',async()=>{
    const s=await page.evaluate(()=>stagedAuditState());
    if(s.runtime?.fault)throw Error(s.runtime.fault);
    if(s.hasRaid||!s.events?.some(e=>e.type==='RaidEnded'&&!savedEvents.has(e.id)))return null;
    return notes.find(n=>n.kind==='raid-draw-absent'&&`animal-${n.actorId}`===beast);
   },{step:true,ms:240000});
   const final=await page.evaluate(()=>stagedAuditSnapshot());
   const events=final.events.filter(e=>!savedEvents.has(e.id)&&['RaidSpawned','RaidEnded','StructureHit','AnimalLogicalHit','AnimalRetreating','CropHit','WorkerHit'].includes(e.type));
   const hits=events.filter(e=>e.type==='AnimalLogicalHit'),workers=final.workers.map(w=>({id:w.id,personId:w.personId,status:w.status,hits:w.hits}));
   const center=final.structures.find(row=>row.id===game.raid.animals[0].targetId);
   const crops=s=>s.plants.filter(p=>p.alive).map(p=>p.id).sort();
   const draws=notes.filter(n=>n.kind==='raid-draw'&&`animal-${n.ref.actorId}`===beast);
   assert.equal(center.hp,560);assert.equal(hits.length,2);assert.equal(new Set(hits.map(e=>e.attackId)).size,2);
   assert.ok(hits.every(e=>e.targetId===center.id));
   assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
   assert.ok(!events.some(e=>['RaidSpawned','CropHit','WorkerHit'].includes(e.type)));
   assert.deepEqual(workers,[{id:actor,personId:game.workers[0].personId,status:'home',hits:game.workers[0].hits}]);
   assert.deepEqual(crops(final),crops(game));assert.deepEqual(final.ledger,game.ledger);
   assert.ok(draws.length&&draws.every(d=>d.ref.worldBoundary.authorityEpoch===epoch&&d.ref.bodyId===before.rows[1].nativeAnimalCrop.bodyId&&d.elapsed>=d.executionEpoch));
   assert.ok(draws.at(-1).ref.purpose==='retreat'&&absence.elapsed>=draws.at(-1).elapsed);
   const strike=draws.find(d=>d.ref.kind===27);
   assert.ok(strike,'Missing submitted first Strike27');
   const stages=await wait('first mixed Strike27 admission receipt',()=>{
    const related=notes.filter(n=>n.kind==='strike-stage'&&n.actorId===beast&&n.requestSequence===strike.ref.requestSequence);
    return related.some(n=>matchesFirstStrikeAdmission(strike,n))?related:null;
   },{ms:5000});
   const b=strike.ref.worldBoundary;
   const fence=await wait('first mixed Strike27 fence marks',()=>{
    const rows=notes.filter(n=>n.kind==='strike-fence'&&['version','authorityEpoch','nativeSession','ticket','effectiveTime'].every(k=>n.boundary?.[k]===b[k]));
    return ['opportunity-request','opportunity-ready','quiescence-ack'].every(stage=>rows.some(n=>n.stage===stage))?rows:null;
   },{ms:5000});
   report.mixedFinish={policy:mixedFinish,events,draws,absence,workers,hp:center.hp,crops:crops(final),ledgerUnchanged:true,
    strikeFenceDelayMs:unheldStrike?0:500,firstStrike:{draw:strike,stages,fence,timing:firstStrikeTiming({draw:strike,stages})}};
  }
  await page.evaluate(()=>stagedAuditDrain());
  const drained=await wait('mixed opening Draw drains',()=>notes.find(row=>row.kind==='draw-drained'&&row.gateEpochs.includes(epoch)&&
   row.maxSequence>=(report.mixedFinish?.absence.sequence??report.mixedFirstStrike?.draw.sequence??resumed.frame)&&
   row.maxElapsed>=(report.mixedFinish?.absence.elapsed??report.mixedFirstStrike?.timing.firstDraw??resumed.elapsed)));
  report.mixedOpening.drained=drained;
 }else if(gateMode){
  assert.equal(initial.gateOpening,gate.gateOpen);
   assert.equal(initial.runtime.confirmedElapsed,game.elapsed);
   if(movingGateSpeed)await page.evaluate(()=>stagedAuditGateSpeed(false));
  const saveReceipt=()=>page.evaluate(id=>stagedAuditSaveReceipt(id),game.slotId);
  const savedBefore=gateLoss?await saveReceipt():null;
  if(gateLoss){
   await page.evaluate(()=>stagedAuditPort.postMessage('arm-gate-loss'));
   await wait('first gate authority armed',()=>notes.find(n=>n.kind==='gate-loss-armed'),{ms:10000});
  }
   // The first mutation handshake can take several wall-clock turns. Queueing
   // a step on every poll would consume the whole stroke before testing ×5.
   if(movingGateSpeed)await page.evaluate(()=>stagedAuditPort.postMessage('step'));
   const held=await wait('closing motor waits for Draw',()=>notes.find(n=>n.kind==='mutation-drained-held'),{step:!movingGateSpeed});
  const frozen=await page.evaluate(()=>stagedAuditState());
  assert.equal(frozen.runtime.confirmedElapsed,game.elapsed);assert.equal(frozen.gateOpening,gate.gateOpen);
  assert.ok(!notes.some(n=>n.kind==='mutation-ack'&&n.holdId===held.holdId||n.kind==='gate-submitted'));
  const ack=await wait('Draw acknowledges the held gate',()=>notes.find(n=>n.kind==='mutation-ack'&&n.holdId===held.holdId));
  assert.ok(ack.at-held.at>=450);assert.deepEqual(ack.boundary,held.boundary);
  const submission=await wait('acquired gate submitted at the saved cut',()=>notes.find(n=>n.kind==='gate-submitted'));
  assert.equal(submission.receipt.elapsed,game.elapsed);assert.ok(submission.at>=ack.at);
  assert.ok(submission.receipt.gateIds.includes(Number(gate.id.split('-').at(-1))));
  const awaiting=notes.find(n=>n.kind==='advance-await'&&n.at<=held.at&&
   !notes.some(r=>r.kind==='advance-result'&&r.sequence===n.sequence&&r.at<held.at));
  assert.ok(awaiting,'No unresolved advance at the held Draw acknowledgement');
  const release=notes.find(n=>n.kind==='mutation-release'&&n.holdId===held.holdId);
  assert.ok(release&&release.at>=ack.at&&submission.at>=release.at);
  assert.deepEqual(release.boundary,submission.receipt.worldBoundary);
  if(gateLoss){
   const cut=await wait('authority loses the open advance after the Draw receipt',()=>notes.find(n=>n.kind==='gate-authority-cut'));
   assert.deepEqual(cut.submission,submission.receipt);assert.ok(cut.at>=submission.at);
   assert.equal(cut.lastResultSequence+1,awaiting.sequence);assert.equal(cut.elapsed,game.elapsed);
   const hosted=await wait('Hosted rejects the incomplete motor advance',()=>notes.find(n=>n.kind==='host-cut'));
   assert.match(hosted.message,/QA authority loss after first closing gate submission/);
   assert.equal(hosted.authorityCut,null);
   const windowCut=await wait('Window does not adopt a recovery checkpoint',()=>notes.find(n=>n.kind==='window-cut'));
   assert.equal(windowCut.supplied,false);
   const dialog=page.locator('#authority-failure-dialog');await dialog.waitFor({state:'visible'});
   assert.match(await dialog.innerText(),/último guardado/);
   const failed=await page.evaluate(()=>stagedAuditState());
   assert.equal(failed.runtime.running,false);assert.equal(failed.runtime.confirmedElapsed,game.elapsed);
   assert.equal(failed.gateOpening,gate.gateOpen);assert.equal(failed.gpu,undefined);
   const drained=await wait('failed closing Draw drains',()=>notes.find(n=>n.kind==='draw-drained'&&n.maxSequence>=submission.receipt.sequence));
   assert.equal(drained.maxElapsed,game.elapsed);
   await dialog.getByRole('button',{name:'Volver al menú'}).click();
   await page.waitForFunction(()=>stagedAuditState().screen==='menu');
   assert.ok(!notes.some(n=>n.kind==='replacement-start'||n.kind==='advance-result'&&n.sequence===awaiting.sequence));
   const savedAfter=await saveReceipt();assert.deepEqual(savedAfter,savedBefore);
   report.gate={id:gate.id,opening:gate.gateOpen,held,ack,release,submission,awaiting,cut,hosted,windowCut,drained,
    fallback:{menu:true,elapsed:failed.runtime.confirmedElapsed,opening:failed.gateOpening,savedBefore,savedAfter}};
   if(gateResume){
    stage='public Continue from the unchanged slot';
    const menu=page.frameLocator('#native-menu');
    await menu.locator('#hot-continue').click({timeout:45000});
    await menu.locator(`[data-production-save=${JSON.stringify(game.slotId)}]`).click({timeout:30000});
    const resumed=await wait('new authority loads the saved opening',async()=>{
     const s=await page.evaluate(()=>stagedAuditState());
     if(s.screen==='game'&&!s.starting)return s;
    });
    assert.equal(resumed.runtime.confirmedElapsed,game.elapsed);assert.equal(resumed.gateOpening,gate.gateOpen);
    const slot=await page.evaluate(()=>stagedAuditSnapshot());
    assert.deepEqual(slot.workers.map(w=>[w.id,w.personId,w.status]),game.workers.map(w=>[w.id,w.personId,w.status]));
    const oldEpoch=submission.receipt.worldBoundary.authorityEpoch;
    const acquired=await wait('new epoch submits the closing motor at the saved cut',()=>notes.find(n=>n.kind==='gate-submitted'&&n.receipt.worldBoundary.authorityEpoch!==oldEpoch),{step:true});
    assert.equal(acquired.receipt.elapsed,game.elapsed);
    assert.deepEqual(acquired.receipt.gateIds,submission.receipt.gateIds);
    const closed=await wait('restored authority closes the gate',async()=>{
     const s=await page.evaluate(()=>stagedAuditState());if(s.runtime?.fault)throw Error(s.runtime.fault);
     if(s.gateOpening===0)return {opening:0,elapsed:s.runtime.confirmedElapsed};
     },{step:true});
     if(throughRaid)report.raid=await finishGateRaid();
     if(firstStrikeOnly)report.firstStrike=await inspectFirstStrike();
     if(firstRouteOnly)report.firstRoute=await inspectFirstRoute();
     await page.evaluate(()=>stagedAuditDrain());
    const resumedDrain=await wait('new closing Draw drains',()=>notes.find(n=>n.kind==='draw-drained'&&n.gateEpochs.includes(acquired.receipt.worldBoundary.authorityEpoch)));
    assert.equal(notes.filter(n=>n.kind==='gate-authority-cut').length,1);
    report.gate.continue={slotId:game.slotId,elapsed:resumed.runtime.confirmedElapsed,opening:resumed.gateOpening,workers:slot.workers.map(w=>({id:w.id,personId:w.personId,status:w.status})),acquired,closed,drained:resumedDrain};
   }
  }else{
   const result=await wait('advance returns after the gate submission',()=>notes.find(n=>n.kind==='advance-result'&&n.sequence===awaiting.sequence));
   assert.ok(result.at>=submission.at&&result.elapsed>=game.elapsed);
   if(movingGatePause||movingGateSpeed){
    const gateId=Number(gate.id.split('-').at(-1)),boundary=submission.receipt.worldBoundary;
    const sample=()=>page.evaluate(async({gateId,boundary})=>{
     const {runtime,pauses,gateOpening,hasRaid}=stagedAuditState();
     if(runtime?.fault)throw Error(runtime.fault);
     const {nativeRouteFrame:frame,nativeCausalClock:clock}= (await wildGuardiansEarlyGpuQa()).renderer.drawExecution.consumer;
     const binding=frame?.bindings.find(row=>row.nativeGate?.gateId===gateId&&row.semantic==='relative'&&
      ['authorityEpoch','nativeSession','ticket','effectiveTime'].every(k=>row.nativeGate.worldBoundary[k]===boundary[k]));
     if(!binding||!clock||frame.clockElapsed!==runtime.confirmedElapsed||clock.committedThrough!==frame.clockElapsed)return null;
     return {elapsed:runtime.confirmedElapsed,pauses,opening:gateOpening,hasRaid,clock,frameElapsed:frame.clockElapsed,binding};
    },{gateId,boundary});
    if(movingGateSpeed){
     const accept=(s,elapsed,rate)=>s&&!s.hasRaid&&!s.clock.paused&&s.clock.rate===rate&&Math.abs(s.elapsed-elapsed)<1e-9&&s.opening>0?s:null;
     const initialDraw=await wait('night closing at rate 1',async()=>accept(await sample(),game.elapsed+.05,1),{ms:5000});
     const stages=[initialDraw];
     for(const rate of [5,1]){
      const previous=stages.at(-1);
      await page.evaluate(value=>stagedAuditGateSpeed(value),rate===5);
      await page.evaluate(()=>stagedAuditPort.postMessage('step'));
      const s=await wait(`same night motor draws at rate ${rate}`,async()=>accept(await sample(),previous.elapsed+.05*rate,rate),{ms:5000});
      assert.deepEqual(s.binding.nativeGate,previous.binding.nativeGate);
      assert.ok(Math.abs(previous.opening-s.opening-.05*rate/.6)<1e-9);
      assert.ok(s.binding.elapsed>previous.binding.elapsed);
      stages.push(s);
     }
     report.movingGateSpeed={fixture:gateSpeedFixture,stages};
    }else{
    const before=await wait('the closing leaf moves on the acquired Draw clock',async()=>{
     const s=await sample();return s&&s.opening>0&&s.opening<gate.gateOpen&&!s.clock.paused?s:null;
    },{step:true,ms:5000});
    await page.evaluate(()=>stagedAuditGatePause(true));
    const paused=await wait('pause freezes the moving leaf on Draw',async()=>{
     const s=await sample();return s?.clock.paused&&s.pauses.includes('qa-moving-gate')?s:null;
    },{ms:5000});
    assert.equal(paused.hasRaid,false);assert.ok(paused.opening>0&&paused.opening<gate.gateOpen);
    assert.equal(paused.elapsed,before.elapsed);assert.equal(paused.opening,before.opening);
    const held=[];
    for(let i=0;i<3;i++){
     await page.evaluate(()=>stagedAuditPort.postMessage('step'));
     await new Promise(resolve=>setTimeout(resolve,120));
     await page.evaluate(()=>stagedAuditSnapshot());
     const s=await wait('held clock and leaf remain unchanged',sample,{ms:5000});
     assert.ok(s.clock.paused);assert.equal(s.elapsed,paused.elapsed);assert.equal(s.opening,paused.opening);
     assert.deepEqual(s.binding,paused.binding);held.push(s);
    }
    await page.evaluate(()=>stagedAuditGatePause(false));
    const resumed=await wait('the same leaf resumes its closing curve',async()=>{
     const s=await sample();return s&&s.elapsed>paused.elapsed&&!s.clock.paused?s:null;
    },{step:true,ms:5000});
    assert.equal(resumed.clock.rate,1);assert.deepEqual(resumed.binding.nativeGate,paused.binding.nativeGate);
    assert.ok(resumed.opening<paused.opening&&resumed.opening>0&&resumed.binding.elapsed>paused.binding.elapsed);
    assert.ok(Math.abs(paused.opening-resumed.opening-(resumed.elapsed-paused.elapsed)/.6)<1e-9);
    report.movingGatePause={before,paused,held,resumed};
    }
   }
  const closed=await wait('gate closes in the same authority',async()=>{
   const s=await page.evaluate(()=>stagedAuditState());
   if(s.runtime?.fault)throw Error(s.runtime.fault);
   if(s.gateOpening===0)return {opening:0,elapsed:s.runtime.confirmedElapsed};
   },{step:true});
   if(throughRaid)report.raid=await finishGateRaid();
   if(firstStrikeOnly)report.firstStrike=await inspectFirstStrike();
   if(firstRouteOnly)report.firstRoute=await inspectFirstRoute();
   await page.evaluate(()=>stagedAuditDrain());
  const drained=await wait('closing Draw drains',()=>notes.find(n=>n.kind==='draw-drained'&&n.maxElapsed>=submission.receipt.elapsed));
  report.gate={id:gate.id,opening:gate.gateOpen,held,ack,release,submission,awaiting,result,closed,drained};
  }
 }else if(mode==='mutation'){
  const held=await wait('Harvest consequence waiting for Draw',()=>notes.find(n=>n.kind==='mutation-drained-held'),{step:true});
  const frozen=await page.evaluate(()=>stagedAuditState());
  assert.ok(!frozen.events.some(e=>e.type==='CropPicked'&&e.workerId===actor.id&&!game.events.some(before=>before.id===e.id)));
  assert.ok(!notes.some(n=>n.kind==='mutation-ack'&&n.holdId===held.holdId),'Window did not sample the pending hold');
  const ack=await wait('Draw acknowledges the held consequence',()=>notes.find(n=>n.kind==='mutation-ack'&&n.holdId===held.holdId));
  assert.deepEqual(ack.boundary,held.boundary);assert.ok(ack.at-held.at>=450);
  const carry=await wait('native Carry after acknowledgement',()=>notes.find(n=>n.kind==='carry-draw'),{step:true});
  const release=notes.find(n=>n.kind==='mutation-release'&&n.holdId===held.holdId);
  assert.ok(release?.at>=ack.at&&carry.at>=release.at);
  assert.equal(release.boundary.authorityEpoch,held.boundary.authorityEpoch);
  assert.equal(release.boundary.nativeSession,held.boundary.nativeSession);
  assert.ok(release.boundary.ticket>=held.boundary.ticket&&release.boundary.effectiveTime>=held.boundary.effectiveTime);
  assert.deepEqual(carry.boundary,release.boundary);
  assert.equal(carry.carry.nativeConsequence.bodyId,initial.frame.bindings.find(b=>b.nativeAction?.request.sourceRequest.actorId===actorId).nativeAction.request.bodyId);
  const before=new Set(game.events.map(e=>e.id));
  await wait('delivery after held mutation',async()=>{
   const s=await page.evaluate(()=>stagedAuditState());
   if(s.runtime?.fault)throw Error(s.runtime.fault);
   return s.events?.find(e=>e.type==='CrateDelivered'&&e.workerId===actor.id&&!before.has(e.id));
  },{step:true});
  const confirmed=await page.evaluate(()=>stagedAuditSnapshot());
  const events=confirmed.events.filter(e=>!before.has(e.id)&&e.workerId===actor.id);
  const picked=events.filter(e=>e.type==='CropPicked'),delivered=events.filter(e=>e.type==='CrateDelivered');
  assert.equal(picked.length,1);assert.equal(delivered.length,1);assert.equal(picked[0].crateId,delivered[0].targetId);
  const credit=confirmed.ledger.entries[`deliver:${delivered[0].targetId}`];assert.deepEqual(credit,{n:'14',d:'1'});
  await page.evaluate(()=>stagedAuditDrain());
  const drained=await wait('Draw drains after held mutation',()=>notes.find(n=>n.kind==='draw-drained'&&n.harvestEpochs.includes(initial.authorityEpoch)));
  const overlappingAdvances=notes.filter(n=>n.kind==='advance-await'&&n.at<=ack.at&&notes.some(r=>r.kind==='advance-result'&&r.sequence===n.sequence&&r.at>=held.at)).map(n=>n.sequence);
  report.mutation={held,ack,release,carry,overlappingAdvances,frozenSequence:frozen.runtime.confirmedSequence,drained,settlement:{picked,delivered,credit}};
 }else{
 const saveReceipt=()=>page.evaluate(id=>stagedAuditSaveReceipt(id),game.slotId);
 const savedBefore=mode==='unstamped'?await saveReceipt():null;
 await page.evaluate(()=>stagedAuditPort.postMessage('arm'));
 const cut=await wait('shared result cut',()=>notes.find(n=>n.kind==='cut'),{step:true});
 const hosted=await wait('Hosted exact receipt',()=>notes.find(n=>n.kind==='host-cut'));
 if(mode==='unstamped'){
  assert.match(hosted.message,/QA Harvest loss before shared-result stamp/);
  assert.equal(hosted.authorityCut,null);
  const write=await wait('encoded bytes without a stamp',()=>notes.find(n=>n.kind==='unsealed-write'));
  assert.equal(write.ticket,cut.ticket);assert.equal(write.stamp,0);assert.ok(write.bytes>0);
  const windowCut=await wait('Window rejects the incomplete cut',()=>notes.find(n=>n.kind==='window-cut'));
  assert.equal(windowCut.supplied,false);assert.ok(windowCut.received<cut.sequence);
  const dialog=page.locator('#authority-failure-dialog');
  await dialog.waitFor({state:'visible'});
  const offer=await dialog.innerText();assert.match(offer,/último guardado/);
  const failed=await page.evaluate(()=>stagedAuditState());
  assert.equal(failed.runtime.running,false);assert.ok(failed.runtime.confirmedElapsed<cut.elapsed);assert.equal(failed.gpu,undefined);
  const drained=await wait('measure final submitted clock after failed Draw drains',()=>notes.find(n=>n.kind==='draw-drained'&&n.harvestEpochs.includes(initial.authorityEpoch)));
  const originalEvents=new Set(game.events.map(e=>e.id));
  assert.deepEqual(failed.events.filter(e=>!originalEvents.has(e.id)),[]);
  await dialog.getByRole('button',{name:'Volver al menú'}).click();
  await page.waitForFunction(()=>stagedAuditState().screen==='menu');
  assert.ok(!notes.some(n=>n.kind==='replacement-start'||n.kind==='harvest-draw'&&n.authorityEpoch!==initial.authorityEpoch));
  const savedAfter=await saveReceipt();assert.deepEqual(savedAfter,savedBefore);
  report.fallback={offer,menu:true,confirmedElapsed:failed.runtime.confirmedElapsed,savedBefore,savedAfter,drained};
  stage='Draw must not reach unsealed advance';
  assert.ok(Number.isFinite(drained.maxElapsed)&&drained.maxElapsed<cut.elapsed,
   `Draw submitted clock ${drained.maxElapsed} for unsealed advance ${cut.elapsed} (Harvest age ${drained.maxHarvestAge})`);
 }else{
 if(mode==='silent')assert.equal(hosted.message,'Simulation authority stopped responding');
 else assert.match(hosted.message,/QA staged Harvest authority loss/);
 assert.ok(hosted.authorityCut,'Hosted did not certify the staged cut');
 const {discardedCommands,...boundary}=hosted.authorityCut;
 assert.deepEqual(boundary,{sequence:cut.sequence,elapsed:cut.elapsed});
 const windowCut=await wait('Window accepts exact receipt',()=>notes.find(n=>n.kind==='window-cut'));
 assert.ok(windowCut.exact&&windowCut.supplied,'Window refused the exact recovery cut sent by Hosted');
 const replacement=await wait('replacement Harvest draw',()=>harvestDraw(initial.authorityEpoch));
 const restart=notes.find(n=>n.kind==='replacement-start');
 assert.deepEqual({sequence:restart?.sequence,elapsed:restart?.elapsed},boundary);
 const binding=frame=>frame.bindings.find(b=>b.nativeAction?.request?.sourceRequest?.actorId===actorId);
 assert.equal(binding(initial.frame).relativeTime,0);
 assert.equal(binding(replacement.frame).relativeTime,0);
 assert.equal(binding(replacement.frame).nativeAction.request.bodyId,binding(initial.frame).nativeAction.request.bodyId);
 assert.equal(replacement.frame.clockElapsed,cut.elapsed);
 const before=new Set(game.events.map(e=>e.id));
 const final=await wait('single delivery after recovery',async()=>{
  const s=await page.evaluate(()=>stagedAuditState());
  const events=(s.events??[]).filter(e=>!before.has(e.id));
  if(events.some(e=>e.type==='CrateDelivered'&&e.workerId===actor.id))return {s,events};
 },{step:true});
 const picked=final.events.filter(e=>e.type==='CropPicked'&&e.workerId===actor.id),delivered=final.events.filter(e=>e.type==='CrateDelivered'&&e.workerId===actor.id);
 assert.equal(picked.length,1);assert.equal(delivered.length,1);assert.equal(picked[0].crateId,delivered[0].targetId);
 const confirmed=await page.evaluate(()=>stagedAuditSnapshot());
 assert.deepEqual(confirmed.ledger.entries[`deliver:${delivered[0].targetId}`],{n:'14',d:'1'});
 assert.equal(confirmed.events.filter(e=>!before.has(e.id)&&e.type==='CrateDelivered'&&e.workerId===actor.id).length,1);
 report.settlement={picked,delivered,credit:{n:'14',d:'1'}};
 stage='drain replacement Draw';
 await page.evaluate(()=>stagedAuditDrain());
 await wait(stage,()=>notes.find(n=>n.kind==='draw-drained'&&n.harvestEpochs.includes(replacement.authorityEpoch)));
 }
 }
 report.ok=true;
}catch(error){
 report.stage=stage;report.error=String(error.stack??error);console.error(report.error);process.exitCode=1;
 if(page)report.state=await page.evaluate(()=>globalThis.stagedAuditState?.()).catch(()=>null);
}
finally{
 try{writeFileSync(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});}
 finally{await browser?.close();await server.close();}
}
