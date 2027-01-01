// Runs only when the executable receives --smoke-report PATH. Normal play is untouched.
(async () => {
  if (window.__desktopSmokeStarted) return;
  window.__desktopSmokeStarted = true;
  const report = {ok: false, origin: location.origin, userAgent: navigator.userAgent, secureContext: isSecureContext, checks: {}, errors: []};
  // Explicit CI tolerance is not a performance target. Local smoke keeps its
  // original budget; always retain observed loading time independently.
  const worldTimeoutMs = window.__desktopSmokeWorldTimeoutMs === 420000 ? 420000 : 90000;
  report.checks.loadingBudget = {worldTimeoutMs, policy: worldTimeoutMs === 420000 ? 'ci-functional' : 'local-smoke'};
  // This device already belongs to the menu and stays with the loading
  // overlay. Correlate callbacks across realms without acquiring a device.
  const at = () => Math.round(performance.timeOrigin + performance.now());
  const uiDevices = [];
  // Keep assets and layout unchanged. Limit every RAF in this separate
  // process so a later submission cannot introduce the excluded layers.
  const configuredLayers = ['reconfigure', 'attachment', 'detached', 'opaque', 'alternate'];
  const directLayers = ['empty', 'texture', 'canvas', 'acquire', 'paired', ...configuredLayers];
  const layer = ['clear', 'background', ...directLayers].includes(window.__desktopSmokeMenuLayer)
    ? window.__desktopSmokeMenuLayer : 'foreground';
  const prefix = window.__desktopSmokeMenuPrefix === true
    ? (report.checks.menuPrefix = {layer, omitted: 0}) : null;
  // Compare a single empty submission, an independent attachment and the
  // configured surface on the menu's own device, without rendering a scene.
  let detachedCanvas; // Keep the unmounted surface alive until the diagnostic finishes.
  // Only after the paired diagnostic has recorded its result. WebGL identifies
  // the local ANGLE path, not whether WebGPU can present a shared image.
  function webglBackend() {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return 'unavailable';
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      if (!info) return 'masked';
      const name = gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
      if (/Basic Render Driver/i.test(name)) return 'basic-render-driver';
      if (/SwiftShader/i.test(name)) return 'swiftshader';
      if (/Direct3D11|D3D11/i.test(name)) return 'd3d11';
      if (/Direct3D12|D3D12/i.test(name)) return 'd3d12';
      if (/Vulkan/i.test(name)) return 'vulkan';
      return 'other';
    } catch { return 'unknown'; }
  }
  function submitControl(device, step) {
    let target;
    try {
      const encoder = device.createCommandEncoder();
      if (step !== 'empty') {
        const canvas = document.querySelector('#wild-ui');
        const {width, height} = canvas;
        const paired = layer === 'paired';
        const config = paired ? canvas.getContext('webgpu').getConfiguration?.() : null;
        if (paired && config?.device !== device) throw Error('Menu device mismatch');
        const format = config?.format ?? navigator.gpu.getPreferredCanvasFormat();
        const usage = config?.usage ?? GPUTextureUsage.RENDER_ATTACHMENT;
        if (paired && step === 'acquire') {
          const previous = prefix.attachment;
          if (width !== previous.width || height !== previous.height ||
              format !== previous.format || usage !== previous.usage) {
            throw Error('Menu surface changed after texture control');
          }
        } else {
          prefix.attachment = {width, height, format};
          if (paired) {
            prefix.attachment.usage = usage;
            const info = device.adapterInfo;
            prefix.menuAdapter = info?.architecture === 'swiftshader' ? 'swiftshader' :
              info?.isFallbackAdapter === true ? 'fallback' : info?.isFallbackAdapter === false ? 'primary' : 'unknown';
          }
        }
        let texture;
        if (step === 'texture') {
          texture = target = device.createTexture({size: [width, height], format, usage});
        } else {
          let context = canvas.getContext('webgpu');
          if (configuredLayers.includes(layer)) {
            // Change one surface option at a time against the reconfigure control.
            // Each diagnostic runs in its own process and stops before navigation.
            const config = context.getConfiguration?.();
            if (!config || config.device !== device) throw Error('Menu canvas configuration unavailable');
            if (layer === 'detached') {
              // Preserve the canvas dimensions and device without presenting through the menu element.
              detachedCanvas = canvas.cloneNode(false);
              context = detachedCanvas.getContext('webgpu');
            }
            const usage = layer === 'attachment' ? GPUTextureUsage.RENDER_ATTACHMENT : config.usage;
            const alphaMode = layer === 'opaque' ? 'opaque' : config.alphaMode;
            const surfaceFormat = layer !== 'alternate' ? config.format :
              config.format === 'bgra8unorm' ? 'rgba8unorm' : 'bgra8unorm';
            prefix.attachment = {width, height, originalFormat: config.format, format: surfaceFormat,
              originalAlphaMode: config.alphaMode, alphaMode, originalUsage: config.usage, usage};
            context.configure({...config, format: surfaceFormat, alphaMode, usage});
          }
          if (paired) prefix.acquireAt = at();
          texture = context.getCurrentTexture();
        }
        // Pair acquisition alone with the empty command buffer and the full canvas clear.
        if (step !== 'acquire') {
          encoder.beginRenderPass({colorAttachments: [{view: texture.createView(),
            loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0]}]}).end();
        }
      }
      device.queue.submit([encoder.finish()]);
      prefix.submission = 'sent';
    } catch (error) {
      prefix.submission = 'failed';
      prefix.error = String(error).slice(0, 180);
    } finally { target?.destroy(); }
  }
  window.__desktopSmokeWatchUI = (device, owner) => {
    try {
      if (uiDevices.length >= 8 || !device?.lost?.then) return;
      const entry = {owner, generation: uiDevices.length + 1, observedAt: at()};
      uiDevices.push(entry);
      report.checks.uiDevices = uiDevices;
      const lost = info => {
        entry.lostAt = at();
        entry.reason = info?.reason === 'destroyed' ? 'destroyed' : 'unknown';
      };
      device.lost.then(lost, lost);
      const dispose = () => { entry.disposeAt ??= at(); };
      // Observe the first menu frame only. Queue completion can accompany
      // device loss and is not evidence that the image was presented.
      dispose.firstFrame = (phase, work) => {
        if (prefix && owner === 'menu' && phase === 'totem') {
          prefix.omitted++;
          return false;
        }
        entry[phase + 'At'] ??= at();
        if (prefix && owner === 'menu' && phase === 'background') {
          if (directLayers.includes(layer)) {
            if (!prefix.submission) submitControl(device, layer === 'paired' ? 'texture' : layer);
            return 'direct';
          }
          return prefix.layer;
        }
        if (phase !== 'submitted' || entry.queue) return;
        const settled = status => { entry.queue = status; entry.queueAt = at(); };
        try {
          entry.queue = 'pending';
          const first = work ?? device.queue.onSubmittedWorkDone();
          if (prefix && layer === 'paired' && owner === 'menu' && prefix.submission === 'sent') {
            // Stay on the same device. Do not acquire the surface on earlier RAFs
            // or report success from the independent texture's fence alone.
            prefix.textureQueue = 'pending';
            first.then(() => {
              prefix.textureQueue = 'resolved';
              prefix.textureQueueAt = at();
              if (entry.lostAt || prefix.status) return;
              submitControl(device, 'acquire');
              if (prefix.submission === 'failed') return settled('failed');
              return device.queue.onSubmittedWorkDone().then(() => settled('resolved'));
            }, () => {
              prefix.textureQueue = 'rejected';
              settled('rejected');
            }).catch(() => settled('rejected'));
          } else {
            first.then(() => settled('resolved'), () => settled('rejected'));
          }
        } catch { entry.queue = 'unavailable'; }
      };
      return dispose;
    } catch { /* Optional evidence cannot interrupt loading. */ }
  };
  const consoleError = console.error;
  console.error = (...args) => {report.errors.push(args.map(String).join(' ')); consoleError.apply(console, args);};
  const fail = event => report.errors.push(event.message || String(event.reason));
  addEventListener('error', fail); addEventListener('unhandledrejection', fail);
  // The visibility fixture spends five minutes genuinely hidden after world
  // readiness, so its outer CI watchdog must also cover the longer load.
  const timeout = setTimeout(() => finish(new Error('Desktop smoke timed out')),
    worldTimeoutMs === 420000 ? 960000 : 720000);
  let finished = false;
  let worldStartedAt = null;
  let worldReadyAt = null;
  // Independent probe after menu failure. Never request a device or change readiness.
  async function probeMenuAdapter() {
    let timer;
    try {
      if (!navigator.gpu) return {status: 'no-api'};
      const adapter = await Promise.race([
        navigator.gpu.requestAdapter(),
        new Promise(resolve => {timer = setTimeout(() => resolve(undefined), 3000);})
      ]);
      if (adapter === undefined) return {status: 'timeout'};
      if (!adapter) return {status: 'no-adapter'};
      const {vendor, architecture, isFallbackAdapter} = adapter.info ?? {};
      return {status: 'available', vendor, architecture, isFallbackAdapter};
    } catch (failure) {
      return {status: 'error', message: String(failure).slice(0, 200)};
    } finally {
      clearTimeout(timer);
    }
  }
  // Inspect what the installed WebView serves after a failure. A successful
  // window fetch alone cannot prove that a nested Worker can load the script.
  async function probeSkyAsset(parent) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const result = {parent};
    try {
      const read = async name => {
        const url = new URL('assets/' + name, location.href);
        const response = await fetch(url, {signal: controller.signal, redirect: 'error'});
        return {status: response.status, type: response.headers.get('content-type'),
          coep: response.headers.get('cross-origin-embedder-policy'), text: await response.text()};
      };
      const {text, ...metadata} = await read(parent);
      result.parentResponse = metadata;
      const child = text.match(/["'](sky-pixels-worker-[\w-]+\.js)["']/)?.[1];
      if (!child) return {...result, error: 'Sky worker reference not found'};
      const {text: script, ...response} = await read(child);
      result.child = child;
      result.childResponse = {...response, chars: script.length, html: /^\s*</.test(script)};
    } catch (failure) {
      result.error = String(failure);
    } finally {
      clearTimeout(timer);
    }
    return result;
  }
  async function finish(error) {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    if (error) report.errors.push(String(error));
    // Read presentation state only. This is diagnostic context, not proof of
    // readiness or a GPU measurement; do not acquire another WebGL context.
    try {
      const stage = document.querySelector('#stage'), world = document.querySelector('#world');
      const progress = document.querySelector('#world-loading')?.getAttribute('aria-label')?.match(/^(.*?) (\d+) %\./);
      report.checks.nativeLoadingTrace = window.__wildGuardiansNativeLoadingSnapshot?.() ?? null;
      report.checks.loadingAtFinish = {
        worldWaitMs: worldStartedAt === null ? null : (worldReadyAt ?? performance.now()) - worldStartedAt,
        readyGateReached: worldReadyAt !== null,
        failure: document.querySelector('#wild-ui[data-focus="dismiss-error"]')?.getAttribute('aria-label') ?? null,
        stageBusy: stage?.getAttribute('aria-busy') ?? null,
        displayedProgress: progress?.[2] ?? null,
        phaseLabel: progress?.[1] ?? null,
        visibility: document.visibilityState, focused: document.hasFocus(),
        canvas: world ? {width: world.width, height: world.height} : null,
        scope: 'Presentation snapshot only; displayed progress and canvas dimensions do not establish world readiness or GPU identity.'
      };
    } catch (observationError) {
      report.checks.loadingObservationError = String(observationError);
    }
    if (window.__desktopSmokeVisualCapture === true) {
      const visual = window.__wildGuardiansLoadingVisualQa?.report;
      report.checks.loadingVisual = visual ?? {available: false, scope: 'Visual capture requested; application collector was not installed.'};
      // Never turn a missing/empty capture into positive visual evidence. Keep
      // preflight errors intact and leave ordinary timing runs unchanged.
      if (!error && (!visual || !visual.frames?.length)) report.errors.push('Requested loading visual evidence is missing');
      report.checks.loadingVisualRunScope = 'Opt-in PNG readback/encoding overhead; not a loading-time or GPU benchmark. Frames are existing diorama canvas, not a composited HUD screenshot.';
    }
    if (error && worldReadyAt === null && report.errors.some(message => /WebGPU unavailable|Menu timeout home/.test(message))) {
      report.checks.menuAdapterProbe = await probeMenuAdapter();
    }
    const sky = report.errors.join('\n').match(/Sky worker failed \[parent=((?:webgpu-world-worker|worker-loading-diorama-render)-[\w-]+\.js) panorama=/);
    if (error && sky) report.checks.skyAssetProbe = await probeSkyAsset(sky[1]);
    // A diagnostic cannot certify a playable world.
    report.ok = !report.checks.menuPrefix && !error && report.errors.length === 0;
    await window.__TAURI_INTERNALS__.invoke('desktop_smoke_report', {report});
  }
  // In worker mode #world receives gestures. The picture comes from a
  // sibling canvas, and a replacement can exist before it becomes visible.
  function worldCapture() {
    const layers = Array.from(document.querySelectorAll('#stage canvas.qa-webgpu-world'));
    if (!layers.length) return {canvas: document.querySelector('#world'), layer: 'world'};
    const canvas = layers.reverse().find(node => {
      const style = getComputedStyle(node);
      return style.visibility === 'visible' && style.display !== 'none' && Number(style.opacity) > 0;
    });
    if (!canvas) throw Error('WebGPU presentation canvas is hidden');
    return {canvas, layer: 'webgpu-worker'};
  }
  async function checkVisibility(fixture) {
    const transitions=[],wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    report.checks.visibility={passed:false,phase:'visible-baseline',transitions};
    document.addEventListener('visibilitychange',()=>transitions.push({state:document.visibilityState,at:performance.now()}));
    const until=async predicate=>{const deadline=performance.now()+20000;while(!predicate()){if(performance.now()>deadline)throw Error('Native visibility transition absent');await wait(100);}};
    const core=s=>Object.fromEntries(['day','time','elapsed','rng','ledger','plants','structures','workers','crates','tasks','spells','cooldowns','raid','nightPlan','dayPlan','result','completedNights','postgame','commandIds','villages','suppressed'].map(key=>[key,s[key]]));
    const readSlot=()=>new Promise((resolve,reject)=>{
      const request=indexedDB.open('wild-guardians-saves',1);
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{
        const db=request.result,tx=db.transaction('slots','readonly'),get=tx.objectStore('slots').get(fixture.slotId);let text=null;
        get.onsuccess=()=>{text=get.result?.primary??null;};
        tx.oncomplete=()=>{db.close();resolve(text);};tx.onabort=()=>{db.close();reject(tx.error);};
      };
    });
    const sample=async({resume=true}={})=>{
      const previous=await readSlot();
      const hud=window.desktopHudQa();
      await hud.pause();
      const savedBefore=hud.saved();
      await hud.activate('pause','save');
      const deadline=performance.now()+20000;let text=await readSlot();
      while(!text||text===previous){if(performance.now()>deadline)throw Error('IndexedDB save did not commit');await wait(50);text=await readSlot();}
      const snapshot=JSON.parse(text);
      report.checks.saveBackend='IndexedDB';
      const savedAfter=await hud.waitSavedAfter(savedBefore);
      report.checks.manualSaveFeedback={savedBefore,savedAfter,scope:'Counter incremented after explicit save action; slot bytes changed'};
      if(snapshot.slotId!==fixture.slotId)throw Error('Wrong visibility slot');
      if(resume)await hud.resume();
      return snapshot;
    };
    if(document.hidden)throw Error('Visibility fixture starts hidden');
    const before=await sample();await wait(2000);const advancing=await sample();
    if(advancing.elapsed<=before.elapsed||advancing.pauses.some(p=>p!=='menu'))throw Error('Visible fixture does not advance freely');
    if(!advancing.raid||!advancing.spells.some(s=>s.kind==='shield'&&s.remaining>0))throw Error('Visibility fixture lost active raid or magic');
    report.checks.visibility.phase='minimize';
    report.checks.visibility.nativeMinimized=await window.__TAURI_INTERNALS__.invoke('desktop_smoke_minimize');
    if(!report.checks.visibility.nativeMinimized)throw Error('Native window did not minimize');
    await until(()=>document.hidden);
    report.checks.visibility.phase='hidden-interval';
    // Saving briefly opens the menu; close it so hidden is the sole blocker
    // during the measured interval. Retain the menu only at its end.
    const hiddenStart=await sample(),hiddenAt=performance.now();
    if(!hiddenStart.pauses.includes('hidden')||!hiddenStart.pauses.includes('menu'))throw Error('Hidden/menu pauses not stacked');
    await wait(300000);
    if(!document.hidden)throw Error('Native hidden interval too short');
    const hiddenEnd=await sample({resume:false}),hiddenMs=performance.now()-hiddenAt;
    if(JSON.stringify(core(hiddenStart))!==JSON.stringify(core(hiddenEnd)))throw Error('Game progressed while genuinely hidden');
    report.checks.visibility.phase='restore';
    await until(()=>!document.hidden);
    const visibleMenu=await sample({resume:false});
    if(visibleMenu.pauses.includes('hidden')||!visibleMenu.pauses.includes('menu'))throw Error('Native restore released the wrong pause');
    if(JSON.stringify(core(hiddenEnd))!==JSON.stringify(core(visibleMenu)))throw Error('Game advanced behind retained menu');
    report.checks.visibility.phase='resume';
    await window.desktopHudQa().resume();const resumedAt=performance.now();await wait(2000);const resumed=await sample();
    const delta=resumed.elapsed-visibleMenu.elapsed,visibleMs=performance.now()-resumedAt;
    const maxScale=visibleMenu.raid&&resumed.raid&&visibleMenu.raid.id===resumed.raid.id?1:5;
    if(delta<=0||delta>visibleMs/1000*maxScale+.1)throw Error('Visible game failed to resume or caught up hidden time');
    if(!transitions.some(t=>t.state==='hidden')||!transitions.some(t=>t.state==='visible'))throw Error('Real visibility events missing');
    return {passed:true,transitions,hiddenMs,visibleMs,resumedSimulatedSeconds:delta,hiddenStart:core(hiddenStart),hiddenEnd:core(hiddenEnd),visibleMenuPauses:visibleMenu.pauses,scope:'Real native minimization and restoration. Hidden is the sole blocker during the measured interval; menu is retained at its end to test stacked pauses on restoration. Save buttons intentionally add notices, so comparison covers simulation fields and excludes savedAt, notices, tutorial presentation and their nextId counter. No document.hidden override or synthetic visibilitychange.'};
  }
  try {
    const load = async path => { const response = await fetch(new URL(path, location.href)); if (!response.ok) throw Error(`${path}: ${response.status}`); return response; };
    const manifest = await (await load('content/web-assets.json')).json();
    const {decodeWebGlb} = await import(new URL('runtime/glb-legacy.js', location.href));
    report.checks.models = [];
    // Decode every shipped culture, worker and beast using the production WASM decoder.
    const models = manifest.records.filter(record => record.source.endsWith('.glb') && record.runtime.endsWith('.glb'));
    if (!models.length) throw Error('No runtime models in package manifest');
    for (const model of models) {
      const response = await load(model.runtime);
      const decoded = await decodeWebGlb(await response.arrayBuffer(), response.url);
      if (new DataView(decoded).getUint32(0, true) !== 0x46546c67) throw Error('Invalid decoded GLB');
      report.checks.models.push(model.runtime);
    }
    const blob = URL.createObjectURL(new Blob(['postMessage(42)'], {type: 'text/javascript'}));
    const worker = new Worker(blob);
    await new Promise((resolve, reject) => {worker.onmessage = event => event.data === 42 ? resolve() : reject(Error('Worker reply')); worker.onerror = reject;});
    worker.terminate(); URL.revokeObjectURL(blob); report.checks.worker = true;
    const variants = new Map(manifest.records.map(record => [record.source, record.runtime]));
    const runtime = path => variants.get(path.replace(/^\//, '')) ?? path;
    const bank = await (await load(runtime('content/sfx.json'))).json();
    const context = new AudioContext();
    const sample = bank.items[0], audioUrl = runtime(sample.audio.url);
    const audio = await context.decodeAudioData(await (await load(audioUrl)).arrayBuffer());
    report.checks.audio = {id: sample.id, url: audioUrl, seconds: audio.duration, channels: audio.numberOfChannels, sampleRate: audio.sampleRate};
    report.checks.audioSeconds = audio.duration; await context.close();
    localStorage.setItem('wild-guardians:desktop-smoke', 'roundtrip');
    if (localStorage.getItem('wild-guardians:desktop-smoke') !== 'roundtrip') throw Error('Storage failed');
    localStorage.removeItem('wild-guardians:desktop-smoke'); report.checks.storage = true;
    const navigation = await window.desktopMenuQa();
    const entryTiming = report.checks.entryTiming = {menuReadyAt: at()};
    report.checks.menu = navigation.menu.src || navigation.menu.id;
    if (prefix) {
      const menu = uiDevices.find(entry => entry.owner === 'menu');
      const deadline = performance.now() + 10000;
      while (menu && !menu.lostAt && (!menu.queue || menu.queue === 'pending') && performance.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      if (!menu) prefix.status = 'unobserved';
      else if (menu.lostAt) prefix.status = 'lost';
      else if (prefix.submission === 'failed') prefix.status = 'failed';
      else if (!menu.queue || menu.queue === 'pending') prefix.status = 'timeout';
      else prefix.status = menu.queue;
      if (prefix.layer === 'paired' && prefix.acquireAt != null && prefix.status !== 'timeout') {
        prefix.webglBackend = webglBackend();
      }
      return finish();
    }
    const fixture = await window.__TAURI_INTERNALS__.invoke('desktop_smoke_fixture');
    if (fixture) localStorage.setItem('wild-guardians:slot:'+fixture.slotId,fixture.snapshot);
    entryTiming.startRequestedAt = at();
    await navigation.start(fixture);
    worldStartedAt = performance.now();
    entryTiming.startReturnedAt = Math.round(performance.timeOrigin + worldStartedAt);
    const worldEnd = worldStartedAt + worldTimeoutMs;
    while (document.querySelector('#stage')?.getAttribute('aria-busy') !== 'false' && performance.now() < worldEnd) {
      const failure = document.querySelector('#wild-ui[data-focus="dismiss-error"]');
      if (failure) throw Error(`Production loading failed: ${failure.getAttribute('aria-label')}`);
      // Returning to a failed menu leaves no alert canvas or running world.
      if (report.errors.some(message => message.startsWith('Wild UI initialization '))) {
        throw Error('Production loading failed and the menu could not reopen');
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (document.querySelector('#stage')?.getAttribute('aria-busy') !== 'false') throw Error('Production world did not finish loading');
    worldReadyAt = performance.now();
    await new Promise(resolve => setTimeout(resolve, 1000));
    const {canvas: world, layer} = worldCapture();
    if (!world || world.width === 0 || world.height === 0) throw Error('Production world canvas missing');
    const presentation = globalThis.__wildGuardiansNativeLoadingSnapshot?.()?.presentation ?? null;
    const webGpuActive = layer === 'webgpu-worker' && presentation?.backend === 'WebGPU' &&
      presentation.phase === 'running' && presentation.firstFrameRendered === true;
    report.checks.world = {biome: 'gran-canon', culture: 'mapungubwe', layer, width: world.width, height: world.height,
      presentation, webGpuActive};
    await new Promise(resolve => requestAnimationFrame(resolve));
    report.worldPng = world.toDataURL('image/png');
    if (fixture) report.checks.visibility = await checkVisibility(fixture);
    report.checks.saveKeys = Object.keys(localStorage).filter(key => key.startsWith('wild-guardians:'));
    // Keep the smoke-only WebGL context out of WebGPU startup and visibility
    // measurements. Reporting exits the process, so no forced loss is needed.
    entryTiming.webglProbeAt = at();
    if (!document.createElement('canvas').getContext('webgl2')) throw Error('WebGL 2 unavailable');
    report.checks.webgl2 = true;
    await finish();
  } catch (error) { await finish(error); }
})();
