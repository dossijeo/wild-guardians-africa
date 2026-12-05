import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {MessageChannel} from 'node:worker_threads';
import {createSimulationAuthority} from '../src/simulation/simulation-authority.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {createFarVisualPortClient,createFarVisualPortServer} from '../src/simulation/far-visual-port.js';
import {validFarContents} from '../src/simulation/far-visual-selection.js';

for(const [save,biome,kind] of [
 ['gran-canon','canyons','horizonTerrain'],
 ['sabana-fases','savanna','regionalGroundTerrain'],
 ['gran-rio','grand_river','regionalGroundTerrain'],
 ['manglares','mangrove','regionalGroundTerrain'],
 ['volcanes','volcanoes','regionalGroundTerrain']
])test(`the ${biome} far ground receives its saved recipe through the confirmed regional port`,async()=>{
 const bytes=readFileSync(`docs/qa/visual-parity-20261203/saves/${save}.json.gz`);
 const options=savedNativeAuthorityOptions(gunzipSync(bytes).toString());
 const wasm=new WebAssembly.Module(readFileSync('src/world/wild-engine/spatial-savanna.wasm'));
 const authority=createSimulationAuthority(wasm,options.snapshot,options.chunkKeys,options);
 const channel=new MessageChannel(),session='horizon-test';
 let revision=authority.farVisualRevision(),afterRead=()=>{};
 const client=createFarVisualPortClient({session,port:channel.port1,sequence:()=>0,revision:()=>revision});
 const server=createFarVisualPortServer({session,query:request=>{
  const result=authority.queryFarVisualChunk(request);afterRead();return result;
 },send:message=>channel.port2.postMessage(message)});
 channel.port1.onmessage=({data})=>client.receive(data);
 channel.port2.onmessage=({data})=>server.receive(data);
 try{
  const request={kind,cx:-1,cz:3,expectedSequence:0,expectedRevision:revision};
  const result=await client.query(request);
  assert.equal(result?.terrain?.biome,biome);
  const otherKind=kind==='horizonTerrain'?'regionalGroundTerrain':'horizonTerrain';
  assert.equal(await client.query({...request,kind:otherKind}),null);
  assert.equal(validFarContents({...request,kind:otherKind},result),false);
  assert.deepEqual(result.terrain,authority.captureFarVisualState().snapshot.terrain);
  assert.ok(result.terrain.settlements.length>0);
  assert.equal(result.instances,undefined);
  assert.equal(validFarContents(request,{...result,terrain:{...result.terrain,seed:-1}}),false);
  assert.throws(()=>client.query({...request,slots:[0]}),/Invalid far visual request/);
  afterRead=()=>{revision++;};
  assert.equal(await client.query(request),null);
 }finally{client.dispose();server.dispose();channel.port1.close();channel.port2.close();authority.dispose();}
});
