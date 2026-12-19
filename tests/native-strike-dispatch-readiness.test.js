import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeIntentProduction} from '../src/simulation/native-intent-production.js';

test('occupied paths retry on the game clock while new orders and free peers proceed',async()=>{
 const state={elapsed:10,workers:[],pauses:[],raid:{animals:[{id:'animal-1'},{id:'animal-2'}]}};
 const calls=[],errors=[];
 let sequence=1,peer=true;
 const producer=createNativeIntentProduction({state,presentation:'none',bodyId:()=>1,
  publicationSequence:()=>1,getPublication:()=>null,getResources:()=>null,terrainManifest:()=>null,
  onError:error=>errors.push(error),planner:{
   nativeAnimalCropState:id=>id==='animal-1'?{mode:1,requestSequence:sequence}:
    peer?{mode:1,requestSequence:7}:null,
   async acquireNativeAnimalRoute({requestSequence}){
    calls.push(requestSequence);
    if(requestSequence!==7)return {status:'blocked'};
    peer=false;
    return {status:'committed'};
   },
  }});
 try{
  await producer.settleStep();
  assert.deepEqual(calls,[1,7]);
  state.elapsed+=.1;
  await producer.settleStep();
  assert.deepEqual(calls,[1,7]);
  sequence=2;
  await producer.settleStep();
  assert.deepEqual(calls,[1,7,2]);
  state.elapsed+=.25;
  await producer.settleStep();
  assert.deepEqual(calls,[1,7,2,2]);
  state.elapsed+=.75;
  await producer.settleStep();
  assert.deepEqual(calls,[1,7,2,2],'let the same traffic clear after a second refusal');
  state.elapsed+=.25;
  await producer.settleStep();
  assert.deepEqual(calls,[1,7,2,2,2]);
  sequence=3;
  await producer.settleStep();
  assert.deepEqual(calls,[1,7,2,2,2,3],'a changed order bypasses the wait');
  assert.deepEqual(errors,[]);
 }finally{producer.dispose();}
});

test('a retained resource defers Strike27 and the next wake reads the current native request',async()=>{
 const actorId='animal-28',state={elapsed:10,workers:[],pauses:[],raid:{animals:[{id:actorId}]}},calls=[],errors=[];
 let retained=true,requestSequence=2,arrived=true,sequence=41;
 const producer=createNativeIntentProduction({state,bodyId:()=>1,publicationSequence:()=>sequence,
  getPublication:()=>({status:()=>({coherent:true,closed:false})}),terrainManifest:()=>({epoch:'fixture',chunks:[]}),
  getResources:()=>({status:()=>({phase:'running',retained,pending:false})}),onError:error=>errors.push(error),
  planner:{nativeAnimalCropState:id=>{
   assert.equal(id,actorId);return {mode:2,purpose:'center',requestSequence,arrived};
  },async acquireNativeAnimalStrike(request){
   calls.push({actorId:request.actorId,requestSequence:request.requestSequence,elapsed:state.elapsed,sequence});
   arrived=false;return {status:'committed'};
  }}});
 try{
  assert.equal(await producer.wake(),null);
  assert.deepEqual(calls,[]);
  // Even if an earlier native request was eligible, the resource owner did
  // not admit it. Releasing the resource cannot resurrect that request.
  state.elapsed+=.05;sequence++;requestSequence++;arrived=false;retained=false;
  assert.equal(await producer.wake(),null);
  arrived=true;
  assert.equal((await producer.wake()).status,'committed');
  assert.equal(await producer.wake(),null);
  assert.deepEqual(calls,[{actorId,requestSequence:3,elapsed:10.05,sequence:42}]);
  assert.deepEqual(errors,[]);
 }finally{producer.dispose();}
});
