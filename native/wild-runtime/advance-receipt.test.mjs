import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceReceipt,notDispatchedReceipt} from './advance-receipt.mjs';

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
