import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {menuStartupFailure} from '../src/app/menu-startup-failure.js';

const source = await readFile(new URL('../src-tauri/smoke.js', import.meta.url), 'utf8');

test('desktop model preflight resolves external buffers against the final GLB URL',async()=>{
 const start=source.indexOf('    for (const model of models)');
 const loop=source.slice(start,source.indexOf('\n    }',start)+6);
 const models=[{runtime:'models/beast.glb'}],report={checks:{models:[]}};
 const url='http://tauri.localhost/content/animals/beast.glb';
 const decoded=new Uint8Array([0x67,0x6c,0x54,0x46]).buffer;
 await runInNewContext(`(async()=>{${loop}})()`,{
  models,report,load:async()=>({url,arrayBuffer:async()=>decoded}),
  decodeWebGlb:async(buffer,base)=>{
   assert.equal(new URL('mesh.bin',base).href,'http://tauri.localhost/content/animals/mesh.bin');
   return buffer;
  }
 });
 assert.deepEqual(report.checks.models,['models/beast.glb']);
});

test('desktop captures the visible Draw layer rather than its input surface or a hidden replacement',async()=>{
 const capture=source.slice(source.indexOf('  function worldCapture()'),source.indexOf('  async function checkVisibility(fixture)'));
 const body=source.slice(source.indexOf('    const {canvas: world, layer}'),source.indexOf('    if (fixture) report.checks.visibility'));
 const canvas=(name,width,visibility='visible')=>({width,height:720,visibility,display:'block',opacity:'1',toDataURL:()=>name});
 const input=canvas('input',1280),active=canvas('draw',960),replacement=canvas('replacement',800,'hidden');
 const run=(layers,snapshot)=>runInNewContext(`(async()=>{const report={checks:{}}; ${capture} ${body} return report;})()`,{
  __wildGuardiansNativeLoadingSnapshot:snapshot,
  document:{querySelector:s=>s==='#world'?input:null,querySelectorAll:s=>s==='#stage canvas.qa-webgpu-world'?layers:[]},
  getComputedStyle:node=>node, requestAnimationFrame:cb=>cb()
 });
 const report=await run([active,replacement]);
 assert.equal(report.worldPng,'draw');
 assert.equal(report.checks.world.layer,'webgpu-worker');
 assert.equal(report.checks.world.webGpuActive,false);
 const presentation={phase:'running',backend:'WebGPU',firstFrameRendered:false};
 const snapshot=()=>({presentation});
 assert.equal((await run([active],snapshot)).checks.world.webGpuActive,false);
 presentation.firstFrameRendered=true;
 assert.equal((await run([active],snapshot)).checks.world.webGpuActive,true);
 assert.equal((await run([],snapshot)).checks.world.webGpuActive,false);
 presentation.phase='closed';
 assert.equal((await run([active],snapshot)).checks.world.webGpuActive,false);
 assert.equal(report.checks.world.width,960);
 await assert.rejects(run([replacement]),/canvas is hidden/);
 replacement.visibility='visible';
 assert.equal((await run([active,replacement])).worldPng,'replacement');
 assert.equal((await run([])).worldPng,'input');
});

async function runDesktopSmoke({worldFails = false, webgl = true, prefix, layer, canvas} = {}) {
    const calls = [], localStorage = new Map();
    const world = {width: 960, height: 720, toDataURL() { calls.push('capture'); return 'png'; }};
    const stage = {getAttribute: () => worldFails ? 'true' : 'false'};
    const alert = {getAttribute: () => 'world failed'};
    let report, clock = 0;
    const context = {
      window: {
        __desktopSmokeMenuPrefix: !!prefix, __desktopSmokeMenuLayer: layer,
        desktopMenuQa: async () => {
          if (prefix) prefix(context.window.__desktopSmokeWatchUI);
          return {menu: {id: 'home'}, start: async () => { calls.push('start'); }};
        },
        __TAURI_INTERNALS__: {invoke: async (name, args) => {
          if (name === 'desktop_smoke_fixture') return null;
          assert.equal(name, 'desktop_smoke_report');
          report = args.report;
        }}
      },
      location: {href: 'http://tauri.localhost/'}, navigator: {gpu:{getPreferredCanvasFormat:()=> 'bgra8unorm'}},
      GPUTextureUsage: {RENDER_ATTACHMENT: 16}, isSecureContext: true,
      performance: {timeOrigin: 10000, now: () => ++clock},
      console: {error() {}}, addEventListener() {}, clearTimeout() {},
      setTimeout(callback, ms) {
        if (ms === 1000) callback();
        if (ms === 25) { clock += ms; callback(); }
      },
      requestAnimationFrame: callback => callback(),
      document: {
        querySelector: key => key === '#wild-ui' ? canvas : key === '#stage' ? stage : key === '#world' ? world :
          worldFails && key.includes('dismiss-error') ? alert : null,
        querySelectorAll: () => [],
        createElement: () => ({getContext(type) { calls.push(type); return webgl === true ? {} : webgl || null; }})
      },
      URL, Blob,
      Worker: class { set onmessage(callback) { callback({data: 42}); } terminate() {} },
      AudioContext: class { async decodeAudioData() { return {duration: 1}; } async close() {} },
      localStorage: {setItem: localStorage.set.bind(localStorage), getItem: localStorage.get.bind(localStorage),
        removeItem: localStorage.delete.bind(localStorage)},
      fetch: async url => ({ok: true, url, arrayBuffer: async () => new Uint8Array([103,108,84,70]).buffer,
        json: async () => ({records: [{source: 'model.glb', runtime: 'model.glb'}],
          items: [{audio: {url: 'sound.wav'}}]})})
    };
    await runInNewContext(source.replace("await import(new URL('runtime/glb-legacy.js', location.href))",
      '({decodeWebGlb: async bytes => bytes})'), context);
    return {calls, report};
}

test('menu diagnostic observes only the first submission and exits before starting a game', async () => {
  for (const status of ['resolved', 'rejected', 'timeout', 'unavailable', 'lost', 'unobserved']) {
    const {calls, report} = await runDesktopSmoke({prefix(watch) {
      if (status === 'unobserved') return;
      const pending = new Promise(() => {});
      const device = {lost: status === 'lost' ? Promise.resolve({}) : pending};
      const {firstFrame} = watch(device, 'menu');
      const work = status === 'resolved' ? Promise.resolve() :
        status === 'rejected' ? Promise.reject(Error('queue failed')) :
        status === 'unavailable' ? undefined : pending;
      for (const submission of [work, Promise.resolve()]) {
        assert.equal(firstFrame('totem'), false);
        firstFrame('submitted', submission);
      }
    }});
    assert.deepEqual(calls, []);
    assert.equal(report.ok, false);
    assert.equal(report.checks.menuPrefix.status, status);
    assert.equal(report.checks.menuPrefix.omitted, status === 'unobserved' ? 0 : 2);
    assert.equal(report.checks.uiDevices?.[0].totemAt, undefined);
    assert.equal(report.checks.entryTiming.startRequestedAt, undefined);
  }
});

test('menu controls isolate acquisition, detached canvas, reconfiguration and attachment usage', async () => {
  const rust=await readFile(new URL('../src-tauri/src/main.rs',import.meta.url),'utf8');
  const workflow=await readFile(new URL('../.github/workflows/windows.yml',import.meta.url),'utf8');
  for (const layer of ['empty','texture','canvas','reconfigure','attachment','acquire','detached','opaque','alternate']) {
    assert.ok(rust.includes('arg == "--menu-'+layer+'"'));
    assert.ok(workflow.split('foreach ($layer in ')[1].split(')')[0].includes("'"+layer+"'"));
    const actions=[];
    const texture={createView:()=>layer,destroy:()=>actions.push('destroy')};
    const canvas={width:1028,height:720,cloneNode(deep){
      assert.equal(deep,false);
      actions.push('clone');
      return {...this,isConnected:false};
    },getContext(type){
      const copy=this!==canvas;
      actions.push(type); return {
        getConfiguration(){return {device:menuDevice,format:'bgra8unorm',usage:17,alphaMode:'premultiplied'};},
        configure(options){
          assert.equal(copy,layer==='detached');
          assert.equal(options.device,menuDevice);
          actions.push(options.format,options.usage,options.alphaMode);
        },
        getCurrentTexture(){assert.equal(copy,layer==='detached');actions.push('acquire');return texture;}
      };
    }};
    let menuDevice;
    const {calls,report}=await runDesktopSmoke({layer,canvas,prefix(watch){
      const {firstFrame}=watch(menuDevice={
        lost:new Promise(()=>{}),
        createCommandEncoder:()=>({
          beginRenderPass({colorAttachments:[attachment]}){
            actions.push(attachment.view,attachment.loadOp,attachment.storeOp);
            return {end(){actions.push('end');}};
          },
          finish:()=> 'commands'
        }),
        createTexture({size,format,usage}){actions.push(...size,format,usage);return texture;},
        queue:{submit(buffers){actions.push(...buffers);}}
      },'menu');
      for(let i=0;i<2;++i){
        assert.equal(firstFrame('background'),'direct');
        assert.equal(firstFrame('totem'),false);
        firstFrame('submitted',Promise.resolve());
      }
    }});
    const pass=layer==='acquire'?['commands']:[layer,'clear','store','end','commands'];
    const format=layer==='alternate'?'rgba8unorm':'bgra8unorm';
    const alpha=layer==='opaque'?'opaque':'premultiplied';
    const config=['reconfigure','attachment','detached','opaque','alternate'].includes(layer)
      ?[format,layer==='attachment'?16:17,alpha]:[];
    if(layer==='detached')config.unshift('clone','webgpu');
    if(config.length) {
      assert.equal(report.checks.menuPrefix.attachment.originalUsage,17);
      assert.equal(report.checks.menuPrefix.attachment.usage,layer==='attachment'?16:17);
      assert.equal(report.checks.menuPrefix.attachment.originalFormat,'bgra8unorm');
      assert.equal(report.checks.menuPrefix.attachment.format,format);
      assert.equal(report.checks.menuPrefix.attachment.originalAlphaMode,'premultiplied');
      assert.equal(report.checks.menuPrefix.attachment.alphaMode,alpha);
    }
    assert.deepEqual(actions,layer==='empty'?['commands']:layer==='texture'
      ?[1028,720,'bgra8unorm',16,...pass,'destroy']:['webgpu',...config,'acquire',...pass]);
    assert.deepEqual(calls,[]);
    assert.equal(report.checks.menuPrefix.submission,'sent');
    assert.equal(report.ok,false);
  }
  const unavailable=await runDesktopSmoke({layer:'attachment',canvas:{getContext:()=>({})},prefix(watch){
    const {firstFrame}=watch({lost:new Promise(()=>{}),createCommandEncoder:()=>({})},'menu');
    firstFrame('background');firstFrame('submitted',Promise.resolve());
  }});
  assert.equal(unavailable.report.checks.menuPrefix.status,'failed');
  assert.match(unavailable.report.checks.menuPrefix.error,/configuration/i);
  const {report}=await runDesktopSmoke({layer:'empty',prefix(watch){
    const {firstFrame}=watch({lost:new Promise(()=>{}),createCommandEncoder(){throw Error('encoder unavailable');}},'menu');
    firstFrame('background');firstFrame('submitted',Promise.resolve());
  }});
  assert.equal(report.checks.menuPrefix.status,'failed');
  assert.match(report.checks.menuPrefix.error,/encoder unavailable/);
});

test('paired probe waits for a texture clear before acquiring on the same menu device', async () => {
  const rust=await readFile(new URL('../src-tauri/src/main.rs',import.meta.url),'utf8');
  const workflow=await readFile(new URL('../.github/workflows/windows.yml',import.meta.url),'utf8');
  assert.ok(rust.includes('arg == "--menu-paired"'));
  assert.ok(workflow.split('foreach ($layer in ')[1].split(')')[0].includes("'paired'"));
  for (const mode of ['resolved','rejected','timeout','lost','mismatch','resize','second-rejected','lost-on-acquire']) {
    const actions=[];
    let device,lose;
    const loss=new Promise(resolve=>{lose=resolve;});
    const canvas={width:1028,height:720,getContext:()=>({
      getConfiguration:()=>({device:mode==='mismatch' && actions.length?{}:device,format:'rgba8unorm',usage:17}),
      getCurrentTexture(){
        actions.push('acquire');
        if(mode==='lost-on-acquire')lose({reason:'destroyed'});
        return {};
      }
    })};
    const webgl = mode === 'second-rejected' ? null : {
      getExtension(){return {UNMASKED_RENDERER_WEBGL: 1};},
      getParameter(){ actions.push('renderer'); return 'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)'; }
    };
    const {calls,report}=await runDesktopSmoke({layer:'paired',canvas,webgl,prefix(watch){
      const {firstFrame}=watch(device={
        adapterInfo:{architecture:'swiftshader',isFallbackAdapter:true},
        lost:mode==='lost'?Promise.resolve({reason:'destroyed'}):loss,
        createCommandEncoder:()=>({
          beginRenderPass(){actions.push('clear');return {end(){}};},finish:()=>({})
        }),
        createTexture({usage,format}){
          assert.equal(format,'rgba8unorm');
          assert.equal(usage,17);
          return {createView:()=>({}),destroy(){}};
        },
        queue:{
          submit(){actions.push('submit');},
          onSubmittedWorkDone(){
            actions.push('wait');
            return mode==='second-rejected'?Promise.reject(Error('lost')):Promise.resolve();
          }
        }
      },'menu');
      const first=mode==='timeout'?new Promise(()=>{}):mode==='rejected'?Promise.reject(Error('first')):Promise.resolve();
      for(let i=0;i<2;++i){
        assert.equal(firstFrame('background'),'direct');
        assert.equal(firstFrame('totem'),false);
        firstFrame('submitted',first);
      }
      assert.deepEqual(actions,['clear','submit']);
      if(mode==='resize') canvas.width++;
    }});
    const both=['resolved','second-rejected','lost-on-acquire'].includes(mode);
    const expected=both?['clear','submit','acquire','submit','wait']:['clear','submit'];
    if(both&&webgl)expected.push('renderer');
    assert.deepEqual(actions,expected);
    const check=report.checks.menuPrefix;
    const status={mismatch:'failed',resize:'failed','second-rejected':'rejected','lost-on-acquire':'lost'};
    assert.equal(check.status,status[mode]??mode);
    if(both) {
      assert.equal(check.textureQueue,'resolved');
      assert.ok(check.textureQueueAt<=check.acquireAt);
      assert.equal(check.menuAdapter,'swiftshader');
      assert.equal(check.webglBackend,webgl?'basic-render-driver':'unavailable');
    }
    assert.deepEqual(calls,both?['webgl2']:[]);
    assert.equal(report.ok,false);
  }
});

test('menu controls isolate canvas clear, backdrop and foreground across repeated submissions', async () => {
  const uiSource = await readFile(new URL('../src/ui/wild-ui/index.js',import.meta.url),'utf8');
  const begin = uiSource.indexOf("const probe=firstFrame?.('background')");
  const end = uiSource.indexOf('if(!omitTotem)firstFrame=null;',begin);
  assert(begin>=0 && end>begin);
  const draw = uiSource.slice(begin,end);
  for (const [layer, expected] of [['clear',['clear']],['background',['background']],
    ['foreground',['background','front','ui']],['invalid',['background','front','ui']],['empty',[]],
    [null,['background','totem','front','ui']]]) {
    const rendered=[];
    const render = firstFrame => runInNewContext(draw,{
      firstFrame, renderer:{clear:()=>rendered.push('clear'),render:scene=>rendered.push(scene)},
      background:{scene:'background',front:'front'}, totem:{draw:()=>rendered.push('totem')},
      ui:{draw:()=>rendered.push('ui')},trip:{opacity:1},view:{},menu:{style:{}},state:{},
      seconds:0,now:0,entered:0,softwareQueue:null,pendingFrame:Promise.resolve()
    });
    if (layer===null) { render(undefined); assert.deepEqual(rendered,expected); continue; }
    const {calls,report}=await runDesktopSmoke({layer,prefix(watch){
      const {firstFrame}=watch({lost:new Promise(()=>{}),createCommandEncoder:()=>({finish(){}}),queue:{submit(){}}},'menu');
      render(firstFrame);
      render(firstFrame);
    }});
    assert.deepEqual(rendered,[...expected,...expected]);
    assert.deepEqual(calls,[]);
    assert.equal(report.ok,false);
    assert.equal(report.checks.menuPrefix.layer,layer==='invalid'?'foreground':layer);
    assert.equal(report.checks.menuPrefix.omitted,2);
    assert.equal(report.checks.menuPrefix.status,'resolved');
  }
});

test('Windows smoke checks WebGL only after capturing the world and still requires it', async () => {
  const failed = await runDesktopSmoke({worldFails: true});
  assert.deepEqual(failed.calls, ['start']);
  assert.equal(failed.report.ok, false);
  assert.match(failed.report.errors[0], /world failed/);
  const missing = await runDesktopSmoke({webgl: false});
  assert.deepEqual(missing.calls, ['start', 'capture', 'webgl2']);
  assert.equal(missing.report.ok, false);
  assert.match(missing.report.errors[0], /WebGL 2 unavailable/);
  const success = await runDesktopSmoke();
  assert.equal(success.report.ok, true);
  assert.equal(success.report.checks.webgl2, true);
  const {menuReadyAt, startRequestedAt, startReturnedAt, webglProbeAt} = success.report.checks.entryTiming;
  assert.ok(menuReadyAt < startRequestedAt && startRequestedAt < startReturnedAt && startReturnedAt < webglProbeAt);
});

async function failedPreflight({query, watch, focused = true, visualRequested=false, visual=null, worldTimeout, gpu, readAsset, failure='Original preflight failure'} = {}) {
  let report;
  const context = {
    window: {__desktopSmokeWorldTimeoutMs:worldTimeout,__desktopSmokeVisualCapture:visualRequested,__wildGuardiansLoadingVisualQa:visual,__TAURI_INTERNALS__: {invoke: async (command, args) => {
      assert.equal(command, 'desktop_smoke_report'); report = args.report;
    }}},
    location: {origin: 'http://tauri.localhost', href: 'http://tauri.localhost/'},
    navigator: {userAgent: 'test', gpu}, isSecureContext: true, URL,
    console: {error() {}}, addEventListener() {},
    setTimeout: (callback,ms) => ms===3000 ? setImmediate(callback) : null,
    clearTimeout: clearImmediate, performance: {timeOrigin: 10000, now: () => 1234},
    document: {querySelector: query ?? (() => null), visibilityState: 'visible', hasFocus: () => focused},
    AbortController,
    fetch: async (url,options) => {
      if(watch)await watch(context.window.__desktopSmokeWatchUI);
      if (readAsset && options?.signal) return readAsset(url,options.signal);
      throw Error(failure);
    }
  };
  await runInNewContext(source, context);
  return report;
}

test('desktop smoke correlates UI loss and cleanup without exposing browser messages',async()=>{
 const report=await failedPreflight({watch:async trace=>{
  const dispose=trace({lost:Promise.resolve({reason:'destroyed',message:'private'})},'menu');
  await Promise.resolve();
  dispose();
  trace({lost:new Promise(()=>{})},'checkpoint');
 }});
 assert.deepEqual(JSON.parse(JSON.stringify(report.checks.uiDevices)),[
  {owner:'menu',generation:1,observedAt:11234,lostAt:11234,reason:'destroyed',disposeAt:11234},
  {owner:'checkpoint',generation:2,observedAt:11234}
 ]);
 assert.equal(report.ok,false);
 assert.deepEqual(Array.from(report.errors),['Error: Original preflight failure']);
});

test('menu smoke records a single queue prefix independently of loss and cleanup',async()=>{
 const report=await failedPreflight({watch:async trace=>{
  let settle,lose;
  const work=new Promise(resolve=>{settle=resolve;});
  const dispose=trace({lost:new Promise(resolve=>{lose=resolve;})},'menu');
  dispose.firstFrame('background');
  dispose.firstFrame('totem');
  dispose.firstFrame('submitted',work);
  lose({reason:'unknown'});
  await Promise.resolve();
  settle();
  await Promise.resolve();
  dispose();
 }});
 const [menu]=report.checks.uiDevices;
 assert.equal(menu.backgroundAt,11234);
 assert.equal(menu.totemAt,11234);
 assert.equal(menu.submittedAt,11234);
 assert.equal(menu.queue,'resolved');
 assert.equal(menu.queueAt,11234);
 assert.equal(menu.reason,'unknown');
 assert.equal(menu.disposeAt,11234);
});

test('software menu coalesces idle redraws but still presents input and transitions',async()=>{
 const ui=await readFile(new URL('../src/ui/wild-ui/index.js',import.meta.url),'utf8');
 const draw=ui.slice(ui.indexOf(' function draw(now){'),ui.indexOf(' function resume(){'));
 for(const software of [true,false]){
  let frames=0,travelling=false;
  const settle=[];
  const context={
   stopped:()=>false,suspended:false,document:{hidden:false},view:{},menu:{style:{},screen:'home'},
   dirty:true,last:0,needsLayout:false,entered:0,items:[],frame:0,journey:{sample:()=>({moving:travelling,opacity:1})},
   canvas:{dataset:{},getAttribute(){},setAttribute(){}},input:{state:()=>({})},background:{update(){}},
   renderer:{render(){}},totem:{draw(){}},ui:{draw(){frames++;}},requestAnimationFrame(){},
   softwareQueue:software?{onSubmittedWorkDone:()=>new Promise((resolve,reject)=>settle.push({resolve,reject}))}:null,
   pendingFrame:null,transitioning:false,firstFrame:null
  };
  runInNewContext(draw,context);
  context.draw(1);context.draw(41);context.draw(81);
  assert.equal(frames,software?1:3);
  context.dirty=true;context.draw(121);
  assert.equal(frames,software?2:4);
  if(!software){assert.equal(settle.length,0);continue;}
  settle[0].resolve();await Promise.resolve();
  context.draw(161);assert.equal(frames,2);
  settle[1].reject(Error('lost'));await Promise.resolve();
  travelling=true;context.draw(201);
  travelling=false;context.draw(241);context.draw(281);
  assert.equal(frames,4);
  assert.equal(context.canvas.dataset.screen,'home');
  settle.at(-1).resolve();await Promise.resolve();
  context.draw(321);assert.equal(frames,5);
  context.softwareQueue.onSubmittedWorkDone=()=>{throw Error('queue unavailable');};
  context.dirty=true;context.draw(361);context.draw(401);
  assert.equal(frames,7);
  let draws=0;
  context.totem.draw=()=>draws++;
  context.firstFrame=phase=>phase!=='totem';
  context.dirty=true;context.draw(441);context.draw(481);
  assert.equal(draws,0);
  assert.equal(frames,9);
  context.firstFrame=null;context.draw(521);
  assert.equal(draws,1);
 }
});

test('packaged sky failure probes only named local scripts and preserves the failure',async()=>{
 for(const parent of ['webgpu-world-worker-Ab12.js','worker-loading-diorama-render-D_3-.js','../other.js']){
  const failure='Sky worker failed [parent='+parent+' panorama=0] Event', requests=[];
  const report=await failedPreflight({failure,readAsset:async url=>{
   requests.push(url.href);
   return {status:200,headers:{get:key=>key==='content-type'?'text/html':null},
    text:async()=>requests.length===1?'new URL("sky-pixels-worker-hash.js",import.meta.url)':'<!doctype html>'};
  }});
  assert.equal(report.ok,false);
  assert.deepEqual(Array.from(report.errors),['Error: '+failure]);
  if(parent.startsWith('..')){
   assert.equal(requests.length,0);
   assert.equal(report.checks.skyAssetProbe,undefined);
  }else{
   assert.deepEqual(requests,['http://tauri.localhost/assets/'+parent,'http://tauri.localhost/assets/sky-pixels-worker-hash.js']);
   assert.equal(report.checks.skyAssetProbe.childResponse.html,true);
   assert.equal(report.checks.skyAssetProbe.childResponse.type,'text/html');
  }
 }
});

test('sky probe abort still reports the original loading failure',async()=>{
 const failure='Sky worker failed [parent=webgpu-world-worker-xyz.js panorama=1] Event';
 const report=await failedPreflight({failure,readAsset:(_,signal)=>new Promise((resolve,reject)=>{
  signal.addEventListener('abort',()=>reject(Error('timeout')));
 })});
 assert.equal(report.ok,false);
 assert.deepEqual(Array.from(report.errors),['Error: '+failure]);
 assert.match(report.checks.skyAssetProbe.error,/timeout/);
});

test('menu failure probes WebGPU once without masking the original failure or waiting indefinitely', async()=>{
 const failure='Menu timeout home';
 for(const [status,requestAdapter] of [
   ['no-api',null],['no-adapter',async()=>null],['error',async()=>{throw Error('unavailable');}],
   ['timeout',()=>new Promise(()=>{})],['available',async()=>({info:{architecture:'swiftshader'}})]
 ]){
   let calls=0;
   const gpu=requestAdapter?{requestAdapter(){calls++;return requestAdapter();}}:undefined;
   const report=await failedPreflight({failure,gpu});
   assert.equal(calls,gpu?1:0);
   assert.equal(report.ok,false);
   assert.deepEqual(Array.from(report.errors),['Error: '+failure]);
   assert.equal(report.checks.menuAdapterProbe.status,status);
   if(status==='available')assert.equal(report.checks.menuAdapterProbe.architecture,'swiftshader');
 }
 const unrelated=await failedPreflight();
 assert.equal(unrelated.checks.menuAdapterProbe,undefined);
});

test('CI functional tolerance is explicit and finite; local/default and malformed inputs retain 90 seconds',async()=>{
 for(const value of [undefined,0,-1,Infinity,'420000',300000,900000]){
  const report=await failedPreflight({worldTimeout:value});
  assert.equal(report.checks.loadingBudget.worldTimeoutMs,90000);
  assert.equal(report.checks.loadingBudget.policy,'local-smoke');
  assert.equal(report.ok,false,'a larger budget cannot turn a preflight error into success');
 }
 const ci=await failedPreflight({worldTimeout:420000});
 assert.equal(ci.checks.loadingBudget.worldTimeoutMs,420000);
 assert.equal(ci.checks.loadingBudget.policy,'ci-functional');
 assert.equal(ci.ok,false);
 const rust=await readFile(new URL('../src-tauri/src/main.rs',import.meta.url),'utf8');
 assert.match(rust,/arg == "--smoke-report"[\s\S]*WG_DESKTOP_SMOKE_CI[\s\S]*__desktopSmokeWorldTimeoutMs = 420000/);
 const workflow=await readFile(new URL('../.github/workflows/windows.yml',import.meta.url),'utf8');
 assert.match(workflow,/WG_DESKTOP_SMOKE_CI: '1'/);
 assert.match(rust,/arg == "--smoke-report"[\s\S]*arg == "--smoke-menu-prefix"[\s\S]*__desktopSmokeMenuPrefix = true/);
 assert.match(workflow,/if: failure\(\) && steps\.desktop-smoke\.outcome == 'failure'[\s\S]*desktop-menu-prefix\.json[\s\S]*--smoke-menu-prefix/);
 assert.match(workflow,/\$process\.WaitForExit\(540000\)[^\n]*WebView2 smoke timed out/);
 assert.match(workflow,/\$process\.WaitForExit\(540000\)[^\n]*Menu exit/);
 assert.match(workflow,/WaitForExit\(1080000\)/);
 assert.match(source,/worldTimeoutMs === 420000 \? 960000 : 720000/);
});

test('a failed return to the menu preserves the pending alert and ends the world wait immediately',async()=>{
 const appSource=await readFile(new URL('../src/app/main.js',import.meta.url),'utf8');
 const menu=appSource.slice(appSource.indexOf('async function menu('),appSource.indexOf('async function startGame('))
   .replace("import('../ui/wild-ui/index.js')",'loadMenu()');
 const gate=source.slice(source.indexOf('    const worldEnd ='),source.indexOf('    worldReadyAt = performance.now()'));
 const diagnostics=source.slice(source.indexOf('  async function probeMenuAdapter()'),source.indexOf('  // In worker mode'));
 let calls=0;
 const context={
  report:{errors:[],checks:{}},finished:false,timeout:1,worldStartedAt:100,worldReadyAt:null,worldTimeoutMs:420000,
  performance:{now:()=>200},setTimeout(_,ms){assert.equal(ms,3000);},clearTimeout(){},
  document:{querySelector:()=>null,visibilityState:'visible',hasFocus:()=>true},
  navigator:{gpu:{requestAdapter:async()=>{calls++;return null;}}},
  window:{__TAURI_INTERNALS__:{invoke:async()=>{}}},AbortController,
  leaving:false,state:null,app:{},clearWorld(){},releasePreparedLoading(){},disposeWildMenu(){},
  loadMenu:async()=>{throw Error('WebGPU unavailable');},moneyLocale:()=>'es',menuStartupFailure,
  console:{error(...args){context.report.errors.push(args.map(String).join(' '));}}
 };
 await runInNewContext(`(async()=>{
  let menuError='',screen,wildMenu;
  ${menu}
  ${diagnostics}
  const pending=menu();menuError='Character data transfer failed';await pending;
  try{${gate}}catch(error){await finish(error);}
 })()`,context);
 assert.deepEqual(context.report.errors,[
  'Pending Wild UI alert Character data transfer failed','Wild UI initialization Error: WebGPU unavailable',
  'Error: Production loading failed and the menu could not reopen'
 ]);
 assert.equal(context.report.ok,false);
 assert.equal(context.report.checks.loadingAtFinish.readyGateReached,false);
 assert.match(context.app.textContent,/^Character data transfer failed No se pudo iniciar WebGPU/);
 assert(context.app.textContent.endsWith('Wild UI · WebGPU unavailable'));
 assert.equal(context.report.checks.menuAdapterProbe.status,'no-adapter');
 assert.equal(calls,1);
});

test('failure report observes loading UI without converting it into readiness or masking failure', async () => {
  const elements = {
    '#stage': {getAttribute: () => 'true'},
    '#world': {width: 1024, height: 576, getContext() {throw Error('GPU access forbidden');}},
    '#world-loading': {getAttribute: name => name === 'aria-label' ? 'Preparing your world… 82 %. Cancel' : null}
  };
  const report = await failedPreflight({query: selector => elements[selector] ?? null, focused: false});
  assert.equal(report.ok, false);
  assert.deepEqual(Array.from(report.errors), ['Error: Original preflight failure']);
  const observed = report.checks.loadingAtFinish;
  assert.equal(observed.worldWaitMs, null, 'preflight is not world initialization time');
  assert.equal(observed.stageBusy, 'true');
  assert.equal(observed.displayedProgress, '82');
  assert.equal(observed.phaseLabel, 'Preparing your world…');
  assert.equal(observed.focused, false);
  assert.equal(observed.canvas.width, 1024);
  assert.match(observed.scope, /do not establish world readiness/);
});

test('early failure tolerates loading elements not yet created', async () => {
  const report = await failedPreflight();
  assert.equal(report.ok, false);
  for (const key of ['worldWaitMs', 'stageBusy', 'displayedProgress', 'phaseLabel', 'canvas']) {
    assert.equal(report.checks.loadingAtFinish[key], null);
  }
});

test('an observation fault preserves the original failure and still publishes the report', async () => {
  const report = await failedPreflight({query() {throw Error('DOM observation unavailable');}});
  assert.equal(report.ok, false);
  assert.deepEqual(Array.from(report.errors), ['Error: Original preflight failure']);
  assert.match(report.checks.loadingObservationError, /DOM observation unavailable/);
});

test('world wait stops at the ready gate and excludes the later five-minute visibility test', async () => {
  const finishSource = source.slice(source.indexOf('  async function finish(error)'), source.indexOf('  async function checkVisibility(fixture)'));
  const context = {
    report: {checks: {}, errors: []}, finished: false, timeout: 1,
    worldStartedAt: 10000, worldReadyAt: 28000,
    performance: {now: () => 343000}, clearTimeout() {},
    document: {querySelector: () => null, visibilityState: 'visible', hasFocus: () => true},
    window: {__TAURI_INTERNALS__: {invoke: async () => {}}}
  };
  const report = await runInNewContext(`${finishSource}\n(async () => {await finish(); return report;})()`, context);
  assert.equal(report.checks.loadingAtFinish.worldWaitMs, 18000);
  assert.equal(report.checks.loadingAtFinish.readyGateReached, true);
  assert.equal(report.ok, true);
});

test('opt-in visual export retains pixels/metadata without claiming readiness or hiding preflight failure',async()=>{
 const visual={report:{frames:[{label:'initial',progress:.2,night:1,plants:[{id:'loading-maize-1'}],png:'data:image/png;base64,AAAA'}],errors:[],closed:true,cancelled:true}};
 const report=await failedPreflight({visualRequested:true,visual});
 assert.equal(report.ok,false);assert.deepEqual(Array.from(report.errors),['Error: Original preflight failure']);
 assert.equal(report.checks.loadingVisual.frames[0].png,visual.report.frames[0].png);
 assert.equal(report.checks.loadingVisual.cancelled,true);assert.match(report.checks.loadingVisualRunScope,/not a loading-time or GPU benchmark/);
 assert.equal(report.checks.loadingAtFinish.readyGateReached,false);
});

test('missing visual collector remains explicitly unavailable, ordinary smoke exports no pixels',async()=>{
 const requested=await failedPreflight({visualRequested:true});assert.equal(requested.checks.loadingVisual.available,false);
 assert.deepEqual(Array.from(requested.errors),['Error: Original preflight failure']);
 const ordinary=await failedPreflight();assert.equal(ordinary.checks.loadingVisual,undefined);
});

test('requested but empty captures cannot pass an otherwise successful native smoke',async()=>{
 const finishSource=source.slice(source.indexOf('  async function finish(error)'),source.indexOf('  async function checkVisibility(fixture)'));
 const context={report:{checks:{},errors:[]},finished:false,timeout:1,worldStartedAt:0,worldReadyAt:100,
  performance:{now:()=>100},clearTimeout(){},document:{querySelector:()=>null,visibilityState:'visible',hasFocus:()=>true},
  window:{__desktopSmokeVisualCapture:true,__wildGuardiansLoadingVisualQa:{report:{frames:[],errors:[]}},__TAURI_INTERNALS__:{invoke:async()=>{}}}};
 const report=await runInNewContext(`${finishSource}\n(async()=>{await finish();return report;})()`,context);
 assert.equal(report.ok,false);assert.equal(report.checks.loadingAtFinish.readyGateReached,true);
 assert.deepEqual(Array.from(report.errors),['Requested loading visual evidence is missing']);
});

test('native visual injection remains nested inside explicit smoke mode',async()=>{
 const rust=await readFile(new URL('../src-tauri/src/main.rs',import.meta.url),'utf8');
 assert.match(rust,/args\(\)\.any\(\|arg\| arg == "--smoke-report"\)[\s\S]*if std::env::args\(\)\.any\(\|arg\| arg == "--smoke-visual"\)/);
 assert.equal((rust.match(/window\.__desktopSmokeVisualCapture = true/g)??[]).length,1);
 assert.match(source,/worldStartedAt \+ worldTimeoutMs/);assert.match(source,/await wait\(300000\)/);
});
