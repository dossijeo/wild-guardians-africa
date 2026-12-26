import test from 'node:test';
import assert from 'node:assert/strict';
import {createAuthorityDispatchFence} from '../src/simulation/authority-dispatch-fence.js';
import {createSimulationAuthorityClient} from '../src/simulation/simulation-authority-client.js';

for(const kind of ['wrong-sequence','wrong-delta-base','messageerror','healthy-wrong-delta-base']){
 test(`invalid authority transport after a posted advance: ${kind}`,async()=>{
  const sent=[],failures=[],dispatchFence=createAuthorityDispatchFence();
  const worker={postMessage:message=>sent.push(message),terminate(){this.terminated=true;}};
  const client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',
   workerFactory:()=>worker,dispatchFence,superviseWorker:true,incrementalPublications:true,
   onTerminalFailure:(error,details)=>failures.push({error,details})});
  try{
   worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;
   const snapshot=client.submit({kind:'snapshot'});
   worker.onmessage({data:{kind:'result',session:'s',sequence:1,snapshot:'{}'}});await snapshot.result;
   const advance=client.submit({kind:'advance',seconds:.05}),ticket=sent.at(-1).advanceDispatchTicket;
   assert(dispatchFence.claimAdvance(ticket));assert(dispatchFence.markAdvancePosted(ticket));
   const lost=kind!=='healthy-wrong-delta-base';
   const rejected=assert.rejects(advance.result,lost?/Authority lost after send/:/delta/i);
   if(lost){
    worker.onerror({message:'Authority lost after send',preventDefault(){}});
    assert.deepEqual(failures,[],'the posted result still has a chance to arrive');
   }
   if(kind==='messageerror')worker.onmessageerror();
   else worker.onmessage({data:{kind:'result',session:'s',sequence:kind==='wrong-sequence'?3:2,
    authorityRecovery:{running:true,base:2},snapshotDelta:{version:1,baseSequence:99,changed:[],removed:[]}}});
   await rejected;
   assert.equal(failures.length,1);assert.deepEqual(failures[0].details,{lostWorker:lost});
   assert.equal(client.status().state,'failed');assert.equal(worker.terminated,true);
   assert.equal(sent.filter(message=>message.kind==='command').length,2);
  }finally{client.dispose();}
 });
}
