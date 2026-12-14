import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {deserialize} from '../../src/persistence/snapshots.js';
import {createSpatialGameSession} from '../../src/world/wild-engine/spatial-game-session.js';
import {createSpatialIntentBridge} from '../../src/world/wild-engine/spatial-intent-bridge.js';
import {createSpatialGateIntents} from '../../src/world/wild-engine/spatial-gate-intents.js';

const wasm=new WebAssembly.Module(readFileSync(process.env.QA_BARRIER_WASM??'src/world/wild-engine/spatial-savanna.wasm'));
const state=deserialize(gunzipSync(readFileSync('tests/fixtures/sabana714-d1-two-paid-workers-before-home.json.gz')).toString());
const loaded=new Map(),session=createSpatialGameSession(wasm,state,{loaded:()=>loaded,onData:d=>loaded.set(d.cx+','+d.cz,d)});
try{
 const desired=new Map();
 for(let z=-2;z<=2;z++)for(let x=0;x<=3;x++)desired.set(x+','+z,{cx:x,cz:z,score:Math.abs(x-1)+Math.abs(z)});
 session.stream.plan(desired);
 await session.stream.whenIdle();
 createSpatialIntentBridge(session).resetFromState(state);
 const service=createSpatialGateIntents(session,state),gate={id:'structure-12',kind:'wall',gate:true,material:'zarzas',x:110,z:20,yaw:0,gateOpen:1,status:'intact',hp:60,maxHp:60};
 assert(service.register(gate));
 assert.equal(service.installMechanism(gate.id,gate.material).status,'installed');
 const w=session.core.wasm;
 assert.equal(w.spatial_body_upsert(73,110,16,.28,0,1),1);
 const count=Number(process.argv[2]??1000);
 assert(Number.isSafeInteger(count)&&count>0);
 const run=()=>{for(let i=0;i<count;i++)assert.equal(w.nav_gate_mechanism_segment(12,73,110.05,19.5,110.05,20.5),1);};
 run();
 const cpu=[],wall=[];
 for(let i=0;i<7;i++){
  const start=process.cpuUsage(),at=performance.now();
  run();
  wall.push((performance.now()-at)*1000/count);
  const elapsed=process.cpuUsage(start);
  cpu.push((elapsed.user+elapsed.system)/count);
 }
 // Also step the physical body through the opening, outside the measured loop.
 for(let i=0;i<=40;i++)assert.equal(w.spatial_body_upsert(73,110.05,18+i*.1,.28,0,1),1,'position '+i);
 const median=a=>a.slice().sort((a,b)=>a-b)[3];
 console.log(JSON.stringify({count,cpu,wall,cpuMedianUs:median(cpu),wallMedianUs:median(wall)}));
}finally{session.dispose()}
