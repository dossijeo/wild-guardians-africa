import test from 'node:test';
import assert from 'node:assert/strict';
import {createCharacterPreviewDataClient} from '../src/rendering/character-preview-worker-client.js';

function fixture(){
 const sent=[];let terminated=0;
 const worker={postMessage(m){sent.push(m);},terminate(){terminated++;}};
 const client=createCharacterPreviewDataClient({workerFactory:()=>worker});
 const reply=(data)=>{const m=sent.at(-1);worker.onmessage({data:{id:m.id,session:m.session,...data}});};
 return {client,worker,reply,sent,terminated:()=>terminated};
}
const matches=message=>e=>e.message===message;
test('failure before open retains first cause without replacing argument validation',async()=>{
 const f=fixture();f.worker.onerror({message:'first fault'});f.worker.onerror({message:'later fault'});
 await assert.rejects(f.client.open('/actor'),matches('first fault'));
 await assert.rejects(f.client.loadBitmap('/image'),matches('first fault'));
 await assert.rejects(f.client.open(''),/Invalid character data session/);
 assert.equal(f.terminated(),1);
});
test('pending and subsequently used open session receive first failure',async()=>{
 const f=fixture(),opening=f.client.open('/actor');f.reply({result:{id:'actor',variant:'webp'}});const session=await opening;
 const pending=session.loadPreview();f.worker.onerror({message:'renderer failure'});
 await assert.rejects(pending,matches('renderer failure'));
 await assert.rejects(session.loadPreview(),matches('renderer failure'));
 await assert.rejects(f.client.open('/next'),matches('renderer failure'));
});
test('transfer failure is retained, including open pending',async()=>{
 const f=fixture(),pending=f.client.open('/actor');f.worker.onmessageerror();
 await assert.rejects(pending,/Character data transfer failed/);
 await assert.rejects(f.client.loadArrayBuffer('/data'),/Character data transfer failed/);
});
test('aborted sessions keep AbortError even after unrelated fatal error',async()=>{
 const f=fixture(),abort=new AbortController(),opening=f.client.open('/actor',{signal:abort.signal});
 f.reply({result:{id:'actor',variant:'webp'}});const session=await opening;
 const pending=session.loadPreview();abort.abort();await assert.rejects(pending,{name:'AbortError'});
 f.worker.onerror({message:'later fatal'});await assert.rejects(session.loadPreview(),{name:'AbortError'});
 const already=new AbortController();already.abort();await assert.rejects(f.client.open('/next',{signal:already.signal}),{name:'AbortError'});
});
test('dispose keeps previous voluntary-close semantics',async()=>{
 const f=fixture(),opening=f.client.open('/actor');f.reply({result:{id:'actor',variant:'webp'}});const session=await opening;
 const pending=session.loadPreview();f.client.dispose();await assert.rejects(pending,/Character data worker disposed/);
 await assert.rejects(session.loadPreview(),{name:'AbortError'});await assert.rejects(f.client.open('/next'),/Invalid character data session/);
 assert.equal(f.terminated(),1);
});
