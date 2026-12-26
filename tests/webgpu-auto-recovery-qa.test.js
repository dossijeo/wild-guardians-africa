import test from 'node:test';
import assert from 'node:assert/strict';
import {createWebGpuAutoRecoveryQa} from '../src/app/webgpu-auto-recovery-qa.js';
import {createWebGpuAutoRecovery} from '../src/app/webgpu-auto-recovery.js';

test('recovery diagnostics report the active stage and current ownership',async()=>{let markDone,recoveryDone,current=true;const auto=createWebGpuAutoRecovery({isCurrent:()=>current,markLost:()=>new Promise(resolve=>{markDone=resolve;}),recover:()=>new Promise(resolve=>{recoveryDone=resolve;})});try{assert.equal(auto.status().stage,'idle');assert.equal(auto.trigger(Error('WebGPU device lost: test')),true);await Promise.resolve();assert.equal(auto.status().stage,'mark-lost');markDone();await Promise.resolve();assert.equal(auto.status().stage,'recover');assert.equal(auto.status().current,true);current=false;assert.equal(auto.status().current,false);recoveryDone();await new Promise(resolve=>setImmediate(resolve));assert.equal(auto.status().stage,'idle');}finally{auto.dispose();}});

test('historical errors recover only with explicit capability and coalesce simultaneous failure signals',async()=>{const failure=Object.assign(Error('lost interval'),{code:'historical-playback-invalidated'}),terrain=Object.assign(Error('lost terrain'),{code:'historical-terrain-detached'}),calls=[];let release;const disabled=createWebGpuAutoRecovery({isCurrent:()=>true,markLost:async()=>{},recover:async()=>{}});assert.equal(disabled.trigger(failure),false);disabled.dispose();const enabled=createWebGpuAutoRecovery({historicalRecovery:true,isCurrent:()=>true,markLost:()=>new Promise(resolve=>{calls.push('lost');release=resolve;}),recover:async()=>calls.push('recover')});try{assert.equal(enabled.trigger(failure),true);await Promise.resolve();assert.equal(enabled.trigger(terrain),true);release();await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(calls,['lost','recover']);}finally{enabled.dispose();}});
test('coalesced device losses do not swallow a failed replacement or unrelated failure',async()=>{const calls=[];let release;const auto=createWebGpuAutoRecovery({isCurrent:()=>true,markLost:()=>new Promise(resolve=>{release=resolve;}),recover:async()=>{throw Error('replacement failed');},onError:error=>calls.push(error.message)});try{assert.equal(auto.trigger(Error('WebGPU device lost: original')),true);await Promise.resolve();assert.equal(auto.trigger(Error('WebGPU device lost: duplicate')),true);assert.equal(auto.trigger(Error('unrelated renderer failure')),false);release();await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(calls,['replacement failed']);}finally{auto.dispose();}});

test('only a device loss starts one ordered recovery and suppresses overlapping attempts',async()=>{
 const calls=[];let release;const gate=new Promise(resolve=>release=resolve),auto=createWebGpuAutoRecoveryQa({isCurrent:()=>true,markLost:async()=>{calls.push('lost');await gate;},recover:async()=>calls.push('recover'),onError:e=>calls.push(e.message)});assert.equal(auto.trigger(Error('other failure')),false);assert.equal(auto.trigger(Error('WebGPU device lost: destroyed')),true);assert.equal(auto.trigger(Error('WebGPU device lost: again')),true);await Promise.resolve();assert.deepEqual(calls,['lost']);release();await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(calls,['lost','recover']);assert.equal(auto.status().recovering,false);auto.dispose();assert.equal(auto.trigger(Error('WebGPU device lost: disposed')),false);
});
test('failure or changed world never starts replacement and is reported only for current world',async()=>{
 const calls=[];let current=true;const auto=createWebGpuAutoRecoveryQa({isCurrent:()=>current,markLost:async()=>{throw Error('journal saturated');},recover:async()=>calls.push('recover'),onError:e=>calls.push(e.message)});auto.trigger(Error('WebGPU device lost: x'));await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(calls,['journal saturated']);const other=createWebGpuAutoRecoveryQa({isCurrent:()=>current,markLost:async()=>{current=false;},recover:async()=>calls.push('unexpected'),onError:e=>calls.push(e.message)});assert.equal(other.trigger(Error('WebGPU device lost: x')),true);await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(calls,['journal saturated']);
});
test('a synchronous loss error does not leave a permanently pending attempt',async()=>{const errors=[],auto=createWebGpuAutoRecoveryQa({isCurrent:()=>true,markLost(){throw Error('no base');},recover(){throw Error('unexpected');},onError:error=>errors.push(error.message)});assert.equal(auto.trigger(Error('WebGPU device lost: x')),true);await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(errors,['no base']);assert.equal(auto.status().recovering,false);});
test('backpressure detachment starts recovery without marking the channel lost twice',async()=>{const calls=[],auto=createWebGpuAutoRecoveryQa({isCurrent:()=>true,markLost:async()=>calls.push('mark'),recover:async()=>calls.push('recover')});assert.equal(auto.triggerDetached(),true);await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(calls,['recover']);auto.dispose();assert.equal(auto.triggerDetached(),false);});
test('backpressure detachment arriving during a device-loss mark permits one recovery',async()=>{const calls=[];let reject;const auto=createWebGpuAutoRecoveryQa({isCurrent:()=>true,markLost:()=>new Promise((_,r)=>{reject=r;}),recover:async()=>calls.push('recover'),onError:e=>calls.push(e.message)});assert.equal(auto.trigger(Error('WebGPU device lost: x')),true);await Promise.resolve();assert.equal(auto.triggerDetached(),true);reject(Error('already detached'));await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(calls,['recover']);assert.equal(auto.status().recovering,false);});
test('disposing the general coordinator prevents a late replacement',async()=>{let finish;const calls=[],auto=createWebGpuAutoRecovery({isCurrent:()=>true,markLost:()=>new Promise(resolve=>{finish=resolve;}),recover:async()=>calls.push('recover'),onError:e=>calls.push(e.message)});assert.equal(auto.trigger(Error('WebGPU device lost: x')),true);await Promise.resolve();auto.dispose();finish();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(calls,[]);assert.equal(auto.status().closed,true);});

test('a retryable attachment failure triggers one bounded recovery retry',async()=>{
 const calls=[];let attempts=0;const auto=createWebGpuAutoRecovery({isCurrent:()=>true,markLost:async()=>calls.push('lost'),recover:async()=>{calls.push('recover');if(++attempts===1){const error=Error('attachment timed out');error.retryable=true;throw error;}},onError:error=>calls.push(error.message)});
 try{assert.equal(auto.trigger(Error('WebGPU device lost: test')),true);await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(calls,['lost','recover','recover']);assert.equal(auto.status().recovering,false);}finally{auto.dispose();}
});
test('a second retryable failure is reported without another attempt',async()=>{
 let attempts=0;const errors=[],auto=createWebGpuAutoRecovery({isCurrent:()=>true,markLost:async()=>{},recover:async()=>{attempts++;const error=Error('still unavailable');error.retryable=true;throw error;},onError:error=>errors.push(error.message)});
 try{auto.trigger(Error('WebGPU device lost: test'));await new Promise(resolve=>setTimeout(resolve,0));assert.equal(attempts,2);assert.deepEqual(errors,['still unavailable']);}finally{auto.dispose();}
});

test('initial markLost timeout closes later triggers and never runs a recovery attempt',async()=>{let notice=null,attempts=0,fenced=0;const auto=createWebGpuAutoRecovery({historicalRecovery:true,isCurrent:()=>true,onBegin:()=>fenced++,markLost:async()=>{throw Error('Visual recovery request timed out');},recover:async()=>attempts++,onError:error=>notice=error});try{assert.equal(auto.trigger(Object.assign(Error('invalidated'),{code:'historical-playback-invalidated'})),true);assert.equal(fenced,1);await new Promise(resolve=>setImmediate(resolve));assert.equal(notice?.code,'visual-recovery-indeterminate');assert.match(notice.message,/timed out/);assert.equal(auto.status().blocked,true);assert.equal(attempts,0);assert.equal(auto.triggerDetached(),false);assert.equal(auto.trigger(Object.assign(Error('again'),{code:'historical-playback-invalidated'})),false);assert.equal(fenced,1);}finally{auto.dispose();}});
test('native obsolete frames require recovery capability, coalesce and rebuild after markLost',async()=>{
 const failure=Object.assign(Error('physical world changed'),{code:'remote-frame-native-mutation-obsolete'}),calls=[];let release;
 const disabled=createWebGpuAutoRecovery({isCurrent:()=>true,markLost:async()=>{},recover:async()=>{}});
 assert.equal(disabled.trigger(failure),false);disabled.dispose();
 const auto=createWebGpuAutoRecovery({historicalRecovery:true,isCurrent:()=>true,markLost:()=>new Promise(resolve=>{calls.push('lost');release=resolve;}),recover:async()=>calls.push('fresh-baseline')});
 try{
  assert.equal(auto.trigger(failure),true);await Promise.resolve();assert.deepEqual(calls,['lost']);assert.equal(auto.trigger(failure),true);
  release();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(calls,['lost','fresh-baseline']);assert.equal(auto.status().recovering,false);
  assert.equal(auto.trigger(Error('remote-frame-native-mutation-obsolete')),false);
 }finally{auto.dispose();}
});

test('detached viewer loss coalesces without negotiating a pause with the simulation',async()=>{
 let count=0;
 const auto=createWebGpuAutoRecovery({isCurrent:()=>true,markLost:null,recover:()=>{count++;}});
 const loss=Error('WebGPU device lost: Device was destroyed.');
 assert.equal(auto.trigger(loss),true);
 assert.equal(auto.trigger(loss),true);
 await auto.pendingRecovery();
 assert.equal(count,1);
 assert.equal(auto.status().blocked,false);
 assert.equal(auto.trigger(Error('unrelated')),false);
 auto.dispose();
 assert.throws(()=>createWebGpuAutoRecovery({isCurrent:()=>true,markLost:null,recover(){},historicalRecovery:true}),/Invalid/);
});
