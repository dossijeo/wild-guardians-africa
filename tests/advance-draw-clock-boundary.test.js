import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdvanceDrawClockBoundary} from '../src/simulation/advance-draw-clock-boundary.js';

test('direct permits keep their order behind the result publication',()=>{
 const boundary=createAdvanceDrawClockBoundary(),wire=[];
 boundary.begin();
 for(const clock of [1,2,3])boundary.clock(()=>wire.push(clock));
 assert.deepEqual(wire,[]);
 wire.push('result');boundary.release();
 assert.deepEqual(wire,['result',1,2,3]);
});

test('a failed plain advance discards its permits without affecting a later boundary',()=>{
 const boundary=createAdvanceDrawClockBoundary(),wire=[];
 boundary.begin();boundary.clock(()=>wire.push('discarded'));
 assert.throws(()=>boundary.begin(),/already open/);
 boundary.discard();boundary.release();boundary.begin();
 boundary.clock(()=>wire.push('next'));boundary.release();
 assert.deepEqual(wire,['next']);
});

test('a dependent Draw exchange releases preceding permits and continues live',()=>{
 const boundary=createAdvanceDrawClockBoundary(),wire=[];
 boundary.begin();boundary.clock(()=>wire.push('before fence'));
 boundary.release();wire.push('fence');boundary.clock(()=>wire.push('after fence'));
 boundary.release();
 assert.deepEqual(wire,['before fence','fence','after fence']);
});
