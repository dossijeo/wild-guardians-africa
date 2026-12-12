import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {createServer} from 'vite';

import {brotliDecompressSync} from 'node:zlib';
import {copyNativeEncounterCheckpoint} from '../../src/simulation/native-encounter-checkpoint.js';
const fixture=JSON.parse(brotliDecompressSync(readFileSync('tests/fixtures/desert-farm-birth-v7-v11.json.br')));
const threads = Number(process.env.QA_RETREAT_THREADS ?? 0);
const expected=fixture.at(-1),authority=expected.workerNativeAuthorityCheckpoint;
if(!process.env.QA_HISTORICAL)authority.encounter=copyNativeEncounterCheckpoint(authority.encounter);
const output=process.env.QA_OUTPUT;
if(!output)throw Error('Set QA_OUTPUT to a new receipt path');

const path = 'src/app/main.js';
process.env.VITE_PRESENTATION_BACKEND = 'webgpu-worker';
process.env.VITE_WEBGPU_REMOTE_DRAW = 'true';
process.env.VITE_WEBGPU_NATIVE_WORKER_LIFECYCLE = 'true';
let js = readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
function replace(source, replacement) {
  assert.equal(js.split(source).length, 2, source);
  js = js.replace(source, () => replacement);
}
replace('const onConfirmedEvents=(events,settlements=[])=>{', `const onConfirmedEvents=(events,settlements=[])=>{
  if(owner===world&&ownerState===state) for(const event of events)
    if(['WorkerHit','AnimalLogicalHit','AnimalRetreating','RaidEnded'].includes(event.type)) window.qaRetreatRecord('event',event);
`);
const startup='if(startup)await publishEncounterMotionStartup({...startup,client:gpuClient,isCurrent});';
replace(startup, "if(startup){const submitted=await publishEncounterMotionStartup({...startup,client:gpuClient,isCurrent});await window.qaRetreatRecord('startup',submitted);}");
js += `
window.qaRetreat = {
 state(){return {screen, elapsed:world?.workerRuntime?.status().confirmedElapsed??state?.elapsed,
  authority:world?.workerRuntime?.status(), client:world?.webGpuWorld?.client.status(),
  errors:document.querySelector('.error-banner')?.textContent};},
 backend(){return world?.webGpuWorld?.client.inspect().then(s=>({backend:s.backend,device:s.device}));},
 terminal(){return world?.webGpuWorld?.client.inspect().then(s=>s.drawExecution?.consumer?.nativeRouteFrame);},
 async finish(){
  await world.workerRuntime.quiesceNativeIntentProduction();
  const status=await world.webGpuWorld.client.inspect(),d=status.drawExecution.consumer;
  const rows=d.samples.filter(s=>s.clockElapsed>=21.06);
  const stats=key=>{
    const a=rows.map(s=>s[key]).filter(Number.isFinite).sort((a,b)=>a-b);
    return {n:a.length,p50:a[Math.floor(a.length*.50)],p95:a[Math.floor(a.length*.95)],max:a.at(-1)};
  };
  return {drawMs:stats('drawMs'),intervalMs:stats('intervalMs'),gpuErrors:d.gpuErrors,nativeFrames:d.nativeFrames,
    packets:d.packets,queueWrites:d.queueWrites,replayFrames:d.replayFrames};
 }
};
`;
const server = await createServer({
  cacheDir: '.cache/astra-vite-v12',
  server: {host:'127.0.0.1',port:5314,strictPort:true,hmr:false},
  optimizeDeps:{noDiscovery:true,include:['three','three/webgpu','three/tsl','three/src/math/Matrix4.js','three/src/math/Vector3.js',
   'three/src/constants.js','three/src/math/Frustum.js','three/src/nodes/core/NodeUtils.js','three/src/math/Quaternion.js','three/addons/libs/ktx-parse.module.js']},
  plugins:[{name:'retreat-continue-qa',enforce:'pre',transform(_code,id) {
    if(id.replaceAll('\\','/').split('?')[0].endsWith('/'+path)) return js;
  }}]
});
const {chromium} = createRequire(import.meta.url)(resolve(process.env.PLAYWRIGHT_CORE??'.cache/microevent-qa/node_modules/playwright-core'));
const receipt = {version:authority.encounter.version,threads,expected:expected.elapsed,stage:'start',observations:[],errors:[],http:[],console:[]};
let browser,page;
try {
  server.middlewares.use((req,res,next)=>{res.on('finish',()=>{if(res.statusCode>=400)receipt.http.push([res.statusCode,req.url]);});next();});
  await server.listen();
  browser = await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-webgpu']});
  const cdp = await browser.newBrowserCDPSession();
  const system = await cdp.send('SystemInfo.getInfo');
  receipt.gpu = system.gpu.devices;
  assert(receipt.gpu.some(d=>d.vendorId===0x10de), JSON.stringify(receipt.gpu));
  page = await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1,reducedMotion:'reduce'});
  page.on('pageerror',error=>receipt.errors.push(String(error.stack??error)));
  page.on('console',message=>{if(['warning','error'].includes(message.type())&&receipt.console.length<50) receipt.console.push([message.location(),message.text()]);});
  page.on('response',response=>{if(response.status()>=400) receipt.http.push([response.status(),response.url()]);});
  await page.exposeFunction('qaRetreatRecord',(kind,details)=>{receipt.observations.push({kind,details,at:Date.now()});console.log(kind,details.frame??details.type);});
  receipt.stage='seed';
  await page.goto('http://127.0.0.1:5314/?wildEngineThreads='+threads+'&qa-worker-game&qa-worker-diagnostics&qa-webgpu-world&qa-webgpu-picking&qa-webgpu-causal-input&qa-water-view',{waitUntil:'domcontentloaded'});
  const slot = await page.evaluate(async fixture=>{
    const {BrowserSaveRepository}=await import('/src/persistence/browser-saves.js');
    const {deserialize}=await import('/src/persistence/snapshots.js');
    const {WILD_ENGINE_WORLD_VERSION}=await import('/src/world/wild-engine/world-version.js');
    const state=deserialize(JSON.stringify(fixture));
    state.wildEngineWorldVersion??=WILD_ENGINE_WORLD_VERSION;
    await new BrowserSaveRepository(localStorage).save(state);
    return state.slotId;
  },expected);
  const menu = page.frameLocator('#native-menu');
  await menu.locator('#hot-continue').click({timeout:40000});
  await menu.locator('[data-production-save="'+slot+'"]').click({timeout:40000});
  receipt.stage='Continue';
  console.log('Continue',receipt.version,threads,expected.elapsed);
  const start = Date.now();receipt.clicked=start;
  function startupFrame(){return receipt.observations.find(row=>row.kind==='startup')?.details;}
  for(;;) {
    receipt.last = await page.evaluate(()=>window.qaRetreat?.state());
    if(receipt.last?.authority?.fault||receipt.errors.length||receipt.last?.errors) {
      throw Error(receipt.last?.authority?.fault??receipt.errors[0]??receipt.last.errors);
    }
    const pair = startupFrame();
    if(pair && receipt.last.screen==='game' && receipt.last.elapsed>=26) break;
    assert(Date.now()-start<100000, JSON.stringify(receipt.last));
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  receipt.stage='validate';
  receipt.backend=await page.evaluate(()=>window.qaRetreat.backend());
  assert.equal(receipt.backend.backend,'WebGPU');
  assert.equal(receipt.backend.device.adapter.vendor,'nvidia');
  const submitted = startupFrame();
  assert.equal(submitted.clock.committedThrough,expected.elapsed);
  assert.equal(submitted.clock.paused,true);
  assert.equal(submitted.home.relativeTime,0);
  assert.equal(submitted.animal.relativeTime,0);
  assert.notEqual(submitted.home.nativeHome.bodyId,submitted.animal.nativeAnimalCrop.bodyId);
  assert.equal(submitted.animal.nativeAnimalCrop.kind,26);
  const events = receipt.observations.filter(row=>row.kind==='event').map(row=>row.details);
  assert.deepEqual(events.map(event=>event.type),[...(!authority.encounter.retreat.departure?['AnimalRetreating']:[]),'RaidEnded']);
  const end = submitted.animal.nativeAnimalCrop.endTime;
  assert(events.at(-1).simulationTime >= end && events.at(-1).simulationTime <= end+.020000001);
  for(let tries=0; tries<24; tries++) {
    receipt.terminal = await page.evaluate(()=>window.qaRetreat.terminal());
    if(receipt.terminal?.bindings.some(row=>row.nativeIdleCycle) && !receipt.terminal.bindings.some(row=>row.nativeHome||row.nativeAnimalCrop)) break;
    await new Promise(resolve=>setTimeout(resolve,125));
  }
  assert(receipt.terminal.bindings.some(row=>row.nativeIdleCycle));
  assert(!receipt.terminal.bindings.some(row=>row.nativeHome||row.nativeAnimalCrop));
  receipt.metrics = await page.evaluate(()=>window.qaRetreat.finish());
  assert.equal(receipt.metrics.gpuErrors,0);
  receipt.stage='passed';
  console.log('Passed',submitted.frame,receipt.terminal.sequence,receipt.last.elapsed);
} catch(error) {
  receipt.failure = String(error.stack??error);
  console.error(receipt.stage, receipt.failure);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
  writeFileSync(output, JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
}
