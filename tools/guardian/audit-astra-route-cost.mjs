// Run from the repository root with Node 20. Use a second file for A/B.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {createSpatialGameSession} from '../../src/world/wild-engine/spatial-game-session.js';
import {createSpatialNavigationMovement} from '../../src/world/wild-engine/spatial-navigation-movement.js';

const files=process.argv.slice(2);
if(!files.length)files.push('src/world/wild-engine/spatial-savanna.wasm');
for(const file of files){
 const bytes=readFileSync(file);
 const state=JSON.parse(gunzipSync(readFileSync('tests/fixtures/sabana712-shield-return.json.gz')));
 const {chunkKeys,navigationView}=state.workerNativeAuthorityCheckpoint;
 const loaded=new Map();
 const session=createSpatialGameSession(new WebAssembly.Module(bytes),state,{
  loaded:()=>loaded,onData:d=>loaded.set(d.cx+','+d.cz,d)
 });
 try{
  const desired=new Map(chunkKeys.map((key,score)=>{
   const [cx,cz]=key.split(',').map(Number);
   return [key,{cx,cz,score}];
  }));
  session.stream.plan(desired);
  await session.stream.whenIdle();
  const nav=createSpatialNavigationMovement(session,state);
  nav.setActiveBounds(navigationView.bounds);
  // Origin and destination observed in the pressure wave. Measure the static
  // grid search, independently of moving leases, route cache and spell timing.
  const a={x:58.04653549194336,z:-2.8902482986450195};
  const b={x:94.44999694824219,z:-3.0722432136535645};
  const radius=1.1;
  nav.spatialSectorRevision(radius,false);
  const w=session.core.wasm;
  const query=()=>w.spatial_world_route(a.x,a.z,b.x,b.z);
  const count=query();
  if(count<=0)throw Error('Missing approach');
  const route=Float32Array.from(new Float32Array(w.memory.buffer,w.spatial_world_route_ptr(),2*count));
  let length=0,from=a;
  for(let i=0;i<route.length;i+=2){
   const to={x:route[i],z:route[i+1]};
   if(!nav.segmentClear(from,to,radius,null,false))throw Error('Obstructed segment');
   length+=Math.hypot(to.x-from.x,to.z-from.z);
   from=to;
  }
  if(Math.hypot(from.x-b.x,from.z-b.z)>1e-4)throw Error('Wrong destination');
  for(let i=0;i<5;i++)query();
  const cpuMs=[],wallMs=[],iterations=50;
  for(let sample=0;sample<5;sample++){
   const t=performance.now(),u=process.cpuUsage();
   for(let i=0;i<iterations;i++)if(query()<=0)throw Error('No path');
   const c=process.cpuUsage(u);
   wallMs.push((performance.now()-t)/iterations);
   cpuMs.push((c.user+c.system)/1000/iterations);
  }
  console.log(JSON.stringify({file,sha256:createHash('sha256').update(bytes).digest('hex'),count,length,iterations,cpuMs,wallMs}));
 }finally{session.dispose();}
}
