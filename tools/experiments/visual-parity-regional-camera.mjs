import {writeFile} from 'node:fs/promises';

// Expose the sent and submitted camera versions without changing the order of either lane.
export async function observeRegionalCamera(page,mode){
 if(mode==='gpu')await page.route('**/src/rendering/webgpu-world-client.js*',async route=>{
  const response=await route.fetch(),source=await response.text(),anchor='cameraVersion++;if(sharedCamera';
  if(source.split(anchor).length!==2)throw Error('Missing sent camera version');
  await route.fulfill({response,body:source.replace(anchor,"cameraVersion++;globalThis.qaRegionalSentCamera={version:cameraVersion,pose:pickCamera};if(sharedCamera")});
 });
 if(mode==='gpu')await page.route('**/src/rendering/remote-webgpu-host.js*',async route=>{
  const response=await route.fetch(),source=await response.text();
  const anchor='inspect: () => ({ ...metrics, hidden,';
  if(source.split(anchor).length!==2)throw Error('Missing active frame inspection');
  await route.fulfill({response,body:source.replace(anchor,anchor+'qaActiveCameraVersion:active?.metadata?.cameraVersion??null,')});
 });
}

export async function captureRegionalCameraTrack(page,mode,canvas,destination){
 const readTrack=()=>page.evaluate(async()=>{
  const {world:w,state}=visualWorld(),inspection=await w.webGpuWorld?.client.inspect(),draw=inspection?.drawExecution?.consumer;
  return {farCoverage:inspection?.farCoverage??null,farDiagnostic:inspection?.farCoverageDiagnostic??null,sent:globalThis.qaRegionalSentCamera,x:w.camera.position.x,t:state.elapsed,clock:state.time,region:inspection?.ground?.horizon??{region:{bounds:w.nearBounds}},
   seq:draw?.samples?.at(-1)?.sequence,cam:draw?.samples?.at(-1)?.cameraVersion??(draw?.activeSequence===draw?.samples?.at(-1)?.sequence?draw?.qaActiveCameraVersion:null),errors:inspection?.ground?.error};
 });
 const track=[await readTrack()];
 for(const [label,offset] of [['west',-55],['return',0]]){
  await page.evaluate(async offset=>{
   const w=visualWorld().world,start=globalThis.regionalStep??0;
   for(let i=1;i<=16;i++){await new Promise(r=>requestAnimationFrame(r));globalThis.regionalStep=start+(offset-start)*i/16;w.updateCamera();w.webGpuWorld?.sync();}
  },offset);
  const old=track.at(-1),deadline=Date.now()+45000;
  let found=null,settled=null;
  while(Date.now()<deadline){
   const before=await readTrack();
   if(before.errors||before.region?.failed)throw Error(JSON.stringify(before));
   if(before.region?.region&&!before.region.pending&&(mode==='gl'||before.seq>old.seq&&before.cam===before.sent?.version&&before.cam>old.cam)){
    if(mode==='gpu'&&(!settled||settled.cam!==before.cam||settled.seq===before.seq)){
     settled=before;await page.waitForTimeout(300);continue;
    }
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const pixels=await canvas.screenshot();const after=await readTrack();
    if(after.x===before.x&&(mode==='gl'||after.cam===before.cam&&after.cam===after.sent?.version)&&!after.region?.pending&&JSON.stringify(after.region?.region)===JSON.stringify(before.region.region)){
     await writeFile(destination+'-'+label+'.png',pixels);found=after;break;
    }
   }await page.waitForTimeout(300);
  }
  if(!found)throw Error('No matching submitted camera '+JSON.stringify(await readTrack()));
  track.push(found);
 }
 await writeFile(destination+'-track.json',JSON.stringify(track,null,2));
}
