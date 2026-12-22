'use strict';
const fs = require('node:fs');
function rows(path, required) {
  const lines=fs.readFileSync(path,'utf8').trim().split(/\r?\n/);
  const names=lines.shift().split(',');
  for(const name of required) if(!names.includes(name)) throw Error('missing column '+name+' in '+path);
  return lines.filter(Boolean).map(line=>{const values=line.split(',');if(values.length!==names.length)throw Error('invalid CSV row');return Object.fromEntries(names.map((n,i)=>[n,values[i]]));});
}
function correlate(frames, acquisitions, fences, threshold=50000000n) {
  const a=new Map(acquisitions.map(x=>[x.end_ns,x]));
  // These are CPU observations. Never treat an unpolled fence as proof of GPU work.
  const samples=fences.map(x=>{
    const returned=BigInt(x.submit_return_ns), observed=BigInt(x.observed_ns);
    if(returned<BigInt(x.submit_begin_ns)||observed<returned) throw Error('invalid fence clock');
    return {returned,observed,frame:x.frame};
  });
  return frames.filter(f=>f.scene==='0' && BigInt(f.frame_ns)>threshold).map(f=>{
    const split=a.get(f.end_ns);if(!split)return {end_ns:f.end_ns,error:'missing acquisition sample'};
    if(split.scene!==f.scene) throw Error('scene mismatch');
    const end=BigInt(f.end_ns),start=end-BigInt(f.submit_ns)-BigInt(f.prepare_ns)-BigInt(f.acquire_ns);
    const waitStart=start+BigInt(split.command_ns),waitEnd=waitStart+BigInt(split.swapchain_wait_ns);
    if(waitEnd!==end-BigInt(f.submit_ns)-BigInt(f.prepare_ns))throw Error('inconsistent timing');
    const pending=samples.filter(x=>x.returned<=waitStart && x.observed>=waitStart);
    const during=samples.filter(x=>x.returned<=waitEnd && x.observed>=waitEnd);
    const previous=samples.filter(x=>x.returned<=waitStart).reduce((a,x)=>!a||x.returned>a.returned?x:a,null);
    return {end_ns:f.end_ns,frame_ms:Number(BigInt(f.frame_ns))/1e6,command_ms:Number(BigInt(split.command_ns))/1e6,
      wait_ms:Number(BigInt(split.swapchain_wait_ns))/1e6,journey_moving:split.journey_moving,
      journey_departing:split.journey_departing,unobserved_at_wait_start:pending.length,
      unobserved_at_wait_end:during.length,previous_fence_frame:previous?.frame??null,
      previous_observation_after_wait_start_ms:previous?Number(previous.observed-waitStart)/1e6:null};
  });
}
if(require.main===module) {
  if(process.argv.length!==5){console.error('usage: node menu-fence-correlate.cjs frames.csv acquire.csv fences.csv');process.exit(2)}
  try {const f=rows(process.argv[2],['end_ns','frame_ns','scene','submit_ns','prepare_ns','acquire_ns']);
    const a=rows(process.argv[3],['end_ns','scene','command_ns','swapchain_wait_ns','journey_moving','journey_departing','overwritten']);
    const q=rows(process.argv[4],['submit_begin_ns','submit_return_ns','observed_ns','frame']);
    console.log(JSON.stringify({acquisition_overwritten:a.some(x=>x.overwritten!=='0'),peaks:correlate(f,a,q)},null,2));
  } catch(e){console.error(e.message);process.exit(1)}
}
module.exports={correlate};
