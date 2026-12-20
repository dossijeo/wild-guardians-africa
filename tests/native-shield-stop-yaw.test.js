import test from 'node:test';
import assert from 'node:assert/strict';
import {applyNativeShieldCropStop} from '../src/world/wild-engine/spatial-intent-bridge.js';
const native={targetId:37,x:5,z:9,phase:2,yaw:.22697428142512555};
const animal=()=>({targetId:'plant-37',x:5,z:9,motionPhase:2,heading:.22697428142512563,path:[{x:6,z:10}]});
test('Shield stop accepts rounding noise and keeps the native pose',()=>{
 const a=animal(),p=structuredClone(native);assert.notEqual(a.heading,p.yaw);applyNativeShieldCropStop(a,p);
 assert.deepEqual({x:a.x,z:a.z,heading:a.heading,phase:a.motionPhase,targetId:a.targetId,path:a.path},{x:p.x,z:p.z,heading:p.yaw,phase:p.phase,targetId:'plant-37',path:null});
});
test('Shield stop rejects another target or pose without mutation',()=>{
 for(const changed of [{targetId:38},{x:5.01},{z:9.01},{phase:3},{yaw:.22697429142512555},{yaw:Infinity},{yaw:NaN}]){
  const a=animal(),before=structuredClone(a);assert.throws(()=>applyNativeShieldCropStop(a,{...native,...changed}),/Native Shield stop Game source changed/);assert.deepEqual(a,before);
 }
 for(const heading of [NaN,Infinity,-Infinity]){const a=animal();a.heading=heading;assert.throws(()=>applyNativeShieldCropStop(a,native),/Native Shield stop Game source changed/)}
});
