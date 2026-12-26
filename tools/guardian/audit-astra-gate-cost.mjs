import {nativeGateCrossingFixture as setup} from '../../tests/helpers/native-gate-crossings.js';
import assert from 'node:assert/strict';
for(const material of ['zarzas','empalizada','reforzado']){
 const f=setup({materials:[material],opening:1}),w=f.w;
 try{
  for(const [i,[x,z]] of [[.25,-1.45],[.25,1.55],[-.35,-1.67],[.52,-1.35]].entries()){
   const p=f.point(x,z);assert.equal(w.spatial_body_upsert(73+i,p.x,p.z,.12,1,1),1);
  }
  const size=Number(process.argv[2]??100000);
  assert(Number.isSafeInteger(size)&&size>0); const run=()=>{
   for(let i=0;i<size;i++)assert.equal(w.nav_gate_prepare_motion(1),1);
  };
  run();
  const measures=()=>[w.nav_gate_sweep_pairs(),w.nav_gate_sweep_evaluations(),w.nav_gate_static_evaluations()];
  const start=measures(),costs=[],wall=[];
  for(let n=0;n<7;n++){
   const cpu=process.cpuUsage(),t=performance.now();
   run();
   wall.push(+((performance.now()-t)*1000/size).toFixed(3));
   const d=process.cpuUsage(cpu);
   costs.push((d.user+d.system)/size);
  }
  console.log(material,JSON.stringify({samples:size,perCall:measures().map((x,i)=>(x-start[i])/(size*7)),wallMedian:wall.sort((a,b)=>a-b)[3],cpuUs:costs,median:costs.slice().sort((a,b)=>a-b)[3]}))
 }finally{f.session.dispose()}
}