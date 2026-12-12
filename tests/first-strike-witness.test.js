import test from 'node:test';
import assert from 'node:assert/strict';
import {firstStrikePipelineTiming,firstStrikePreparation,firstStrikeTiming,matchesFirstStrikeAdmission,matchesRaidAdmission,observeStrikePipelineCompile,raidAdmissionTiming} from '../tools/guardian/first-strike-witness.mjs';

const prepared={version:1,authorityEpoch:'a',nativeSession:1,ticket:4,effectiveTime:408.7};
const acquired={...prepared,ticket:5,effectiveTime:410};
const draw={ref:{kind:27,actorId:28,requestSequence:2,worldBoundary:prepared},executionEpoch:410};
const receipt={stage:'admission-result',status:'committed',actorId:'animal-28',requestSequence:2,preparedBoundary:prepared,boundary:acquired};

test('Draw can retain the prepared ticket while executing on the acquired clock',()=>{
 assert.equal(matchesFirstStrikeAdmission(draw,receipt),true);
});

test('a prepared ticket alone does not prove the execution clock',()=>{
 assert.equal(matchesFirstStrikeAdmission(draw,{...receipt,boundary:prepared}),false);
 assert.equal(matchesFirstStrikeAdmission({...draw,executionEpoch:undefined},receipt),false);
});

test('rejects a foreign request, prepared ticket or acquired epoch',()=>{
 assert.equal(matchesFirstStrikeAdmission(draw,{...receipt,requestSequence:3}),false);
 assert.equal(matchesFirstStrikeAdmission(draw,{...receipt,preparedBoundary:{...prepared,ticket:3}}),false);
 assert.equal(matchesFirstStrikeAdmission(draw,{...receipt,boundary:{...acquired,authorityEpoch:'other'}}),false);
});

const row=(stage,elapsed,at,boundary=prepared)=>({stage,elapsed,at,boundary,actorId:'animal-28',requestSequence:2});
const timingDraw={...draw,elapsed:410.125};
const stages=[row('dispatch',408.7,0),row('prepare',408.7,10),row('ready',409.75,2610),{...receipt,elapsed:410,at:3160}];

test('separates logical advancement from elapsed wall time and acquisition from first draw',()=>{
 const timing=firstStrikeTiming({draw:timingDraw,stages});
 assert.equal(timing.acquired,410);
 assert.equal(timing.firstDraw,410.125);
 assert.ok(Math.abs(timing.prepareToReadySeconds-1.05)<1e-10);
 assert.equal(timing.readyToAcquiredSeconds,.25);
 assert.equal(timing.prepareToReadyMs,2600);
 assert.equal(timing.readyToResultMs,550);
});

test('does not attribute READY for another proposal or a sample before acquisition',()=>{
 const wrong=[...stages];wrong[2]=row('ready',409.75,2610,{...prepared,ticket:9});
 assert.throws(()=>firstStrikeTiming({draw:timingDraw,stages:wrong}),/Missing or out-of-order/);
 assert.throws(()=>firstStrikeTiming({draw:{...timingDraw,elapsed:409},stages}),/outside/);
});

test('separates Route26 READY and acquisition without accepting it as Strike27',()=>{
 const route={...timingDraw,ref:{...draw.ref,kind:26,purpose:'center'}};
 assert.ok(matchesRaidAdmission(route,receipt,26));
 assert.equal(matchesRaidAdmission(draw,receipt,26),false);
 assert.equal(matchesFirstStrikeAdmission(route,receipt),false);
 assert.deepEqual(raidAdmissionTiming({draw:route,stages},26),firstStrikeTiming({draw:timingDraw,stages}));
});

const surface=['request-received','surface-entry','source-applied','gate-owners-ready','center-ready','publication-held',
 'terrain-ready','rig-ready','tickets-ready','previous-frame-settled','scene-recorded','packet-ready'].map((stage,i)=>({
  stage,boundary:prepared,actorId:28,requestSequence:2,sequence:32+Math.min(i,4),at:100+i*200,
 }));

test('accounts for the entire Strike27 preparation without borrowing another request or acquired ticket',()=>{
 const unrelated=[{...surface[0],actorId:29},{...surface[0],requestSequence:3},{...surface[0],boundary:acquired}];
 const measurement=firstStrikePreparation({draw:timingDraw,stages,surface:[...unrelated,...surface]});
 assert.deepEqual(measurement.marks,surface);
 assert.equal(measurement.wallMilliseconds.authorityToSurface,90);
 assert.equal(measurement.wallMilliseconds.centerGeometry,200);
 assert.equal(measurement.wallMilliseconds.surfaceToAuthority,310);
 assert.equal(Object.values(measurement.wallMilliseconds).reduce((a,b)=>a+b),firstStrikeTiming({draw:timingDraw,stages}).prepareToReadyMs);
});

test('rejects absent, duplicate and backwards preparation observations',()=>{
 const measure=rows=>firstStrikePreparation({draw:timingDraw,stages,surface:rows});
 assert.throws(()=>measure(surface.slice(1)),/Incomplete or ambiguous/);
 assert.throws(()=>measure([surface[0],...surface]),/Incomplete or ambiguous/);
 assert.throws(()=>measure([...surface.slice(0,-1),{...surface.at(-1),at:2700}]),/Out-of-order/);
 assert.throws(()=>measure([...surface.slice(0,-1),{...surface.at(-1),sequence:32}]),/Out-of-order/);
});

const pipelineMark=(step,at,extra={})=>({step,at,ticketSerial:1,ticketIndex:0,root:4,actorId:28,requestSequence:2,
 boundary:prepared,materials:['Animal coat'],...extra});
const compileMarks=(pass,times,extra={})=>times.map((at,i)=>pipelineMark(['compile-enter','compile-return','compile-settled'][i],at,{pass,passId:1,...extra}));
const pipelineRows=[
 pipelineMark('ticket-requested',1510),pipelineMark('enqueued',1515),pipelineMark('dequeued',1535),pipelineMark('prior-post-cleared',1545),
 ...compileMarks('color',[1550,1556,1570]),...compileMarks('shadow',[1571,1580,1600],{light:5}),pipelineMark('ticket-ready',1605),
];

test('accounts for waiting, synchronous recording and completion of each pipeline pass',()=>{
 const measured=firstStrikePipelineTiming({draw:timingDraw,surface,pipelines:[pipelineMark('enqueued',0,{boundary:acquired}),...pipelineRows]});
 assert.deepEqual(measured.wallMilliseconds,{queue:20,priorFramePost:10,recording:15,settling:34,other:16,betweenTickets:105});
 assert.deepEqual(measured.tickets[0].passes.map(p=>[p.pass,p.recordingMs,p.settlingMs]),[['color',6,14],['shadow',9,20]]);
});

test('rejects a partial, foreign or mismatched pipeline completion',()=>{
 const measure=pipelines=>firstStrikePipelineTiming({draw:timingDraw,surface,pipelines});
 assert.throws(()=>measure(pipelineRows.filter(r=>r.step!=='prior-post-cleared')),/Incomplete Strike27 pipeline ticket/);
 assert.throws(()=>measure(pipelineRows.map(r=>r.step==='compile-settled'?{...r,actorId:99}:r)),/Incomplete Strike27 pipeline pass/);
 assert.throws(()=>measure(pipelineRows.map(r=>r.step==='compile-settled'?{...r,passId:2}:r)),/Incomplete Strike27 pipeline pass/);
});

test('preserves the waits and passes of a ticket that is sent back through admission',()=>{
 const pending=pipelineRows.slice(0,-1);
 const secondAttempt=[
  pipelineMark('enqueued',1605),pipelineMark('dequeued',1615),pipelineMark('prior-post-cleared',1620),
  ...compileMarks('color',[1625,1631,1645],{passId:2}),pipelineMark('ticket-ready',1650),
 ];
 const measured=firstStrikePipelineTiming({draw:timingDraw,surface,pipelines:[...pending,...secondAttempt]});
 assert.equal(measured.tickets[0].attempts,2);
 assert.deepEqual(measured.tickets[0].passes.map(p=>[p.pass,p.passId]),[['color',1],['shadow',1],['color',2]]);
 assert.equal(measured.wallMilliseconds.queue,30);
 assert.equal(measured.wallMilliseconds.priorFramePost,15);
});

test('records the first node lookup and issued pipeline work only during compilation recording',()=>{
 const vertex={id:1,stage:'vertex',name:'coat',code:'vertex'};
 const fragment={id:2,stage:'fragment',name:'coat',code:'fragment'};
 const render={object:{id:3,name:'body'},geometry:{id:4,attributes:{position:{}}},material:{id:5,name:'coat'},
  context:{id:6},initialCacheKey:7,pipeline:{cacheKey:'same-key',vertexProgram:vertex,fragmentProgram:fragment}};
 const pending=Promise.resolve(),reports=[];
 const nodes={data:new WeakMap(),nodeBuilderCache:new Map(),getForRenderCacheKey:row=>row.initialCacheKey,
  getForRender(row){if(!this.data.has(row))this.data.set(row,{nodeBuilderState:{}});return this.data.get(row).nodeBuilderState;}};
 const backend={createProgram(){},createRenderPipeline(_row,promises){promises.push(pending);}};
 const pipelines={getForRender(row,promises){nodes.getForRender(row);backend.createProgram(vertex);backend.createRenderPipeline(row,promises);return row.pipeline;}};
 const reloaded={...render,pipeline:{...render.pipeline}};
 const originals=[nodes.getForRender,pipelines.getForRender,backend.createProgram,backend.createRenderPipeline];
 const renderer={_nodes:nodes,_pipelines:pipelines,backend};
 const result=observeStrikePipelineCompile(renderer,()=>{
  nodes.getForRender(render);
  const promises=[];
  pipelines.getForRender(render,promises);
  pipelines.getForRender(reloaded,promises);
  return promises[0];
 },summary=>reports.push(summary),pipeline=>pipeline===render.pipeline?'admitted':null);
 assert.equal(result,pending);
 assert.equal(reports[0].rows[0].node.cached,'new');
 assert.equal(reports[0].rows[0].awaited,1);
 assert.deepEqual(reports[0].rows.map(row=>[row.pipeline,row.pipelineKey,row.origin]),[[1,'same-key','admitted'],[2,'same-key',null]]);
 assert.deepEqual(reports[0].programs,[{id:1,stage:'vertex',name:'coat'},{id:1,stage:'vertex',name:'coat'}]);
 assert.deepEqual(reports[0].createdPipelines,[{id:1,asyncPromises:1},{id:2,asyncPromises:1}]);
 const failure=Error('compile failed');
 assert.throws(()=>observeStrikePipelineCompile(renderer,()=>{throw failure;},summary=>reports.push(summary)),error=>error===failure);
 assert.deepEqual([nodes.getForRender,pipelines.getForRender,backend.createProgram,backend.createRenderPipeline],originals);
 assert.deepEqual(reports[1],{rows:[],programs:[],createdPipelines:[]});
});
