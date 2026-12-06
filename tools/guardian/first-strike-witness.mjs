function sameBoundary(a,b){
 return !!a&&!!b&&a.version===b.version&&a.authorityEpoch===b.authorityEpoch&&
  a.nativeSession===b.nativeSession&&a.ticket===b.ticket&&a.effectiveTime===b.effectiveTime;
}

// Draw retains the prepared reference after retiming. Its execution epoch,
// not the reference's original time, identifies the acquired clock.
export function matchesFirstStrikeAdmission(draw,admission){
 return matchesRaidAdmission(draw,admission,27);
}

export function matchesRaidAdmission(draw,admission,kind){
 const ref=draw?.ref;
 return (kind===26||kind===27)&&ref?.kind===kind&&admission?.stage==='admission-result'&&admission.status==='committed'&&
  admission.actorId===`animal-${ref.actorId}`&&admission.requestSequence===ref.requestSequence&&
  sameBoundary(ref.worldBoundary,admission.preparedBoundary)&&
  admission.boundary?.authorityEpoch===ref.worldBoundary.authorityEpoch&&
  admission.boundary.nativeSession===ref.worldBoundary.nativeSession&&
  Number.isFinite(draw.executionEpoch)&&admission.boundary.effectiveTime===draw.executionEpoch;
}

export function firstStrikeTiming({draw,stages}){
 return raidAdmissionTiming({draw,stages},27);
}

export function raidAdmissionTiming({draw,stages},kind){
 const {dispatch,prepare,ready,admission}=raidAdmissionStages({draw,stages},kind);
 const acquired=admission.boundary.effectiveTime;
 return {
  dispatch:dispatch.elapsed,prepared:prepare.elapsed,ready:ready.elapsed,acquired,firstDraw:draw.elapsed,
  prepareToReadySeconds:ready.elapsed-prepare.elapsed,readyToAcquiredSeconds:acquired-ready.elapsed,
  prepareToReadyMs:ready.at-prepare.at,readyToResultMs:admission.at-ready.at,
 };
}

function raidAdmissionStages({draw,stages},kind){
 const admission=stages.find(row=>matchesRaidAdmission(draw,row,kind));
 if(!admission)throw Error(`No committed kind ${kind} matches the submitted execution clock`);
 const related=stages.filter(row=>row.actorId===admission.actorId&&row.requestSequence===admission.requestSequence);
 const ready=related.findLast(row=>row.stage==='ready'&&row.at<=admission.at&&sameBoundary(row.boundary,admission.preparedBoundary));
 const prepare=ready&&related.findLast(row=>row.stage==='prepare'&&row.at<=ready.at&&sameBoundary(row.boundary,admission.preparedBoundary));
 const dispatch=prepare&&related.findLast(row=>row.stage==='dispatch'&&row.at<=prepare.at);
 const ordered=[dispatch,prepare,ready,admission];
 if(ordered.some(row=>!Number.isFinite(row?.at)||!Number.isFinite(row?.elapsed))||
    ordered.some((row,i)=>i>0&&(row.at<ordered[i-1].at||row.elapsed<ordered[i-1].elapsed)))
  throw Error(`Missing or out-of-order kind ${kind} stage`);
 const acquired=admission.boundary.effectiveTime;
 if(acquired<ready.elapsed||acquired>admission.elapsed||!Number.isFinite(draw.elapsed)||draw.elapsed<acquired)
  throw Error(`Kind ${kind} execution lies outside its witnessed clocks`);
 return {dispatch,prepare,ready,admission};
}

const strikePreparationSteps=[
 ['request-received','authorityToSurface'],
 ['surface-entry','ordinaryPublicationLane'],
 ['source-applied','sourcePublication'],
 ['gate-owners-ready','gateOwners'],
 ['center-ready','centerGeometry'],
 ['publication-held','presentationHold'],
 ['terrain-ready','terrainSupport'],
 ['rig-ready','animalRig'],
 ['tickets-ready','pipelineTickets'],
 ['previous-frame-settled','previousFrame'],
 ['scene-recorded','sceneRecording'],
 ['packet-ready','packetRetention'],
];

export function firstStrikePreparation({draw,stages,surface}){
 const {prepare,ready}=raidAdmissionStages({draw,stages},27);
 const related=surface.filter(row=>row.actorId===draw.ref.actorId&&row.requestSequence===draw.ref.requestSequence&&
  sameBoundary(row.boundary,prepare.boundary));
 const expected=strikePreparationSteps.map(([stage])=>stage);
 const actual=related.map(row=>row.stage);
 if(actual.length!==expected.length||actual.some((stage,i)=>stage!==expected[i]))
  throw Error('Incomplete or ambiguous Strike27 Surface preparation');
 const marks=[prepare,...related,ready];
 if(marks.some((row,i)=>!Number.isFinite(row.at)||i>0&&row.at<marks[i-1].at)||
    related.some((row,i)=>!Number.isSafeInteger(row.sequence)||row.sequence<0||i>0&&row.sequence<related[i-1].sequence))
  throw Error('Out-of-order Strike27 Surface preparation');
 return {
  marks:related,
  wallMilliseconds:Object.fromEntries([...strikePreparationSteps.map(([,field],i)=>[field,marks[i+1].at-marks[i].at]),
   ['surfaceToAuthority',ready.at-related.at(-1).at]]),
 };
}

// Each ticket can be queued again, or compile more than one pass. Draw does
// not grant the ticket until the renderer has settled every required pass.
export function firstStrikePipelineTiming({draw,surface,pipelines}){
 const ref=draw.ref;
 const marks=pipelines.filter(row=>row.actorId===ref.actorId&&row.requestSequence===ref.requestSequence&&
  sameBoundary(row.boundary,ref.worldBoundary));
 const start=surface.find(row=>row.stage==='rig-ready')?.at,end=surface.find(row=>row.stage==='tickets-ready')?.at;
 if(!marks.length||!Number.isFinite(start)||!Number.isFinite(end)||
    marks.some((row,i)=>!Number.isFinite(row.at)||row.at<start||row.at>end||i>0&&row.at<marks[i-1].at||
     !Number.isSafeInteger(row.ticketSerial)||row.ticketSerial<1))
  throw Error('Missing or out-of-order Strike27 pipeline marks');

 const byTicket=new Map();
 for(const mark of marks){
  if(!byTicket.has(mark.ticketSerial))byTicket.set(mark.ticketSerial,[]);
  byTicket.get(mark.ticketSerial).push(mark);
 }
 const tickets=Array.from(byTicket,([serial,rows])=>{
  const first=rows[0],last=rows.at(-1),attempts=rows.filter(row=>row.step==='enqueued'),
   starts=rows.filter(row=>row.step==='dequeued'),gates=rows.filter(row=>row.step==='prior-post-cleared');
  if(first.step!=='ticket-requested'||last.step!=='ticket-ready'||!attempts.length||
     attempts.length!==starts.length||starts.length!==gates.length||
     attempts.some((row,i)=>row.at>starts[i].at||starts[i].at>gates[i].at||i>0&&row.at<gates[i-1].at)||
     rows.some(row=>row.ticketIndex!==first.ticketIndex||row.root!==first.root))
   throw Error('Incomplete Strike27 pipeline ticket');
  const passMarks=rows.filter(row=>row.step.startsWith('compile-'));
  const passes=[];
  for(let i=0;i<passMarks.length;i+=3){
   const [enter,returned,settled]=passMarks.slice(i,i+3);
   if(enter.step!=='compile-enter'||returned?.step!=='compile-return'||settled?.step!=='compile-settled'||
      ![returned,settled].every(row=>row.passId===enter.passId&&row.pass===enter.pass&&row.light===enter.light))
    throw Error('Incomplete Strike27 pipeline pass');
   passes.push({pass:enter.pass,passId:enter.passId,...(enter.light===undefined?{}:{light:enter.light}),
    recordingMs:returned.at-enter.at,settlingMs:settled.at-returned.at});
  }
  if(!passes.length)throw Error('Missing Strike27 pipeline passes');
  const wallMilliseconds={
   queue:attempts.reduce((sum,row,i)=>sum+starts[i].at-row.at,0),
   priorFramePost:starts.reduce((sum,row,i)=>sum+gates[i].at-row.at,0),
   recording:passes.reduce((sum,pass)=>sum+pass.recordingMs,0),
   settling:passes.reduce((sum,pass)=>sum+pass.settlingMs,0),
  };
  wallMilliseconds.other=last.at-first.at-Object.values(wallMilliseconds).reduce((sum,time)=>sum+time,0);
  if(wallMilliseconds.other< -1e-6)throw Error('Overlapping Strike27 pipeline spans');
  return {serial,index:first.ticketIndex,materials:first.materials,attempts:attempts.length,at:first.at,readyAt:last.at,passes,wallMilliseconds};
 });
 if(tickets.some((ticket,i)=>i>0&&ticket.at<tickets[i-1].readyAt))throw Error('Overlapping Strike27 pipeline tickets');
 const wallMilliseconds=Object.fromEntries(Object.keys(tickets[0].wallMilliseconds).map(key=>[key,tickets.reduce((sum,t)=>sum+t.wallMilliseconds[key],0)]));
 wallMilliseconds.betweenTickets=end-start-tickets.reduce((sum,t)=>sum+t.readyAt-t.at,0);
 return {tickets,wallMilliseconds};
}

// Three r180 records compileAsync's render list synchronously once initialized.
// Observe that recording without keeping hooks installed during GPU settlement.
export function observeStrikePipelineCompile(renderer,operation,report,originFor=()=>null){
 const nodes=renderer._nodes,pipelines=renderer._pipelines,backend=renderer.backend;
 const getNode=nodes.getForRender,getPipeline=pipelines.getForRender;
 const createPipeline=backend.createRenderPipeline,createProgram=backend.createProgram;
 const rows=[],programs=[],createdPipelines=[],nodeAccess=new WeakMap(),ids=new WeakMap();
 let nextId=0;
 function pipelineId(pipeline){
  if(!ids.has(pipeline))ids.set(pipeline,++nextId);
  return ids.get(pipeline);
 }
 function shader(code){
  let hash=2166136261;
  for(let i=0;i<code.length;i++)hash=Math.imul(hash^code.charCodeAt(i),16777619);
  return [code.length,hash>>>0];
 }
 nodes.getForRender=function(render){
  const cached=this.data.get(render)?.nodeBuilderState?'render-object':this.nodeBuilderCache.has(this.getForRenderCacheKey(render))?'shared':'new';
  const before=performance.now();
  const result=getNode.call(this,render);
  const ms=performance.now()-before,previous=nodeAccess.get(render);
  if(previous)previous.ms+=ms;
  else nodeAccess.set(render,{cached,ms});
  return result;
 };
 backend.createProgram=function(program){
  programs.push({id:program.id,stage:program.stage,name:program.name});
  return createProgram.call(this,program);
 };
 backend.createRenderPipeline=function(render,promises){
  const id=pipelineId(render.pipeline),before=promises?.length??0;
  const result=createPipeline.call(this,render,promises);
  createdPipelines.push({id,asyncPromises:(promises?.length??0)-before});
  return result;
 };
 pipelines.getForRender=function(render,promises){
  const before=promises?.length??0,pipeline=getPipeline.call(this,render,promises);
  if(pipeline){
   const {vertexProgram,fragmentProgram}=pipeline;
   rows.push({name:render.material.name,source:render._sourceMaterial?.name,
    mesh:render.object.id,meshName:render.object.name,geometry:render.geometry.id,materialId:render.material.id,
    skinned:render.object.isSkinnedMesh===true,layout:Object.keys(render.geometry.attributes).sort(),
    nodeKey:render.initialCacheKey,context:render.context.id,lights:render.lightsNode?.id,
    node:nodeAccess.get(render)??null,pipeline:pipelineId(pipeline),pipelineKey:pipeline.cacheKey,
    origin:originFor(pipeline),awaited:(promises?.length??0)-before,
    vertex:{id:vertexProgram.id,source:shader(vertexProgram.code)},fragment:{id:fragmentProgram.id,source:shader(fragmentProgram.code)}});
  }
  return pipeline;
 };
 try{return operation();}finally{
  nodes.getForRender=getNode;pipelines.getForRender=getPipeline;
  backend.createRenderPipeline=createPipeline;backend.createProgram=createProgram;
  report({rows,programs,createdPipelines});
 }
}
