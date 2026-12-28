import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceReceipt,integerReceipt,notDispatchedReceipt} from './advance-receipt.mjs';

test('receipt preserves identity and exact certified full or partial input',()=>{
 const request={sequence:5,seconds:.15};
 assert.deepEqual(advanceReceipt(request,{sequence:5,inputSecondsConsumed:.15}),{sequence:5,inputSecondsConsumed:.15});
 assert.deepEqual(advanceReceipt(request,{sequence:5,inputSecondsConsumed:.05}),{sequence:5,inputSecondsConsumed:.05});
 assert.deepEqual(notDispatchedReceipt(request),{sequence:5,inputSecondsConsumed:0});
});
test('older authority without data remains unknown; invalid data never confirms',()=>{
 const request={sequence:5,seconds:.15};
 assert.equal(advanceReceipt(request,{sequence:5,elapsed:.15}),null);
 for(const reply of [{sequence:6,inputSecondsConsumed:0},{sequence:5,inputSecondsConsumed:.16},{sequence:5,inputSecondsConsumed:-1},{sequence:5,inputSecondsConsumed:NaN}])assert.throws(()=>advanceReceipt(request,reply));
 assert.throws(()=>notDispatchedReceipt({sequence:0,seconds:.15}));
});

test('reason is propagated only with identity and a positive tiny remainder',()=>{
 const q={sequence:3,seconds:.15};
 assert.throws(()=>advanceReceipt({...q,seconds:1e-10},{sequence:3,inputSecondsConsumed:0,inputStopReason:'loop-residue'}));
 const n=.14999999997281974;
 assert.deepEqual(advanceReceipt(q,{sequence:3,inputSecondsConsumed:n,inputStopReason:'loop-residue'}),{sequence:3,inputSecondsConsumed:n,inputStopReason:'loop-residue'});
 assert.equal(advanceReceipt(q,{sequence:3,inputStopReason:'loop-residue'}),null);
 for(const r of [{sequence:4,inputSecondsConsumed:n,inputStopReason:'loop-residue'},{sequence:3,inputSecondsConsumed:.15,inputStopReason:'loop-residue'},{sequence:3,inputSecondsConsumed:.05,inputStopReason:'loop-residue'},{sequence:3,inputSecondsConsumed:n,inputStopReason:'other'}])assert.throws(()=>advanceReceipt(q,r));
 assert.deepEqual(advanceReceipt(q,{sequence:3,inputSecondsConsumed:.05}),{sequence:3,inputSecondsConsumed:.05});
});

test('integer clock bridge preserves exact cuts and never rounds a fractional receipt up',()=>{
  const q={micros:140000};
  assert.deepEqual(integerReceipt(q,.14),{inputMicrosConsumed:140000});
  assert.deepEqual(integerReceipt(q,.139999),{inputMicrosConsumed:139999});
  assert.deepEqual(integerReceipt(q,.14-Number.EPSILON),{});
  assert.deepEqual(integerReceipt({},.14),{});
});
