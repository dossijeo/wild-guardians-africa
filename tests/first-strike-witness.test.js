import test from 'node:test';
import assert from 'node:assert/strict';
import {firstStrikeTiming,matchesFirstStrikeAdmission,matchesRaidAdmission,raidAdmissionTiming} from '../tools/guardian/first-strike-witness.mjs';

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
