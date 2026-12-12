import test from 'node:test';
import assert from 'node:assert/strict';
import {createWebGpuMudPreparer} from '../src/rendering/webgpu-mud-preparer.js';

class WorkerFake extends EventTarget{
 constructor(){super();this.sent=[];this.terminated=false;}
 postMessage(value){this.sent.push(value);}
 terminate(){this.terminated=true;}
 reply(value){this.dispatchEvent(new MessageEvent('message',{data:value}));}
}
const payload=()=>({cx:0,cz:0,terrain:{positions:new Float32Array(49*49*3)},mudInputs:{cx:0,cz:0,seed:1,scale:.115,site:null,heights:new Float32Array(49*49),inside:Array.from({length:130},()=>[0,0,false]),slopes:Array.from({length:10},()=>[0,0,0])}});
const result=()=>({position:new Float32Array([0,0,0,1,0,0,0,0,1]),normal:new Float32Array([0,1,0,0,1,0,0,1,0]),uv:new Float32Array(6),userData:{mudPatches:1}});
test('mud preparation preserves the confirmed snapshot and returns owned geometry',async()=>{
 const worker=new WorkerFake(),preparer=createWebGpuMudPreparer({worker}),input=payload(),pending=preparer.prepare(input,1);assert.notEqual(worker.sent[0].input.heights,input.mudInputs.heights);worker.reply({id:worker.sent[0].id,result:result()});const geometry=await pending;assert.equal(geometry.attributes.position.count,3);assert.equal(input.mudInputs.heights.length,49*49);geometry.dispose();preparer.dispose();assert.equal(worker.terminated,true);
});
test('a regional patch requires a contour for each vertex before admission',async()=>{
 const worker=new WorkerFake(),preparer=createWebGpuMudPreparer({worker,blendGround:true}),input=payload();
 input.terrain.indices=new Uint16Array([0,49,1]);input.terrain.positions[3]=1;
 try{
  const pending=preparer.prepare(input,1);
  assert.equal(worker.sent[0].input.edgeTerrain.indices,input.terrain.indices);
  worker.reply({id:worker.sent[0].id,result:result()});
  await assert.rejects(pending,/mud edges/);
  const next=preparer.prepare(input,2),edge=new Float32Array([0,.42,1.2]);
  worker.reply({id:worker.sent[1].id,result:{...result(),edge}});
  const mesh=await next;assert.equal(mesh.attributes.qaMudEdge.array,edge);mesh.dispose();
 }finally{preparer.dispose();}
});
test('water triangles stay available to the checkpoint while the worker builds the bed',async()=>{
 const worker=new WorkerFake(),preparer=createWebGpuMudPreparer({worker}),input=payload();
 input.mudInputs.terrainState={version:1,biome:'mangrove',seed:1,settlements:[]};
 input.water=new Float32Array(9);
 const bank=new Uint8Array(35*35),bed={nx:2,nz:2,width:1,height:1,minX:0,minZ:0,lo:0,span:1,bytes:new Uint8Array(16)};
 let selected;
 try {
  const request=preparer.prepare(input,1,{onWaterBed:value=>{selected=value;}});
  assert.notEqual(worker.sent[0].input.waterPositions.buffer,input.water.buffer);
  worker.reply({id:worker.sent[0].id,result:null,bank,waterBed:bed});
  assert.equal(await request,null);assert.equal(selected,bed);
  const missing=preparer.prepare(input,2);
  worker.reply({id:worker.sent[1].id,result:null,bank});await assert.rejects(missing,/water bed/);
  const provided=preparer.prepare({...input,waterBed:bed},3);
  assert.equal(worker.sent[2].input.waterPositions,undefined);
  worker.reply({id:worker.sent[2].id,result:null,bank});await provided;
 } finally {preparer.dispose();}
});

test('a region without mud geometry still delivers its bank mask at the prepared revision',async()=>{
 const worker=new WorkerFake(),preparer=createWebGpuMudPreparer({worker}),input=payload();
 input.mudInputs.terrainState={version:1,biome:'mangrove',seed:1,settlements:[]};
 const bank=new Uint8Array(35*35);let ready;
 try{
  const valid=preparer.prepare(input,7,{onBank:value=>{ready=value;}});
  worker.reply({id:worker.sent[0].id,result:null,bank});
  assert.equal(await valid,null);assert.equal(ready,bank);
  const old=preparer.prepare(input,8,{onBank:()=>assert.fail('stale mask')});
  const discarded=assert.rejects(old,/stale|cancelled/i);
  const next=preparer.prepare(input,9,{onBank:()=>assert.fail('invalid mask')});
  const rejected=assert.rejects(next,/prepared mangrove bank/);
  worker.reply({id:worker.sent[1].id,result:null,bank});
  await discarded;
  worker.reply({id:worker.sent[2].id,result:null,bank:new Uint8Array(1)});
  await rejected;
 }finally{preparer.dispose();}
});
test('cancelled and superseded work cannot publish a geometry',async()=>{
 const worker=new WorkerFake(),preparer=createWebGpuMudPreparer({worker}),controller=new AbortController(),input=payload(),old=preparer.prepare(input,1,{signal:controller.signal}),oldFailure=assert.rejects(old,/stale|cancelled/i);controller.abort();const current=preparer.prepare(input,2);await oldFailure;worker.reply({id:worker.sent[0].id,result:result()});assert.equal(worker.sent.length,2);worker.reply({id:worker.sent[1].id,result:null});assert.equal(await current,null);preparer.dispose();
});
