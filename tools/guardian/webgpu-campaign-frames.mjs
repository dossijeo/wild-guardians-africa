import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const [path, output] = process.argv.slice(2);
const log = readFileSync(path, 'utf8');
const frames = readFileSync(log.match(/^TRACE (\S+)/m)[1], 'utf8').trim().split(/\r?\n/).flatMap(JSON.parse);
const events = [...log.matchAll(/^ASSET (\d+) (\d+) (.+)/gm)].map(([,time,status,url]) => ({time:+time,status:+status,url}));
const ready = Number(log.match(/^READY (\d+)/m)?.[1]);
const audits = [...log.matchAll(/^AUDIT (.+)/gm)].map(m=>JSON.parse(m[1]));
const pilot = [...log.matchAll(/^log PILOT (\[.*\])/gm)].map(m=>JSON.parse(m[1]));
const live = frames.filter(f => f[0]-f[3] >= ready && f[3]>0);
const dawns = pilot.filter(e=>e[0]==='event'&&e[1]==='Dawn').map(e=>e[3]);
const start=pilot.find(e=>e[0]==='new'||e[0]==='continue');
const firstDay=start?.[0]==='continue' ? (audits[0]?.day??pilot.find(e=>e[0]==='day')?.[1]??1) : 1;
const days = new Map();
const spikes = [];
let assetIndex = 0;
for(const frame of live){
  const day=firstDay+dawns.filter(at=>frame[1]>=at-.0005).length;
  if(!days.has(day))days.set(day,[]);
  days.get(day).push(frame);
  if(frame[3] <= 50) continue;
  const [utcMs,clock,sequence,frameMs,drawMs,firstUse,allocations,uploads,pipelines,queueCallbackMs,
    resourceMs,longestMs,job,attempts] = frame;
  // Correlate completions with the interval. A response does not imply
  // decoding, a GPU upload or a stall on the same thread.
  while(assetIndex < events.length && events[assetIndex].time < utcMs-frameMs) assetIndex++;
  const responses=[];
  for(let i=assetIndex;i<events.length && events[i].time<=utcMs;i++)responses.push(events[i].url);
  spikes.push({day,utcMs,clock,sequence,frameMs,drawMs,firstUse,allocations,uploads,pipelines,
    queueCallbackMs,resourceMs,longestMs,job,attempts,responses});
}
function stats(rows) {
  function distribution(i) {
    const values=rows.map(r=>r[i]).filter(Number.isFinite).sort((a,b)=>a-b);
    const at=p=>values[Math.ceil(p*values.length)-1];
    return {count:values.length,p50:at(.5),p95:at(.95),p99:at(.99),max:at(1)};
  }
  const total = rows.reduce((ms,f)=>ms+f[3],0);
  return {frames:rows.length,seconds:+(total/1000).toFixed(2),fps:+(1000*rows.length/total).toFixed(2),
    frameMs:distribution(3),hostDrawMs:distribution(4),queueCallbackMs:distribution(9),
    bufferWrites:distribution(14),submits:distribution(15),resourceDispatchMs:distribution(10),
    overBudget:[16.67,25,33.34,50,100,250].map(ms=>[ms,rows.filter(f=>f[3]>ms).length]),
    worst:[...rows].sort((a,b)=>b[3]-a[3]).slice(0,8)};
}
const last = audits.at(-1);
const result={ready,mode:log.match(/^MODE (.+)/m)?.[1],adapter:last?.gpu?.info,
  seedAndLocation:start?.slice(1,4),
  completed:last?.completed,result:last?.result,draw:last?.gpu?.frames,
  errors:log.split(/\r?\n/).filter(s=>/^(error |ERROR |CRASH|FAILED |warning worker )/.test(s)),
  metrics:JSON.parse(log.match(/^TOTAL (.+)/m)?.[1]??'null'),
  all:stats(frames),live:stats(live),
  byDay:Array.from(days,([day,rows])=>{
    const {seconds,fps,frameMs,hostDrawMs,queueCallbackMs}=stats(rows);
    return {day,seconds,fps,frames:rows.length,firstClock:rows[0][1],lastClock:rows.at(-1)[1],
      p95:frameMs.p95,worst:frameMs.max,
      over50:rows.filter(r=>r[3]>50).length,over100:rows.filter(r=>r[3]>100).length,
      hostDrawP50:hostDrawMs.p50,queueCallbackP50:queueCallbackMs.p50};
  }),
  firstUse:stats(live.filter(f=>f[5])),replay:stats(live.filter(f=>!f[5])),
  preparing:stats(live.filter(f=>f[6]||f[7]||f[8])),
  steady:stats(live.filter(f=>!f[6]&&!f[7]&&!f[8]))};
console.table(result.byDay.slice(-8));
if(output) {
  writeFileSync(output+'.json',JSON.stringify(result,null,2));
  writeFileSync(output+'.csv.gz',gzipSync(['utcMs,simulationSeconds,sequence,frameMs,hostDrawMs,firstUse,allocations,textureUploads,newPipelines,queueCallbackMs,resourceDispatchMs,longestResourceJobMs,job,drawAttempts,bufferWrites,submits',...frames.map(f=>f.concat(Array(16-f.length).fill(null)).join(','))].join('\n')));
  writeFileSync(output+'-assets.json',JSON.stringify(events));
  writeFileSync(output+'-spikes.json',JSON.stringify(spikes,null,2));
}
