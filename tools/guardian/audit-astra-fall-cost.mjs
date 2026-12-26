import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createWorkerBeastPhysics} from '../../src/simulation/worker-beast-physics.js';
import {encodePhysicsCheckpoint} from '../../src/simulation/physics-checkpoint-codec.js';


const oldFetch=globalThis.fetch;
globalThis.fetch=async path=>new Response(await readFile(new URL('../../public'+path,import.meta.url)));
const nav={actorSurface:()=>0,field:{surface:()=>0},segmentClear:()=>true};
const animal={id:'animal-1',species:'hyena',x:20,z:30,status:'walking',hitsRemaining:2,heading:0,radius:.7,magicHealth:28};
const state={elapsed:10,structures:[],plants:[],workers:[],raid:{animals:[animal],reservations:{}}};
const first=await createWorkerBeastPhysics(state,nav,{actorId:animal.id});
try{
 animal.magicImpact={at:10,point:{x:20,y:1,z:30},ground:0,impactAt:10,direction:{x:1,y:-.2,z:.2},intensity:1};
 first.manager.step(state,.02);
 state.elapsed+=.02;
 first.manager.step(state,.02);
 assert.equal(animal.magicDown.phase,'falling');
 function encode(){return encodePhysicsCheckpoint(first.checkpointFall())}
 const bytes=encode(), samples=[];
 const count=bytes.length<2000?10000:100;
 for(let n=0;n<6;n++){
  const start=process.cpuUsage(),at=performance.now();
  for(let i=0;i<count;i++)encode();
  const cpu=process.cpuUsage(start);
  if(n)samples.push([(cpu.user+cpu.system)/count,(performance.now()-at)*1000/count]);
 }
 console.log({bytes:bytes.length,count,samples,medianCpuUs:samples.map(s=>s[0]).sort((a,b)=>a-b)[2]});
}finally{first.dispose();globalThis.fetch=oldFetch;}