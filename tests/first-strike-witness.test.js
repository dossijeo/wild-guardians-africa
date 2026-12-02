import test from 'node:test';
import assert from 'node:assert/strict';
import {matchesFirstStrikeAdmission} from '../tools/guardian/first-strike-witness.mjs';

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
