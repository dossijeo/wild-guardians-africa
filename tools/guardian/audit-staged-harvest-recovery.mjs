// QA-only overlays. Run with Node 20 in the checkout under test, using a
// disposable browser context. No saved slots or production sources are edited.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {createServer} from 'vite';

const [fixture,output,playwright,mode='error']=process.argv.slice(2);
if(!fixture||!output||!playwright||!['error','silent','unstamped'].includes(mode))throw Error('Usage: node audit-staged-harvest-recovery.mjs <checkpoint.json> <report.json> <playwright-core path> [error|silent|unstamped]');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',timeout:120000}).trim();
const revision=git('rev-parse','HEAD');
console.log(`Checking tracked files at ${revision.slice(0,9)}`);
const trackedChanges=git('status','--porcelain','-uno');
if(trackedChanges)throw Error('Run the audit from a clean checkout of the revision to qualify');
const raw=readFileSync(fixture),game=JSON.parse(raw),actor=game.workers.find(w=>w.nativeTaskAction?.kind==='harvest');
assert(actor,'Expected a native Harvest checkpoint');
const channel='staged-harvest-'+randomUUID(), ch=JSON.stringify(channel);
function inject(code,anchor,replacement){
 assert.equal(code.split(anchor).length,2,`Missing or ambiguous QA hook: ${anchor}`);
 return code.replace(anchor,replacement);
}
const app='src/app/main.js',worker='src/simulation/simulation-authority-worker.js',host='src/simulation/worker-runtime-host.js',windowRuntime='src/simulation/worker-hosted-runtime.js',draw='src/rendering/remote-webgpu-host.js',resources='src/simulation/native-resource-preparation-client.js',reveal='src/app/worker-loading-reveal.js';
const actorId=Number(actor.id.split('-').at(-1));
const broadcast=`const stagedAudit=new BroadcastChannel(${ch}); const auditSend=(kind,value)=>stagedAudit.postMessage({kind,...value});\n`;
const overlays=new Map([
 [app,broadcast+inject(inject(inject(inject(readFileSync(app,'utf8'),'void startGame(restored.state,{authorityReplacement:true});',
  `auditSend('replacement-start',{elapsed:restored.elapsed,sequence:checkpoint.sequence}); void startGame(restored.state,{authorityReplacement:true});`),
  'if(loadingToken===loadingGeneration){loadingProgress?.fail(e);',`if(loadingToken===loadingGeneration){auditSend('load-error',{message:String(e?.stack??e)});loadingProgress?.fail(e);`),
  'function cancelLoading(failure=null){',`function cancelLoading(failure=null){if(failure)auditSend('load-error',{message:String(failure?.stack??failure)});`),
  'catch{/* An invalid checkpoint leaves the durable save available. */}',`catch(e){auditSend('replacement-rejected',{message:String(e?.message??e)});}`)+`
globalThis.stagedAuditLoad=async loaded=>{if(${mode==='unstamped'})await saves.save(loaded);await startGame(loaded);};
globalThis.stagedAuditSaveReceipt=async slotId=>{
 const record=await saves.records(slotId), loaded=await saves.load(slotId);
 const bytes=new TextEncoder().encode(JSON.stringify([record.primary,record.backup??null]));
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
 return {digest,elapsed:loaded.elapsed,slotId:loaded.slotId};
};
 globalThis.stagedAuditState=()=>{const s=world?.hudOnlyConfirmed?world.actorAudio:state;return {screen,starting,elapsed:s?.elapsed,pauses:s?.pauses,events:s?.events?.filter(e=>['CropPicked','CrateDelivered'].includes(e.type)),runtime:world?.workerRuntime?.status(),gpu:world?.webGpuWorld?.client.status(),notice:document.querySelector('#notices')?.innerText};};
 globalThis.stagedAuditSnapshot=async()=>JSON.parse((await world.workerRuntime.submit({kind:'snapshot'})).snapshot);
 globalThis.stagedAuditDrain=async()=>{const owner=world;await owner.workerRuntime.quiesceNativeIntentProduction();await owner.webGpuWorld.client.dispose();};\n`],
 [reveal,broadcast+inject(readFileSync(reveal,'utf8'),`if(!current()||world.webGpuWorld!==view)throw new DOMException('Loading reveal cancelled','AbortError');`,
  `if(!current()||world.webGpuWorld!==view){auditSend('reveal-cancel',{current:current(),ownerCurrent:ownerCurrent(),aborted:signal?.aborted,viewChanged:world.webGpuWorld!==view,status:client.status()});throw new DOMException('Loading reveal cancelled','AbortError');}`)],
 [worker,broadcast+`let armed=false; stagedAudit.onmessage=({data})=>{if(data==='arm'){armed=true;${mode==='unstamped'?'globalThis.stagedAuditSkipSeal=true;':''}}};\n`+
   inject(readFileSync(worker,'utf8'),'postMessage(staged?{kind:',`if(armed&&staged){armed=false;auditSend('cut',{sequence:result.sequence,elapsed:result.elapsed,ticket:data.advanceDispatchTicket});${mode==='silent'?"self.close();":`setTimeout(()=>{throw Error(${JSON.stringify(mode==='unstamped'?'QA Harvest loss before shared-result stamp':'QA staged Harvest authority loss')});},0);`}return;}\n  postMessage(staged?{kind:`)],
 ...(mode==='unstamped'?[['src/simulation/authority-result-slot.js',broadcast+inject(
  readFileSync('src/simulation/authority-result-slot.js','utf8'),'Atomics.store(header,0,ticket);',
  `if(globalThis.stagedAuditSkipSeal){auditSend('unsealed-write',{ticket,stamp:Atomics.load(header,0),bytes:Atomics.load(header,1)});return true;}
   Atomics.store(header,0,ticket);`)],['src/simulation/native-intent-control-publication.js',broadcast+inject(
  readFileSync('src/simulation/native-intent-control-publication.js','utf8'),'clockReceipts.set(record.clockSequence,clock);return clock;',
  `clockReceipts.set(record.clockSequence,clock);if(globalThis.stagedAuditSkipSeal)auditSend('direct-clock',{clockSequence:record.clockSequence,committedThrough:record.committedThrough});return clock;`)]]:[]),
 [host,broadcast+`let auditNow=0; stagedAudit.onmessage=({data})=>{if(data==='step')auditNow+=50;};\n`+
    inject(inject(inject(inject(readFileSync(host,'utf8'),'runtime=createWorkerGameRuntime({','runtime=createWorkerGameRuntime({now:()=>auditNow,'),
     'self.onmessage=async({data})=>{',`self.onmessage=async({data})=>{if(data?.kind==='command'&&data.command?.kind==='tutorialCommand')auditSend('host-tutorial',{id:data.id,action:data.command.action,hostFailed});`),
     'const current=runtime?.status();',`const current=runtime?.status();auditSend('host-terminal-state',{current});`),
     "postMessage({kind:'failure',session:failedSession",`auditSend('host-cut',{authorityCut,message:error?.message}); postMessage({kind:'failure',session:failedSession`)],
 [windowRuntime,broadcast+inject(readFileSync(windowRuntime,'utf8'),'if(!exact||!supplied&&',`auditSend('window-cut',{phase,pendingKinds:[...pending.values()].map(p=>p.kind),pendingIds:[...pending.keys()],visualFault:!!visualDispatchFault,checkpointThrough:authorityCheckpointThrough,received:currentStatus().sequence,exact:!!exact,supplied,lostHosted});
  if(!exact||!supplied&&`)],
 [resources,broadcast+inject(readFileSync(resources,'utf8'),"postMessage({kind:'commitNativeGateResources',id,commit});",`
  if(commit.nativeTaskActionBinding?.reference?.request?.sourceRequest?.actorId===${actorId})auditSend('harvest-resources',{boundary:commit.worldBoundary});
  postMessage({kind:'commitNativeGateResources',id,commit});`)],
 [draw,broadcast+`const seenAuditEpochs=new Set(); let maxAuditElapsed=null,maxAuditSequence=null,maxAuditHarvestAge=null;\n`+inject(inject(readFileSync(draw,'utf8'),'metrics.nativeFrames++;',`if(submitted&&nativeRouteFrame){
  if(Number.isFinite(nativeRouteFrame.clockElapsed))maxAuditElapsed=Math.max(maxAuditElapsed??0,nativeRouteFrame.clockElapsed);
  maxAuditSequence=Math.max(maxAuditSequence??0,nativeRouteFrame.sequence);
 }
 if(submitted&&nativeRouteFrame?.worldBoundary){
 const {authorityEpoch}=nativeRouteFrame.worldBoundary;
  const owned=nativeRouteFrame.bindings.find(row=>row.nativeAction?.request?.sourceRequest?.actorId===${actorId});
  if(Number.isFinite(owned?.relativeTime))maxAuditHarvestAge=Math.max(maxAuditHarvestAge??0,owned.relativeTime);
  if(owned&&!seenAuditEpochs.has(authorityEpoch)){seenAuditEpochs.add(authorityEpoch);auditSend('harvest-draw',{authorityEpoch,frame:nativeRouteFrame});}
 } metrics.nativeFrames++;`),'reply(message,{disposed:true});',`reply(message,{disposed:true});auditSend('draw-drained',{harvestEpochs:[...seenAuditEpochs],maxElapsed:maxAuditElapsed,maxSequence:maxAuditSequence,maxHarvestAge:maxAuditHarvestAge});`)]
]);
process.env.VITE_PRESENTATION_BACKEND='webgpu-worker';
process.env.VITE_WEBGPU_REMOTE_DRAW='true';
process.env.VITE_WEBGPU_NATIVE_WORKER_LIFECYCLE='true';
// Vite uses its worker plugin pipeline independently of the window pipeline.
const overlay=()=>({name:'staged-harvest-audit',enforce:'pre',transform(_code,id){
 const path=id.replaceAll('\\','/').split('?')[0];
 for(const [suffix,code] of overlays)if(path.endsWith('/'+suffix))return code;
}});
const server=await createServer({cacheDir:'.cache/staged-harvest-vite',
 server:{host:'127.0.0.1',port:0,strictPort:true,hmr:false},
 optimizeDeps:{noDiscovery:true,include:['three','three/webgpu','three/tsl','three/src/math/Matrix4.js','three/src/math/Vector3.js',
  'three/src/constants.js','three/src/math/Frustum.js','three/src/nodes/core/NodeUtils.js','three/src/math/Quaternion.js','three/addons/libs/ktx-parse.module.js']},
 plugins:[overlay()],worker:{plugins:()=>[overlay()]}});
const {chromium}=createRequire(import.meta.url)(resolve(playwright));
const notes=[],errors=[];
let browser,page,stage='startup';
const report={revision,mode,fixtureSha256:createHash('sha256').update(raw).digest('hex'),ok:false,notes,errors};
try{
 await server.listen();
 const {port}=server.httpServer.address();
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-webgpu']});
 page=await browser.newPage({viewport:{width:1024,height:768},reducedMotion:'reduce'});
 await page.exposeFunction('recordStagedAudit',event=>notes.push(event));
 await page.addInitScript(name=>{window.stagedAuditPort=new BroadcastChannel(name);stagedAuditPort.onmessage=({data})=>recordStagedAudit(data);},channel);
 page.on('pageerror',error=>errors.push(String(error)));
 page.on('console',entry=>{if(entry.type()==='error'&&errors.length<30)errors.push(entry.text());});
 page.on('response',response=>{if(response.status()>=400&&errors.length<30)errors.push(`${response.status()} ${response.url()}`);});
 await page.goto(`http://127.0.0.1:${port}/?qa-seed=714&qa-worker-game&qa-webgpu-world&qa-webgpu-picking&qa-webgpu-causal-input&wildEngineThreads=0`,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>!!window.stagedAuditLoad,undefined,{timeout:30000});
 await page.evaluate(loaded=>{stagedAuditLoad(loaded).catch(error=>recordStagedAudit({kind:'load-error',message:String(error)}));},game);
 async function wait(label,find,{step=false,ms=90000}={}){
  stage=label;console.log(label);
  const until=Date.now()+ms;
  while(Date.now()<until){
   const failure=notes.find(note=>note.kind==='load-error');if(failure)throw Error(failure.message);
   const match=await find();if(match)return match;
   if(step)await page.evaluate(()=>stagedAuditPort.postMessage('step'));
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error(`Timed out: ${label}`);
 }
 const published=new Set();
 async function harvestDraw(otherEpoch){
  const s=await page.evaluate(()=>stagedAuditState());
  const acquire=notes.find(n=>n.kind==='harvest-resources'&&n.boundary.authorityEpoch!==otherEpoch);
  // The reveal is waiting for this publication, so it must happen while loading.
  if(acquire&&s.runtime?.running&&!published.has(acquire.boundary.authorityEpoch)){
   published.add(acquire.boundary.authorityEpoch);
   await page.evaluate(()=>stagedAuditSnapshot());
  }
  if(s.screen==='game')return notes.find(n=>n.kind==='harvest-draw'&&n.authorityEpoch!==otherEpoch);
 }
 const initial=await wait('native Harvest visible',()=>harvestDraw());
 const detail=await page.evaluate(()=>wildGuardiansEarlyGpuQa());
 report.adapter=detail.renderer.drawExecution.consumer.adapterInfo;
 assert.equal(report.adapter?.vendor,'nvidia');
 const saveReceipt=()=>page.evaluate(id=>stagedAuditSaveReceipt(id),game.slotId);
 const savedBefore=mode==='unstamped'?await saveReceipt():null;
 await page.evaluate(()=>stagedAuditPort.postMessage('arm'));
 const cut=await wait('shared result cut',()=>notes.find(n=>n.kind==='cut'),{step:true});
 const hosted=await wait('Hosted exact receipt',()=>notes.find(n=>n.kind==='host-cut'));
 if(mode==='unstamped'){
  assert.match(hosted.message,/QA Harvest loss before shared-result stamp/);
  assert.equal(hosted.authorityCut,null);
  const write=await wait('encoded bytes without a stamp',()=>notes.find(n=>n.kind==='unsealed-write'));
  assert.equal(write.ticket,cut.ticket);assert.equal(write.stamp,0);assert.ok(write.bytes>0);
  const windowCut=await wait('Window rejects the incomplete cut',()=>notes.find(n=>n.kind==='window-cut'));
  assert.equal(windowCut.supplied,false);assert.ok(windowCut.received<cut.sequence);
  const dialog=page.locator('#authority-failure-dialog');
  await dialog.waitFor({state:'visible'});
  const offer=await dialog.innerText();assert.match(offer,/último guardado/);
  const failed=await page.evaluate(()=>stagedAuditState());
  assert.equal(failed.runtime.running,false);assert.ok(failed.runtime.confirmedElapsed<cut.elapsed);assert.equal(failed.gpu,undefined);
  const drained=await wait('measure final submitted clock after failed Draw drains',()=>notes.find(n=>n.kind==='draw-drained'&&n.harvestEpochs.includes(initial.authorityEpoch)));
  const originalEvents=new Set(game.events.map(e=>e.id));
  assert.deepEqual(failed.events.filter(e=>!originalEvents.has(e.id)),[]);
  await dialog.getByRole('button',{name:'Volver al menú'}).click();
  await page.waitForFunction(()=>stagedAuditState().screen==='menu');
  assert.ok(!notes.some(n=>n.kind==='replacement-start'||n.kind==='harvest-draw'&&n.authorityEpoch!==initial.authorityEpoch));
  const savedAfter=await saveReceipt();assert.deepEqual(savedAfter,savedBefore);
  report.fallback={offer,menu:true,confirmedElapsed:failed.runtime.confirmedElapsed,savedBefore,savedAfter,drained};
  stage='Draw must not reach unsealed advance';
  assert.ok(Number.isFinite(drained.maxElapsed)&&drained.maxElapsed<cut.elapsed,
   `Draw submitted clock ${drained.maxElapsed} for unsealed advance ${cut.elapsed} (Harvest age ${drained.maxHarvestAge})`);
 }else{
 if(mode==='silent')assert.equal(hosted.message,'Simulation authority stopped responding');
 else assert.match(hosted.message,/QA staged Harvest authority loss/);
 assert.ok(hosted.authorityCut,'Hosted did not certify the staged cut');
 const {discardedCommands,...boundary}=hosted.authorityCut;
 assert.deepEqual(boundary,{sequence:cut.sequence,elapsed:cut.elapsed});
 const windowCut=await wait('Window accepts exact receipt',()=>notes.find(n=>n.kind==='window-cut'));
 assert.ok(windowCut.exact&&windowCut.supplied,'Window refused the exact recovery cut sent by Hosted');
 const replacement=await wait('replacement Harvest draw',()=>harvestDraw(initial.authorityEpoch));
 const restart=notes.find(n=>n.kind==='replacement-start');
 assert.deepEqual({sequence:restart?.sequence,elapsed:restart?.elapsed},boundary);
 const binding=frame=>frame.bindings.find(b=>b.nativeAction?.request?.sourceRequest?.actorId===actorId);
 assert.equal(binding(initial.frame).relativeTime,0);
 assert.equal(binding(replacement.frame).relativeTime,0);
 assert.equal(binding(replacement.frame).nativeAction.request.bodyId,binding(initial.frame).nativeAction.request.bodyId);
 assert.equal(replacement.frame.clockElapsed,cut.elapsed);
 const before=new Set(game.events.map(e=>e.id));
 const final=await wait('single delivery after recovery',async()=>{
  const s=await page.evaluate(()=>stagedAuditState());
  const events=(s.events??[]).filter(e=>!before.has(e.id));
  if(events.some(e=>e.type==='CrateDelivered'&&e.workerId===actor.id))return {s,events};
 },{step:true});
 const picked=final.events.filter(e=>e.type==='CropPicked'&&e.workerId===actor.id),delivered=final.events.filter(e=>e.type==='CrateDelivered'&&e.workerId===actor.id);
 assert.equal(picked.length,1);assert.equal(delivered.length,1);assert.equal(picked[0].crateId,delivered[0].targetId);
 const confirmed=await page.evaluate(()=>stagedAuditSnapshot());
 assert.deepEqual(confirmed.ledger.entries[`deliver:${delivered[0].targetId}`],{n:'14',d:'1'});
 assert.equal(confirmed.events.filter(e=>!before.has(e.id)&&e.type==='CrateDelivered'&&e.workerId===actor.id).length,1);
 report.settlement={picked,delivered,credit:{n:'14',d:'1'}};
 stage='drain replacement Draw';
 await page.evaluate(()=>stagedAuditDrain());
 await wait(stage,()=>notes.find(n=>n.kind==='draw-drained'&&n.harvestEpochs.includes(replacement.authorityEpoch)));
 }
 report.ok=true;
}catch(error){
 report.stage=stage;report.error=String(error.stack??error);console.error(report.error);process.exitCode=1;
 if(page)report.state=await page.evaluate(()=>globalThis.stagedAuditState?.()).catch(()=>null);
}
finally{
 try{writeFileSync(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});}
 finally{await browser?.close();await server.close();}
}
