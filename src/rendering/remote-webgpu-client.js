import {verifiesWorkday} from '../world/native-shield-workday.js';
import {centerSource,verifiesCenter} from '../world/native-center-ruin-source.js';
import {copyNativeAnimalCropReference,copyNativeAnimalCropAttestation,sameNativeAnimalCropReference} from '../world/native-animal-crop-resource.js';
import {copyAnimalCropClock} from './remote-clock-bindings.js';
import {copyRestoredWallRepairClock} from '../world/restored-wall-repair-reference.js';
import {copyNativeBarrierClock} from './remote-clock-bindings.js';
import {copyNativeBarrierAdditionReference,sameNativeBarrierAdditionReference,copyNativeBarrierAdditionAttestation} from '../world/native-barrier-addition.js';
import {copyNativeTaskRouteStopAttestation,sameNativeTaskRouteStopReference} from '../world/native-task-route-stop.js';
import {copyNativeFarmArrivalStopReference,sameNativeFarmArrivalStopReference,copyNativeFarmArrivalStopAttestation} from '../world/native-farm-arrival-stop.js';
import {copyNativeIdleStrollStopAttestation,sameNativeIdleStrollStopReference} from '../world/native-idle-stroll-stop.js';
import {copyNativeStoppedClock,isNativeStoppedGate} from './native-stopped-clock.js';
import {copyNativeIdleStrollReference,sameNativeIdleStrollReference,copyNativeIdleStrollAttestation} from '../world/native-idle-stroll.js';
import {copyNativeIdleCycleReference,sameNativeIdleCycleReference,nativeIdleCycleReferenceCovered,copyNativeIdleCycleAttestation} from '../world/native-idle-cycle.js';
import {copyNativeHomeArrivalAttestation,sameNativeHomeArrivalReference} from '../world/native-home-arrival.js';
import {copyNativeTaskSettlementReference,sameNativeTaskSettlementReference,copyNativeTaskSettlementAttestation} from '../world/native-task-settlement.js';
import {copyNativeInitialIdleBodyReference,sameNativeInitialIdleBodyReference,copyNativeInitialIdleBodyAttestation} from '../world/native-initial-idle-body.js';
import {copyNativeFarmArrivalRouteReference,sameNativeFarmArrivalRouteReference,copyNativeFarmArrivalRouteAttestation} from '../world/native-farm-arrival-route.js';
import {copyNativeHomeRouteReference,sameNativeHomeRouteReference,copyNativeHomeRouteAttestation,nativeHomeRequestContinuesMovingHome} from '../world/native-home-route.js';
import {copyNativeHomeRequestReference} from '../world/native-home-request-reference.js';
import {copyNativeTaskConsequenceReference,sameNativeTaskConsequenceReference,copyNativeTaskConsequenceAttestation} from '../world/native-task-consequence.js';
import {sameNativeTaskStartReference} from '../world/native-task-start-reference.js';
import {copyNativeTaskActionReference,sameNativeTaskActionReference} from '../world/native-task-action-presentation.js';
import {copyNativeTaskStartAttestation} from '../world/native-task-start-attestation.js';
import {copyNativeTaskActionAttestation} from '../world/native-task-action-attestation.js';
import {copyNativeResumeAttestation} from '../world/native-resume-attestation.js';
import {sameNativeResumeReference} from '../world/native-resume-reference.js';
// The producer owns Three's object graph, never the native GPU device. Only
// serializable WebGPU descriptors and commands cross this boundary.
import {copyNativeWorldBoundary,sameNativeWorldBoundary} from '../world/native-world-boundary.js';
import {isRemoteResourceBatchItem,remoteResourceBatchLimit} from './remote-resource-batch.js';
const REF = '__remoteGpuId';
const CURRENT = '@canvas';
const ENCODER_METHODS = ['copyBufferToBuffer','copyBufferToTexture','copyTextureToBuffer','copyTextureToTexture','clearBuffer','resolveQuerySet','insertDebugMarker','pushDebugGroup','popDebugGroup'];
const PASS_METHODS = ['setPipeline','setBindGroup','setVertexBuffer','setIndexBuffer','draw','drawIndexed','drawIndirect','drawIndexedIndirect','dispatchWorkgroups','dispatchWorkgroupsIndirect','setViewport','setScissorRect','setStencilReference','setBlendConstant','beginOcclusionQuery','endOcclusionQuery','executeBundles','insertDebugMarker','pushDebugGroup','popDebugGroup'];

function copyBytes(data, offset = 0, size) {
  const view = ArrayBuffer.isView(data);
  const unit = view ? (data.BYTES_PER_ELEMENT || 1) : 1;
  const length = view ? data.byteLength : data.byteLength;
  const start = offset * unit;
  const count = size === undefined ? length - start : size * unit;
  if (start < 0 || count < 0 || start + count > length) throw RangeError('Remote GPU data range');
  return new Uint8Array(view ? data.buffer : data, (view ? data.byteOffset : 0) + start, count).slice();
}

export function createRemoteWebGpuClient({ port, capabilities, onError = () => {}, onPresented = () => {}, onRetainedHomeFlight = () => {}, onNativeWorldBoundary = () => {}, terminate = () => {}, finalizationRegistryFactory = callback => typeof FinalizationRegistry === 'function' ? new FinalizationRegistry(callback) : null }) {
  let nextId = 0, sequence = 0, frame = null, pendingFrame = null, disposed = false, fatalError = null;
  let outbound = Promise.resolve(),disposalPromise=null;
  // Bound structured-clone/dispatch work BEFORE it reaches the draw event loop.
  // Credits acknowledge FIFO dispatch only, never GPU completion or ownership.
  const transportEnabled=capabilities.resourceTransportVersion===1,transportWindow=8,transportPending=new Map();
  const transportBatches=transportEnabled&&capabilities.resourceBatchVersion===1;
  let transportSequence=0,transportWake=null,transportPeak=0,transportInFlight=0,openResourceBatch=null;
  function stopTransport(error){const wake=transportWake;transportWake=null;transportPending.clear();transportInFlight=0;openResourceBatch=null;wake?.reject(error);}
  async function transportCapacity(count=1){
    while(transportInFlight+count>transportWindow)await new Promise((resolve,reject)=>{transportWake={resolve,reject};});
    if(disposed||fatalError)throw fatalError||Error('Remote GPU disposed');
  }
  function reserveTransport(count=1){
    transportSequence+=count;transportInFlight+=count;
    transportPending.set(transportSequence,count);transportPeak=Math.max(transportPeak,transportInFlight);
    return transportSequence;
  }
  let requiredWorldBoundary=null, texturePreparation=null;
  const pending = new Map(), clockBindings = new Map(), canvasViewIds = new Set();
  const weakResources = new Map(), retainedCounts = new Map(), deferredFinalizations = new Set();
  const frameTimings = [], fenceTimings = [];
  const absoluteNow = () => performance.timeOrigin + performance.now();
  function recordTiming(ring, value, limit = 256) { ring.push(value); if (ring.length > limit) ring.shift(); return value; }
  const finalizer = finalizationRegistryFactory(resourceId => {
    if (disposed || fatalError) return;
    if (retainedCounts.get(resourceId)) { deferredFinalizations.add(resourceId); return; }
    weakResources.delete(resourceId); canvasViewIds.delete(resourceId);
    send({ type: 'release', id: resourceId });
  });
  const metrics = { framesPublished: 0, framesPresented: 0, resourcesCreated: 0, bytesWritten: 0 };
  let resolveLost;
  const lost = new Promise(resolve => { resolveLost = resolve; });
  const id = prefix => `${prefix}:${++nextId}`;
  function retainReferences(values) {
    for (const value of values) retainedCounts.set(value[REF], (retainedCounts.get(value[REF]) || 0) + 1);
    return values;
  }
  function releaseReferences(values) {
    for (const value of values || []) {
      const resourceId = value[REF], remaining = (retainedCounts.get(resourceId) || 1) - 1;
      if (remaining) retainedCounts.set(resourceId, remaining);
      else {
        retainedCounts.delete(resourceId);
        if (deferredFinalizations.delete(resourceId) && !disposed && !fatalError) {
          weakResources.delete(resourceId); canvasViewIds.delete(resourceId); send({ type: 'release', id: resourceId });
        }
      }
    }
  }
  function collectReferences(value, result = new Set()) {
    if (!value || typeof value !== 'object' || value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return result;
    if (value[REF]) {
      const proxy = weakResources.get(value[REF])?.deref();
      if (proxy) result.add(proxy);
      return result;
    }
    for (const child of Object.values(value)) collectReferences(child, result);
    return result;
  }
  function rememberFrameReference(value) {
    if (frame && !frame.retained.has(value)) {
      frame.retained.add(value); retainReferences([value]);
    }
  }
  function encode(value) {
    if (value === null || value === undefined || typeof value !== 'object') {
      if (typeof value === 'function') throw TypeError('Functions cannot cross GPU boundary');
      return value;
    }
    if (value[REF]) { rememberFrameReference(value); return { [REF]: value[REF] }; }
    if (value.__remoteCommands) return { __remoteCommands: value.__remoteCommands, descriptor: value.descriptor };
    if (ArrayBuffer.isView(value)) return value.slice ? value.slice() : new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice();
    if (value instanceof ArrayBuffer) return value.slice(0);
    if (Array.isArray(value)) return value.map(encode);
    if (typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap) return value;
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, encode(child)]));
  }
  function fail(error) {
    const reason = error instanceof Error ? error : new Error(String(error));
    if (fatalError || disposed) return;
    fatalError = reason; wakeRetirements();
    stopTransport(reason);
    for (const entry of pending.values()) entry.reject(reason);
    pending.clear(); pendingFrame?.reject(reason);
    releaseReferences(pendingFrame?.retained); releaseReferences(frame?.retained);
    closeUnsentImages(frame);pendingFrame = null; frame = null;
    onError(reason);
  }
  function closeUnsentImages(packet){
    for(const op of packet?.operations??[])if(op.prepareImage)Promise.resolve(op.prepareImage).then(bitmap=>bitmap.close()).catch(()=>{});
  }
  function sendResourceBatchItem(message){
    let batch=openResourceBatch;
    if(!batch){
      batch=openResourceBatch={messages:[],retained:[],transfers:new Set(),sent:null};
      outbound=outbound.then(async()=>{
        if(openResourceBatch===batch)openResourceBatch=null;
        const count=batch.messages.length;
        await transportCapacity(count);
        const transportSequence=reserveTransport(count);
        port.postMessage({type:'resource-batch',transportSequence,messages:batch.messages},[...batch.transfers]);
      }).finally(()=>releaseReferences(batch.retained));
      outbound.catch(fail);batch.sent=outbound;
    }
    batch.messages.push(message);
    batch.retained.push(...retainReferences(collectReferences(message)));
    const bytes=message.type==='unmap'?message.bytes:message.op?.args?.[2]?.buffer;
    if(bytes instanceof ArrayBuffer)batch.transfers.add(bytes);
    if(batch.messages.length===remoteResourceBatchLimit)openResourceBatch=null;
    return batch.sent;
  }
  function send(message) {
    if (disposed) throw Error('Remote GPU is disposed');
    if (fatalError) throw fatalError;
    if(transportBatches&&isRemoteResourceBatchItem(message))return sendResourceBatchItem(message);
    openResourceBatch=null;
    // Cancellation must overtake a preparing packet which holds a transport
    // credit while awaiting dependencies/first use. It grants no drawing right.
    if(transportEnabled&&message.type==='cancel-world-frame'){port.postMessage(message);return;}
    const retained = retainReferences(collectReferences(message));
    const capturedImages=(message.packet?.operations??(message.op?[message.op]:[])).map(op=>op.prepareImage).filter(Boolean);
    outbound = outbound.then(async () => {
      if(disposed||fatalError)throw fatalError||Error('Remote GPU disposed');
      if(transportEnabled)await transportCapacity();
      if (message.type === 'frame') message.packet.transportTiming.sendStartedAt = absoluteNow();
      // Conversion starts at queue call time to capture the correct canvas
      // version. Await it only in the sender, never in the draw loop.
      const ownedImages = [];
      const operations=message.packet?.operations??(message.op?[message.op]:[]);
      for (const op of operations) {
        if (!op.prepareImage) continue;
        const bitmap = await op.prepareImage;
        if(disposed||fatalError)throw fatalError||Error('Remote GPU disposed');
        op.args[0].source = bitmap;
        delete op.prepareImage;
        ownedImages.push(bitmap);
      }
      if (message.type === 'frame') message.packet.transportTiming.postedAt = absoluteNow();
      if(transportEnabled)message.transportSequence=reserveTransport();
      const transfers=new Set();
      if(transportEnabled){
        for(const op of operations){
          if(op.method==='writeBuffer'||op.method==='writeTexture'){const bytes=op.args[op.method==='writeBuffer'?2:1];if(bytes?.buffer instanceof ArrayBuffer)transfers.add(bytes.buffer);}
        }
        if(message.type==='unmap'&&message.bytes instanceof ArrayBuffer)transfers.add(message.bytes);
        for(const bitmap of ownedImages)if(typeof ImageBitmap!=='undefined'&&bitmap instanceof ImageBitmap)transfers.add(bitmap);
      }
      port.postMessage(message,[...transfers]);
      if (message.type === 'frame') message.packet.transportTiming.postCompletedAt = absoluteNow();
    }).finally(() => {
      for(const image of capturedImages)Promise.resolve(image).then(bitmap=>bitmap.close()).catch(()=>{});
      releaseReferences(retained);
    });
    outbound.catch(fail);
    return outbound;
  }
  function request(message) {
    const requestId = id('request');
    const promise = new Promise((resolve, reject) => pending.set(requestId, { resolve, reject }));
    send({ ...message, requestId });
    return promise;
  }
  function queueOp(op) {
    if (frame) {
      for (const value of collectReferences(op)) rememberFrameReference(value);
      frame.operations.push(op);
    }
    else send({ type: 'operation', op });
  }
  function object(kind, descriptor = {}, suppliedId) {
    const value = { [REF]: suppliedId || id(kind), label: descriptor.label || '' };
    value.destroy = () => send({ type: 'destroy', id: value[REF] });
    Object.defineProperty(value, '__remoteDependencies', { value: collectReferences(descriptor) });
    if (!suppliedId) {
      weakResources.set(value[REF], new WeakRef(value));
      finalizer?.register(value, value[REF]);
    }
    return value;
  }
  function resource(kind, descriptor = {}, method = `create${kind}`) {
    const value = object(kind, descriptor);
    metrics.resourcesCreated++;
    send({ type: 'create', method, id: value[REF], descriptor: encode(descriptor) });
    return value;
  }
  function texture(descriptor, suppliedId) {
    const value = suppliedId ? object('Texture', descriptor, suppliedId) : resource('Texture', descriptor);
    if (texturePreparation?.temporaries && !suppliedId) texturePreparation.temporaries.push(value);
    const size = descriptor.size || [canvas.width, canvas.height, 1];
    const dimensions = Array.isArray(size) ? size : [size.width, size.height, size.depthOrArrayLayers];
    Object.assign(value, { width: dimensions[0], height: dimensions[1] || 1, depthOrArrayLayers: dimensions[2] || 1, mipLevelCount: descriptor.mipLevelCount || 1, sampleCount: descriptor.sampleCount || 1, dimension: descriptor.dimension || '2d', format: descriptor.format || capabilities.format, usage: descriptor.usage || 0 });
    value.createView = (viewDescriptor = {}) => {
      const view = object('TextureView', viewDescriptor);
      view.__remoteDependencies.add(value);
      if (value[REF] === CURRENT) canvasViewIds.add(view[REF]);
      send({ type: 'view', id: view[REF], texture: value[REF], descriptor: encode(viewDescriptor), sequence: frame?.sequence || sequence + 1 });
      return view;
    };
    return value;
  }
  function pipeline(method, descriptor, async = false) {
    const value = object('Pipeline', descriptor);
    value.getBindGroupLayout = index => {
      const layout = object('BindGroupLayout');
      layout.__remoteDependencies.add(value);
      send({ type: 'pipeline-layout', id: layout[REF], pipeline: value[REF], index });
      return layout;
    };
    metrics.resourcesCreated++;
    const message = { type: 'create', method, id: value[REF], descriptor: encode(descriptor) };
    if (async) return request(message).then(() => value);
    send(message); return value;
  }
  function encoder(descriptor = {}, bundle = false) {
    const nativeWorldBoundary=copyNativeWorldBoundary(frame?.metadata.nativeWorldBoundary??null);
    const preparation=texturePreparation;
    const commands = [];
    const recordedReferences = collectReferences(descriptor);
    const result = { label: descriptor.label || '' };
    let finished = false;
    const add = (method, args) => { if (finished) throw Error('Finished remote encoder'); collectReferences(args, recordedReferences); commands.push({ method, args: encode(args) }); };
    for (const method of bundle ? PASS_METHODS : ENCODER_METHODS) result[method] = (...args) => add(method, args);
    if (!bundle) for (const type of ['Render', 'Compute']) result[`begin${type}Pass`] = passDescriptor => {
      const pass = { method: `begin${type}Pass`, args: [encode(passDescriptor || {})], commands: [] };
      collectReferences(passDescriptor, recordedReferences);
      commands.push(pass);
      let ended = false;
      const passProxy = {};
      for (const method of PASS_METHODS) passProxy[method] = (...args) => {
        if (ended || finished) throw Error('Finished remote pass');
        collectReferences(args, recordedReferences);
        pass.commands.push({ method, args: encode(args) });
      };
      passProxy.end = () => { if (ended) throw Error('Remote pass already ended'); ended = true; };
      return passProxy;
    };
    result.finish = () => {
      finished = true;
      if (bundle) {
        const value = object('RenderBundle');
        for (const dependency of recordedReferences) value.__remoteDependencies.add(dependency);
        send({ type: 'bundle', id: value[REF], descriptor: encode(descriptor), commands });
        return value;
      }
      collectReferences(preparation,recordedReferences);
      return { __remoteCommands: commands, descriptor: encode(descriptor), __remoteReferences: recordedReferences, submitted: false,nativeWorldBoundary, texturePreparation:preparation?encode(preparation):null };
    };
    return result;
  }
  function requestQueueFence(forRetirement = false, deferUntilReplacement = false) {
    const caller = new Error('Remote queue fence requested').stack;
    const timing = recordTiming(fenceTimings, { requestedAt: absoluteNow(), frameSequence: frame?.sequence || null, localRejected: !!frame?.operations.length, caller: caller?.split('\n').find(line => line.includes('.js:') && !line.includes('remote-webgpu-client')) || null }, 128);
    if (frame?.operations.length) {
      timing.finishedAt = absoluteNow(); timing.error = 'Cannot fence uncommitted remote frame';
      return Promise.reject(Error(timing.error));
    }
    return request({ type: 'fence', ...(forRetirement ? {purpose:'resource-retirement', ...(deferUntilReplacement ? {deferUntilReplacement:true,endOfFrames:frameProductionEnded.signal.aborted} : {})} : {}), caller, producerRequestedAt: timing.requestedAt }).then(result => {
      timing.finishedAt = absoluteNow(); timing.consumer = result?.timing || null; return timing.consumer;
    }, error => { timing.finishedAt = absoluteNow(); timing.error = error.message; throw error; });
  }
  // Wait only when the consumer proved that a rejected frame still pins
  // unfinished uploads. A replay cannot replace it. Producer shutdown ends
  // the wait for another image; the consumer keeps its pins and native fence.
  const frameProductionEnded = new AbortController();
  let lastPresentedSequence = 0;
  const retirementWaiters = new Set();
  function wakeRetirements() {
    for (const wake of retirementWaiters) wake();
  }
  function waitForReplacement(after, closing) {
    return new Promise((resolve, reject) => {
      const wake = () => {
        if (!fatalError && !disposed && !closing?.aborted && lastPresentedSequence <= after) return;
        retirementWaiters.delete(wake);
        closing?.removeEventListener('abort', wake);
        if (fatalError || disposed) reject(fatalError ?? Error('Remote GPU disposed'));
        else resolve();
      };
      retirementWaiters.add(wake);
      closing?.addEventListener('abort', wake, {once:true});
      wake();
    });
  }
  const queue = {
    writeBuffer(buffer, bufferOffset, data, dataOffset = 0, size) {
      const bytes = copyBytes(data, dataOffset, size); metrics.bytesWritten += bytes.byteLength;
      queueOp({ method: 'writeBuffer', args: [encode(buffer), bufferOffset, bytes] });
    },
    writeTexture(destination, data, layout, size) {
      const bytes = copyBytes(data); metrics.bytesWritten += bytes.byteLength;
      queueOp({ method: 'writeTexture', args: [encode(destination), bytes, encode(layout), encode(size)] });
    },
    copyExternalImageToTexture(source, destination, size) {
      const isCanvas = typeof OffscreenCanvas !== 'undefined' && source.source instanceof OffscreenCanvas;
      // Never detach the asset owner's bitmap. Capture a private transport
      // image at queue-call time, then transfer that ownership to the Host.
      const capture=isCanvas||transportEnabled&&typeof ImageBitmap!=='undefined'&&source.source instanceof ImageBitmap;
      const op = { method: 'copyExternalImageToTexture', args: [capture ? { ...source, source: null } : encode(source), encode(destination), encode(size)] };
      // createImageBitmap(bitmap) may change alpha representation. Structured
      // clone preserves exactly the representation used by the old wire copy;
      // perform it at the producer, then transfer the private bitmap once.
      if (capture){op.prepareImage = isCanvas?createImageBitmap(source.source):Promise.resolve(structuredClone(source.source));op.prepareImage.catch(()=>{});}
      queueOp(op);
    },
    submit(buffers) {
      for (const buffer of buffers) { if (buffer.submitted) throw Error('Command buffer already submitted'); buffer.submitted = true; }
      queueOp({ method: 'submit', args: [buffers.map(buffer => ({ __remoteCommands: buffer.__remoteCommands, descriptor: buffer.descriptor,
        nativeWorldBoundary:buffer.nativeWorldBoundary??null,texturePreparation:buffer.texturePreparation??null }))] });
    },
    // Remote-only admission contract: preceding payloads have crossed the
    // boundary and their writes/submits have entered the native queue. This is
    // NOT GPU completion and must never authorize readback or resource release.
    onPrivateTextureSubmissionOrdered(texture) {
      const key = texture?.[REF];
      if (!key || weakResources.get(key)?.deref() !== texture) return Promise.reject(Error('Unknown private texture owner'));
      if (frame) return Promise.reject(Error('Cannot order private texture inside a remote frame'));
      return request({type:'ordered-texture-upload', textureId:key});
    },
    onResourceSubmissionOrdered() {
      if (frame?.operations.length) return Promise.reject(Error('Cannot order uncommitted remote frame resources'));
      return request({ type: 'ordered-submission' });
    },
    async onSubmittedWorkDone() { await requestQueueFence(); },
    async onRetirementWorkDone(closing, {deferUntilReplacement=false} = {}) {
      for (;;) {
        const receipt = await requestQueueFence(true, deferUntilReplacement);
        if (receipt?.retryAfterPresentation !== undefined) {
          await waitForReplacement(receipt.retryAfterPresentation, frameProductionEnded.signal);
          continue;
        }
        if (receipt?.retainedThroughSequence === undefined || closing?.aborted) return;
        await waitForReplacement(receipt.retainedThroughSequence, closing);
        // Fence again after the replacement or the close decision.
      }
    },
  };
  const device = {
    [REF]: '@device', queue, features: new Set(capabilities.features || []), limits: Object.freeze({ ...capabilities.limits }), adapterInfo: capabilities.adapterInfo || {}, lost,
    createBuffer(descriptor) {
      const value = resource('Buffer', descriptor);
      let mapping = descriptor.mappedAtCreation ? new ArrayBuffer(descriptor.size) : null, mapOffset = 0, mapVersion = 0, destroyed = false;
      Object.assign(value, { size: descriptor.size, usage: descriptor.usage, mapState: mapping ? 'mapped' : 'unmapped' });
      value.getMappedRange = (offset = 0, size = value.size - offset) => {
        if (!mapping || value.mapState !== 'mapped') throw Error('Remote buffer is not mapped');
        if (offset !== mapOffset || size !== mapping.byteLength) throw Error('Partial mapped ranges are unsupported; map requested range first');
        return mapping;
      };
      value.mapAsync = async (mode, offset = 0, size = value.size - offset) => {
        if (destroyed || value.mapState !== 'unmapped') throw Error('Remote buffer is destroyed or already mapped');
        const version = ++mapVersion;
        value.mapState = 'pending';
        try {
          const result = await request({ type: 'map', id: value[REF], mode, offset, size });
          if (version !== mapVersion) throw Error('Remote buffer mapping canceled');
          mapping = result.bytes; mapOffset = offset; value.mapState = 'mapped';
        } catch (error) {
          if (version === mapVersion) { mapping = null; mapOffset = 0; value.mapState = 'unmapped'; }
          throw error;
        }
      };
      value.unmap = () => {
        if (value.mapState === 'unmapped') return;
        send({ type: 'unmap', id: value[REF], offset: mapOffset, bytes: mapping?.slice(0) || null });
        mapVersion++; mapping = null; mapOffset = 0; value.mapState = 'unmapped';
      };
      value.destroy = () => {
        destroyed = true; mapVersion++; mapping = null; mapOffset = 0; value.mapState = 'unmapped';
        send({ type: 'destroy', id: value[REF] });
      };
      return value;
    },
    createTexture: descriptor => texture(descriptor),
    createSampler: descriptor => resource('Sampler', descriptor),
    createBindGroup: descriptor => resource('BindGroup', descriptor),
    createBindGroupLayout: descriptor => resource('BindGroupLayout', descriptor),
    createPipelineLayout: descriptor => resource('PipelineLayout', descriptor),
    createQuerySet: descriptor => resource('QuerySet', descriptor),
    createShaderModule(descriptor) {
      const value = resource('ShaderModule', descriptor);
      value.getCompilationInfo = () => request({ type: 'compilation-info', id: value[REF] });
      return value;
    },
    createRenderPipeline: descriptor => pipeline('createRenderPipeline', descriptor),
    createRenderPipelineAsync: descriptor => pipeline('createRenderPipelineAsync', descriptor, true),
    createComputePipeline: descriptor => pipeline('createComputePipeline', descriptor),
    createComputePipelineAsync: descriptor => pipeline('createComputePipelineAsync', descriptor, true),
    createCommandEncoder: descriptor => encoder(descriptor),
    createRenderBundleEncoder: descriptor => encoder(descriptor, true),
    importExternalTexture() { throw Error('External video textures need an explicit remote resource owner'); },
    pushErrorScope: filter => send({ type: 'push-error-scope', filter }),
    popErrorScope: () => request({ type: 'pop-error-scope' }),
    addEventListener() {}, removeEventListener() {}, destroy: () => port.postMessage({ type: 'device-destroy' }),
  };
  const canvas = {
    width: capabilities.width, height: capabilities.height, style: {},
    addEventListener() {}, removeEventListener() {}, setAttribute() {},
    getContext: name => name === 'webgpu' ? context : null,
  };
  const context = {
    canvas,
    configure: descriptor => send({ type: 'configure', descriptor: encode(descriptor) }),
    unconfigure: () => send({ type: 'unconfigure' }),
    getConfiguration: () => ({ device, format: capabilities.format }),
    getCurrentTexture: () => texture({ size: [canvas.width, canvas.height, 1], format: capabilities.format }, CURRENT),
  };
  port.onmessage = event => {
    const message = event.data;
    if(message.type==='resource-dispatched'){
      const acknowledged=transportPending.get(message.transportSequence);
      if(!transportEnabled||acknowledged===undefined){fail(Error('Invalid remote resource dispatch acknowledgement'));return;}
      transportPending.delete(message.transportSequence);transportInFlight-=acknowledged;
      const wake=transportWake;transportWake=null;wake?.resolve();
    } else if (message.type === 'reply') {
      const entry = pending.get(message.requestId);
      if (entry) { pending.delete(message.requestId); message.error ? entry.reject(Error(message.error)) : entry.resolve(message.result); }
    } else if (message.type === 'native-world-boundary') {
      try{
        const boundary=copyNativeWorldBoundary(message.worldBoundary);
        if(requiredWorldBoundary&&(!boundary||boundary.authorityEpoch!==requiredWorldBoundary.authorityEpoch||
           boundary.nativeSession!==requiredWorldBoundary.nativeSession||boundary.ticket<=requiredWorldBoundary.ticket))
          throw Error('Remote native world boundary regressed');
        requiredWorldBoundary=boundary;onNativeWorldBoundary(boundary);
      }catch(error){fail(error);}
    } else if (message.type === 'presented') {
      metrics.framesPresented++;
      if (pendingFrame?.sequence === message.sequence) {
        Object.assign(pendingFrame.timing, { ackReceivedAt: absoluteNow(), consumer: message.transportTiming || null });
        lastPresentedSequence = message.sequence; wakeRetirements();
        pendingFrame.resolve(message); releaseReferences(pendingFrame.retained); pendingFrame = null;
      }
      onPresented(message);
    } else if (message.type === 'retained-home-flight-presented') {
      if(message.sequence!==lastPresentedSequence||lastPresentedSequence===0)return;
      try{
        const source=copyNativeHomeRouteAttestation(message.source),request=copyNativeHomeRequestReference(message.request);
        if(!source.gateIds.length||!nativeHomeRequestContinuesMovingHome(request,source))
          throw Error('Invalid retained Home flight presentation');
        onRetainedHomeFlight(source);
      }catch(error){fail(error);}
    } else if (message.type === 'frame-obsolete') {
      if (pendingFrame?.sequence === message.sequence) {
        const error=Error(message.reason || 'Remote frame invalidated by a native world mutation');
        error.code=message.cause==='native-clock'?'remote-frame-native-clock-obsolete':message.cause==='native-route'?'remote-frame-native-route-obsolete':'remote-frame-native-mutation-obsolete';
        if(message.cause==='native-route'&&Number.isSafeInteger(message.checkpointSequence))
          error.checkpointSequence=message.checkpointSequence;
        error.resourcePreparationsRetained=message.resourcePreparationsRetained===true;
        if(message.cause==='native-route'&&message.cropHandoff===true)error.cropHandoff=true;
        if(message.cause==='native-route'&&message.centerRuinHandoff)
          error.centerRuinHandoff=copyNativeWorldBoundary(message.centerRuinHandoff);
        if(message.cause==='native-route'&&error.resourcePreparationsRetained&&message.obsoleteHome)
          error.obsoleteHome=copyNativeHomeRouteReference(message.obsoleteHome);
        if(message.cause==='native-clock')error.clockRejection=message.clockRejection;
        pendingFrame.reject(error);releaseReferences(pendingFrame.retained);pendingFrame=null;
      }
    } else if (message.type === 'lost') {
      resolveLost(message.info);
      if(disposalPromise)return; // The close RPC still requires its real queue-drain receipt.
      fatalError = Error(`WebGPU device lost: ${message.info?.reason || 'unknown'}: ${message.info?.message || ''}`);
      wakeRetirements(); stopTransport(fatalError);
      pendingFrame?.reject(fatalError);
      releaseReferences(pendingFrame?.retained); releaseReferences(frame?.retained);
      closeUnsentImages(frame);pendingFrame = null; frame = null;
      for (const entry of pending.values()) entry.reject(fatalError);
      pending.clear();
    }
    else if (message.type === 'error') fail(Error(message.error));
  };
  port.start?.();
  function finishDisposal(){
    if(disposed)return;
    disposed=true;wakeRetirements();
    const error=Error('Remote GPU disposed');
    stopTransport(error);
    closeUnsentImages(frame);frame=null;
    pendingFrame?.reject(error);pendingFrame=null;
    retainedCounts.clear();weakResources.clear();deferredFinalizations.clear();
    for(const entry of pending.values())entry.reject(error);
    pending.clear();terminate();port.close?.();
  }
  const api = {
    device, context, canvas,
    get recordingSequence(){return frame?.sequence??null;},
    withTextureClear(callback) {
      const previous=texturePreparation;texturePreparation={version:1,operation:'clear'};
      try{return callback();}finally{texturePreparation=previous;}
    },
    withTexturePreparation(texture, operation, callback) {
      if (!texture?.[REF] || texture[REF]===CURRENT || !weakResources.has(texture[REF]) || typeof texture.createView!=='function' || !['mipmaps','flip-y'].includes(operation) || typeof callback!=='function') throw TypeError('Invalid remote texture preparation');
      const previous=texturePreparation;
      texturePreparation={version:1,operation,texture,temporaries:[]};
      try {const result=callback();if(result?.then)throw TypeError('Remote texture preparation must be synchronous');return result;}
      finally {texturePreparation=previous;}
    },
    endFrameProduction() {
      if (frame) api.cancelFrame();
      frameProductionEnded.abort();
    },
    beginFrame(metadata = {}) {
      if (frameProductionEnded.signal.aborted) throw Error('Renderer has ended frame production');
      if (disposed || fatalError) throw fatalError || Error('Remote GPU is disposed');
      if (frame || pendingFrame) throw Error('Remote GPU frame backpressure: one generation already pending');
      frame = { sequence: ++sequence, metadata: structuredClone(metadata), operations: [], retained: new Set() };
    },
    endFrame(metadata) {
      if (!frame) throw Error('No remote GPU frame transaction');
      if(metadata!==undefined&&!sameNativeWorldBoundary(frame.metadata.nativeWorldBoundary??null,metadata.nativeWorldBoundary??null))
        throw Error('A prepared frame cannot be retagged for another native world');
      const packet = frame; frame = null;
      const timing = recordTiming(frameTimings, { sequence: packet.sequence, endFrameCalledAt: absoluteNow() });
      packet.transportTiming = timing;
      const retained = packet.retained; delete packet.retained;
      if (metadata !== undefined) packet.metadata = structuredClone(metadata);
      packet.width = canvas.width; packet.height = canvas.height;
      metrics.framesPublished++;
      const promise=new Promise((resolve, reject) => {
        pendingFrame = { sequence: packet.sequence, resolve, reject, retained, timing, ordinary: true };
        pendingFrame.post = send({ type: 'frame', packet });
        timing.endFrameReturnedAt = absoluteNow();
      });
      pendingFrame.promise=promise;return promise;
    },
    // Covers the ordered transport prefix through postMessage. Draw ACK and
    // execution are independent and may require further producer activity.
    pendingFramePost:()=>pendingFrame?.timing.postCompletedAt===undefined?pendingFrame?.post??null:null,
    whenFrameSettled({nativeAnimalCrop,nativeCenterRuin}={}){
      if(!pendingFrame)return Promise.resolve();
      if(nativeAnimalCrop&&pendingFrame.ordinary)send({type:'settle-before-native-crop',version:1,sequence:pendingFrame.sequence,
        reference:copyNativeAnimalCropReference(nativeAnimalCrop,nativeAnimalCrop.kind)});
      if(nativeCenterRuin&&pendingFrame.ordinary)send({type:'settle-before-native-center-ruin',version:1,
        sequence:pendingFrame.sequence,ruin:centerSource(nativeCenterRuin)});
      return pendingFrame.promise;
    },
    settleBeforeRecoveryCheckpoint(checkpointSequence){
      if(!Number.isSafeInteger(checkpointSequence)||checkpointSequence<1)throw TypeError('Invalid recovery checkpoint');
      if(!pendingFrame?.ordinary)return false;
      send({type:'settle-before-recovery-checkpoint',version:1,sequence:pendingFrame.sequence,checkpointSequence});
      return true;
    },
    async prepareNativeWorldFrame(metadata,{signal}={}){
      if(metadata?.nativeBarrierAdditionTemplate&&capabilities.nativeBarrierAdditionVersion!==1)throw Error('Draw owner does not support native solid additions');
      if(metadata?.nativeTaskRouteStopTemplate&&(capabilities.nativeTaskRouteStopVersion!==1||capabilities.nativeTaskRouteStopClockVersion!==1))throw Error('Draw owner does not support native Task stops');
      if(metadata?.nativeFarmArrivalStopTemplate&&(capabilities.nativeFarmArrivalStopVersion!==1||capabilities.nativeFarmArrivalStopClockVersion!==1))throw Error('Draw owner does not support native Farm stops');
      if([metadata?.nativeAnimalCropTemplate,metadata?.nativeBarrierAdditionTemplate,metadata?.nativeTaskRouteStopTemplate,metadata?.nativeFarmArrivalStopTemplate,metadata?.nativeIdleStrollStopTemplate,metadata?.nativeHomeArrivalTemplate,metadata?.nativeIdleStrollTemplate,metadata?.nativeFarmArrivalTemplate,metadata?.nativeHomeRouteTemplate,metadata?.nativeInitialIdleBodyTemplate,metadata?.nativeIdleCycleTemplate,metadata?.nativeTaskSettlementTemplate,metadata?.nativeTaskConsequenceTemplate,metadata?.nativeTaskActionTemplate,metadata?.nativeTaskStartTemplate,metadata?.nativeResumeTemplate].filter(Boolean).length>1)throw Error('Conflicting native prepared templates');
      if(metadata?.nativeIdleStrollStopTemplate&&capabilities.nativeIdleStrollStopVersion!==1)throw Error('Draw owner does not support native moving stops');
      if(metadata?.nativeHomeArrivalTemplate&&capabilities.nativeHomeArrivalVersion!==1)throw Error('Draw owner does not support native Home absence');
      if(metadata?.nativeIdleStrollTemplate&&capabilities.nativeIdleStrollVersion!==1)throw Error('Draw owner does not support native Idle strolls');
      if(metadata?.nativeAnimalCropTemplate&&capabilities.nativeAnimalCropVersion!==1)throw Error('Draw owner lacks animal crop admission');
      if(metadata?.nativeFarmArrivalTemplate&&capabilities.nativeFarmArrivalVersion!==1)throw Error('Draw owner does not yet support native farm arrival frames');
      if(metadata?.nativeHomeRouteTemplate&&capabilities.nativeHomeRouteVersion!==1)throw Error('Draw owner does not support native Home routes');
      if(metadata?.nativeInitialIdleBodyTemplate&&capabilities.nativeInitialIdleBodyVersion!==1)throw Error('Draw owner does not support native initial Idle bodys');
      if(metadata?.nativeIdleCycleTemplate&&capabilities.nativeIdleCycleVersion!==1)throw Error('Draw owner does not support native Idle cycles');
      if(metadata?.nativeTaskSettlementTemplate&&capabilities.nativeTaskSettlementVersion!==1)throw Error('Draw owner does not support native settlements');
      if(metadata?.nativeTaskConsequenceTemplate&&capabilities.nativeTaskConsequenceVersion!==1)throw Error('Draw owner does not support native consequences');
      if(metadata?.nativeTaskActionTemplate&&capabilities.nativeTaskActionVersion!==1)throw Error('Draw owner does not support retained native actions');
      if(metadata?.nativeTaskActionTemplate?.request.sourceRequest&&capabilities.nativeTaskActionRestoreVersion!==1)throw Error('Draw owner does not support restored native actions');
      if(metadata?.nativeTaskStartTemplate&&capabilities.nativeTaskStartVersion!==1)throw Error('Draw owner does not support native first task');
      if(metadata?.nativeResumeTemplate&&capabilities.nativeDeferredResumeVersion!==1)throw Error('Draw owner does not support native deferred resume');
      if(!frame)throw Error('No remote GPU frame transaction');
      if(!sameNativeWorldBoundary(frame.metadata.nativeWorldBoundary??null,metadata?.nativeWorldBoundary??null))throw Error('A prepared frame cannot be retagged for another native world');
      const packet=frame;frame=null;packet.metadata=structuredClone(metadata);packet.width=canvas.width;packet.height=canvas.height;
      const worldBoundary=copyNativeWorldBoundary(metadata.nativeWorldBoundary),retained=packet.retained;delete packet.retained;
      const timing=recordTiming(frameTimings,{sequence:packet.sequence,endFrameCalledAt:absoluteNow()});packet.transportTiming=timing;metrics.framesPublished++;
      let phase='preparing',committed=false,resolveImage,rejectImage;
      const presented=new Promise((resolve,reject)=>{resolveImage=resolve;rejectImage=reject;});presented.catch(()=>{});
      const record={sequence:packet.sequence,retained,timing,promise:presented,resolve(value){phase='presented';resolveImage(value);},reject(error){phase='aborted';signal?.removeEventListener('abort',abort);rejectImage(error);}};pendingFrame=record;
      const abort=()=>{signal?.removeEventListener('abort',abort);if(committed||phase==='aborted')return;phase='aborted';if(pendingFrame===record){pendingFrame=null;releaseReferences(retained);rejectImage(new DOMException('Prepared world frame cancelled','AbortError'));}if(!disposed&&!fatalError)send({type:'cancel-world-frame',version:1,sequence:packet.sequence});};
      signal?.addEventListener('abort',abort,{once:true});
      try{
        const preparing=request({type:'prepare-world-frame',version:1,packet});if(signal?.aborted)abort();const ready=await preparing;
        if(signal?.aborted)abort();
        if(ready?.retiredCropPeer&&phase==='aborted'&&!signal?.aborted&&!fatalError&&ready.version===1&&
           ready.sequence===packet.sequence&&sameNativeWorldBoundary(ready.worldBoundary,worldBoundary)){
          const peer=copyNativeAnimalCropReference(ready.retiredCropPeer,ready.retiredCropPeer.kind);
          const target=packet.metadata.nativeAnimalCropTemplate,priorWorld=peer.worldBoundary;
          // Crop-loss revocation can end an acquired approach before its scheduled destination.
          const cropLoss=peer.kind===26&&peer.purpose===undefined&&Number.isFinite(ready.retiredCropPeerAt)&&
            ready.retiredCropPeerAt>=priorWorld.effectiveTime;
          if(!target||peer.actorId===target.actorId||peer.bodyId===target.bodyId||
             (!cropLoss&&peer.kind!==27&&peer.purpose!=='retreat'&&peer.purpose!=='center')||priorWorld.authorityEpoch!==worldBoundary.authorityEpoch||
             priorWorld.nativeSession!==worldBoundary.nativeSession||priorWorld.ticket>=worldBoundary.ticket)
            throw Error('Prepared world rejection names an unrelated crop peer');
          throw Object.assign(Error('Prepared world frame included a retired crop peer'),{retiredCropPeer:peer});
        }
        if(phase==='aborted'||ready.version!==1||ready.sequence!==packet.sequence||!ready.uploadsSubmitted||ready.pipelineFirstUseComplete!==true||!sameNativeWorldBoundary(ready.worldBoundary,worldBoundary))throw Error('Prepared world frame unavailable');
        if(phase==='preparing')phase='ready';
        return {sequence:packet.sequence,preparedWorldBoundary:worldBoundary,presented,valid:()=>!disposed&&!fatalError&&!committed&&(phase==='ready'||phase==='presented'),commit(boundary,value=null){
          if(packet.metadata.preparedWorkdayShield){
            if(committed||phase!=='ready'&&phase!=='presented'||!verifiesWorkday(packet.metadata.preparedWorkdayShield,boundary,value))return false;
            committed=true;signal?.removeEventListener('abort',abort);return true;
          }
          if(packet.metadata.preparedCenterRuin){
            if(committed||phase!=='ready'&&phase!=='presented'||!verifiesCenter(packet.metadata.preparedCenterRuin,boundary,value))return false;
            committed=true;signal?.removeEventListener('abort',abort);return true;
          }
          const [template,copy,same]=packet.metadata.nativeAnimalCropTemplate?[packet.metadata.nativeAnimalCropTemplate,
            v=>copyNativeAnimalCropAttestation(v,packet.metadata.nativeAnimalCropTemplate.kind),sameNativeAnimalCropReference]:packet.metadata.nativeBarrierAdditionTemplate?[packet.metadata.nativeBarrierAdditionTemplate,copyNativeBarrierAdditionAttestation,sameNativeBarrierAdditionReference]:packet.metadata.nativeTaskRouteStopTemplate?[packet.metadata.nativeTaskRouteStopTemplate,copyNativeTaskRouteStopAttestation,sameNativeTaskRouteStopReference]:packet.metadata.nativeFarmArrivalStopTemplate?[packet.metadata.nativeFarmArrivalStopTemplate,copyNativeFarmArrivalStopAttestation,sameNativeFarmArrivalStopReference]:packet.metadata.nativeIdleStrollStopTemplate?[packet.metadata.nativeIdleStrollStopTemplate,copyNativeIdleStrollStopAttestation,sameNativeIdleStrollStopReference]:packet.metadata.nativeHomeArrivalTemplate?[packet.metadata.nativeHomeArrivalTemplate,copyNativeHomeArrivalAttestation,sameNativeHomeArrivalReference]:packet.metadata.nativeIdleStrollTemplate?[packet.metadata.nativeIdleStrollTemplate,copyNativeIdleStrollAttestation,sameNativeIdleStrollReference]:packet.metadata.nativeFarmArrivalTemplate?[packet.metadata.nativeFarmArrivalTemplate,copyNativeFarmArrivalRouteAttestation,sameNativeFarmArrivalRouteReference]:packet.metadata.nativeHomeRouteTemplate?[packet.metadata.nativeHomeRouteTemplate,copyNativeHomeRouteAttestation,sameNativeHomeRouteReference]:packet.metadata.nativeInitialIdleBodyTemplate?[packet.metadata.nativeInitialIdleBodyTemplate,copyNativeInitialIdleBodyAttestation,sameNativeInitialIdleBodyReference]:packet.metadata.nativeIdleCycleTemplate?[packet.metadata.nativeIdleCycleTemplate,copyNativeIdleCycleAttestation,sameNativeIdleCycleReference]:packet.metadata.nativeTaskSettlementTemplate?[packet.metadata.nativeTaskSettlementTemplate,copyNativeTaskSettlementAttestation,sameNativeTaskSettlementReference]:packet.metadata.nativeTaskConsequenceTemplate?[packet.metadata.nativeTaskConsequenceTemplate,copyNativeTaskConsequenceAttestation,sameNativeTaskConsequenceReference]:packet.metadata.nativeTaskActionTemplate?[packet.metadata.nativeTaskActionTemplate,copyNativeTaskActionAttestation,sameNativeTaskActionReference]:packet.metadata.nativeTaskStartTemplate?[packet.metadata.nativeTaskStartTemplate,copyNativeTaskStartAttestation,sameNativeTaskStartReference]:[packet.metadata.nativeResumeTemplate,copyNativeResumeAttestation,sameNativeResumeReference],binding=value===null?null:copy(value);
          if((packet.metadata.nativeAnimalCropTemplate||packet.metadata.nativeBarrierAdditionTemplate)&&!binding)return false;
          if((packet.metadata.nativeTaskRouteStopTemplate||packet.metadata.nativeFarmArrivalStopTemplate||packet.metadata.nativeIdleStrollStopTemplate)&&!binding?.projection)return false;
          if(committed||phase!=='ready'&&phase!=='presented'||(binding?!template||!same(binding.preparedReference,template)||!sameNativeWorldBoundary(binding.reference.worldBoundary,boundary):!sameNativeWorldBoundary(boundary,worldBoundary)))return false;
          committed=true;signal?.removeEventListener('abort',abort);return true;
        },abort};
      }catch(error){abort();throw error;}
    },
    cancelFrame() {
      if (!frame) return;
      const operations = frame.operations, retained = frame.retained; frame = null;
      // Three already updated upload/version bookkeeping. Cancel presentation,
      // not the resource writes that bookkeeping says have been submitted.
      for (const op of operations) {
        if (op.method !== 'submit') { queueOp(op); continue; }
        const buffers = op.args[0].map(buffer => ({ ...buffer, __remoteCommands: buffer.__remoteCommands.filter(command => {
          if (command.method !== 'beginRenderPass') return true;
          return !(command.args[0]?.colorAttachments || []).some(attachment => canvasViewIds.has(attachment?.view?.[REF]) || canvasViewIds.has(attachment?.resolveTarget?.[REF]));
        }) })).filter(buffer => buffer.__remoteCommands.length);
        if (buffers.length) queueOp({ method: 'submit', args: [buffers] });
      }
      releaseReferences(retained);
    },
    registerClockBinding(buffer, binding) {

      if (!buffer?.[REF] || !['absolute', 'relative', 'origin-modulo','idle-offset','idle-cycle-watch-knot','stop-value'].includes(binding.semantic) || !Number.isInteger(binding.byteOffset) || binding.byteOffset < 0 || binding.byteOffset % 4) throw TypeError('Invalid remote clock binding');
      if(binding.nativeRestoredWallRepair){if(capabilities.nativeRestoredWallRepairVersion!==1)throw Error('Draw owner does not support restored wall Repair clocks');copyRestoredWallRepairClock(binding);}
      if(binding.nativeBarrierAddition){if(capabilities.nativeBarrierAdditionClockVersion!==1)throw Error('Draw owner does not support native solid Repair clocks');copyNativeBarrierClock(binding);}
      if(binding.semantic==='idle-offset'&&(!(binding.nativeFarmArrival||binding.nativeStroll||binding.nativeIdleCycle)||binding.resourceEnd!==undefined||!Number.isFinite(binding.period)||binding.period<=0))throw TypeError('Invalid native Farm Idle phase offset');
      if(binding.semantic==='idle-offset'&&(binding.nativeIdleCycle?capabilities.nativeIdleCycleIdlePhaseVersion:binding.nativeFarmArrival?capabilities.nativeFarmArrivalIdlePhaseVersion:capabilities.nativeIdleStrollIdlePhaseVersion)!==1)throw Error('Draw owner does not support native '+(binding.nativeIdleCycle?'Cycle':binding.nativeFarmArrival?'Farm':'Stroll')+' Idle phase clocks');
      if(binding.semantic==='stop-value'&&!binding.nativeStopped)throw TypeError('Native stopped value requires its body');
      if(binding.nativeStopped){
        const {kind}=binding.nativeStopped,gate=isNativeStoppedGate(binding.nativeStopped),
          farm=kind==='native-farm-arrival-stopped-gate'||kind==='native-farm-arrival-stopped-body',
          task=kind==='native-task-route-stopped-gate'||kind==='native-task-route-stopped-body';
        const clockVersion=task?capabilities.nativeTaskRouteStopClockVersion:farm?capabilities.nativeFarmArrivalStopClockVersion:capabilities.nativeIdleStrollStopClockVersion;
        const gateVersion=task?capabilities.nativeTaskRouteStopGateVersion:farm?capabilities.nativeFarmArrivalStopGateVersion:capabilities.nativeIdleStrollStopGateVersion;
        if(gate&&gateVersion!==1||clockVersion!==1||task&&capabilities.nativeTaskRouteStopVersion!==1||farm&&capabilities.nativeFarmArrivalStopVersion!==1)throw Error('Draw owner does not support native final stopped values');
        copyNativeStoppedClock(binding);
      }
      if(binding.semantic==='idle-cycle-watch-knot'&&!binding.nativeIdleCycle)throw TypeError('Native watch knot requires its cycle');
      if(binding.semantic==='origin-modulo'&&(!(binding.nativeResume||binding.nativeStart||binding.nativeConsequence||binding.nativeSettlement||binding.nativeFarmArrival||binding.nativeHome||binding.nativeStroll)||!Number.isFinite(binding.period)||binding.period<=0))throw TypeError('Invalid native origin phase binding');
      if(binding.semantic==='origin-modulo'&&(binding.nativeFarmArrival?capabilities.nativeFarmArrivalVersion:binding.nativeStroll?capabilities.nativeIdleStrollVersion:binding.nativeHome?capabilities.nativeHomeRouteVersion:binding.nativeSettlement?capabilities.nativeTaskSettlementVersion:binding.nativeConsequence?capabilities.nativeTaskConsequenceVersion:binding.nativeStart?capabilities.nativeTaskStartVersion:capabilities.nativeDeferredResumeVersion)!==1)throw Error('Draw owner does not support native origin phase clocks');
      if(binding.nativeStroll){if(capabilities.nativeIdleStrollVersion!==1)throw Error('Draw owner does not support native Idle stroll authority');const r=copyNativeIdleStrollReference(binding.nativeStroll);if(!['relative','origin-modulo','idle-offset'].includes(binding.semantic)||binding.epoch!==r.worldBoundary.effectiveTime||[binding.nativeFarmArrival,binding.nativeRoute,binding.nativeGate,binding.nativeSuspended,binding.nativeResume,binding.nativeStart,binding.nativeAction,binding.nativeConsequence,binding.nativeSettlement,binding.nativeHome,binding.nativeInitialIdleBody,binding.nativeIdleCycle].some(Boolean))throw TypeError('Invalid native Idle stroll clock');}
      if(binding.nativeAnimalCrop){if(capabilities.nativeAnimalCropVersion!==1)throw Error('Draw owner lacks animal crop clocks');copyAnimalCropClock(binding);}
      if(binding.nativeFarmArrival){if(capabilities.nativeFarmArrivalVersion!==1)throw Error('Draw owner does not yet support native farm arrival authority');const r=copyNativeFarmArrivalRouteReference(binding.nativeFarmArrival);if(!['relative','origin-modulo','idle-offset'].includes(binding.semantic)||binding.epoch!==r.worldBoundary.effectiveTime||[binding.nativeRoute,binding.nativeGate,binding.nativeSuspended,binding.nativeResume,binding.nativeStart,binding.nativeAction,binding.nativeConsequence,binding.nativeSettlement,binding.nativeHome,binding.nativeStroll,binding.nativeInitialIdleBody,binding.nativeIdleCycle].some(Boolean))throw TypeError('Invalid native farm arrival clock');}
      if(binding.nativeHome){if(capabilities.nativeHomeRouteVersion!==1)throw Error('Draw owner does not support native Home authority');const r=copyNativeHomeRouteReference(binding.nativeHome);if(!['relative','origin-modulo'].includes(binding.semantic)||binding.epoch!==r.worldBoundary.effectiveTime||[binding.nativeFarmArrival,binding.nativeRoute,binding.nativeGate,binding.nativeSuspended,binding.nativeResume,binding.nativeStart,binding.nativeAction,binding.nativeConsequence,binding.nativeSettlement,binding.nativeInitialIdleBody,binding.nativeIdleCycle].some(Boolean))throw TypeError('Invalid native Home clock');}
      if(binding.nativeInitialIdleBody){if(capabilities.nativeInitialIdleBodyVersion!==1)throw Error('Draw owner does not support native initial Idle body authority');const r=copyNativeInitialIdleBodyReference(binding.nativeInitialIdleBody);if(binding.semantic!=='relative'||binding.epoch!==r.worldBoundary.effectiveTime||binding.resourceEnd!==undefined||[binding.nativeFarmArrival,binding.nativeRoute,binding.nativeGate,binding.nativeSuspended,binding.nativeResume,binding.nativeStart,binding.nativeAction,binding.nativeConsequence,binding.nativeHome,binding.nativeStroll].some(Boolean))throw TypeError('Invalid native initial Idle body clock');}
      if(binding.nativeIdleCycle){if(capabilities.nativeIdleCycleVersion!==1)throw Error('Draw owner does not support native Idle cycle authority');const r=copyNativeIdleCycleReference(binding.nativeIdleCycle);if(!['relative','idle-cycle-watch-knot','idle-offset'].includes(binding.semantic)||binding.epoch!==r.worldBoundary.effectiveTime||binding.resourceEnd!==undefined||[binding.nativeFarmArrival,binding.nativeRoute,binding.nativeGate,binding.nativeSuspended,binding.nativeResume,binding.nativeStart,binding.nativeAction,binding.nativeConsequence,binding.nativeHome,binding.nativeStroll,binding.nativeInitialIdleBody,binding.nativeSettlement].some(Boolean))throw TypeError('Invalid native Idle cycle clock');}
      if(binding.nativeSettlement){if(capabilities.nativeTaskSettlementVersion!==1)throw Error('Draw owner does not support native settlement authority');const r=copyNativeTaskSettlementReference(binding.nativeSettlement);if(!['relative','origin-modulo'].includes(binding.semantic)||binding.epoch!==r.worldBoundary.effectiveTime||binding.resourceEnd!==undefined||[binding.nativeFarmArrival,binding.nativeRoute,binding.nativeGate,binding.nativeSuspended,binding.nativeResume,binding.nativeStart,binding.nativeAction,binding.nativeConsequence,binding.nativeHome,binding.nativeStroll].some(Boolean))throw TypeError('Invalid native settlement clock');}
      if(binding.nativeConsequence){if(capabilities.nativeTaskConsequenceVersion!==1)throw Error('Draw owner does not support native consequence authority');const r=copyNativeTaskConsequenceReference(binding.nativeConsequence);if(binding.epoch!==r.worldBoundary.effectiveTime||[binding.nativeFarmArrival,binding.nativeRoute,binding.nativeGate,binding.nativeSuspended,binding.nativeResume,binding.nativeStart,binding.nativeAction,binding.nativeSettlement,binding.nativeHome,binding.nativeStroll,binding.nativeInitialIdleBody,binding.nativeIdleCycle].some(Boolean))throw TypeError('Invalid native consequence clock');}
      if(binding.nativeStart&&capabilities.nativeTaskStartVersion!==1)throw Error('Draw owner does not support native first task authority');
      if(binding.nativeAction){
        if(capabilities.nativeTaskActionClockVersion!==1)throw Error('Draw owner does not support native action clocks');
        const action=copyNativeTaskActionReference(binding.nativeAction);
        if(action.request.sourceRequest&&capabilities.nativeTaskActionRestoreVersion!==1)throw Error('Draw owner does not support restored native actions');
        if(binding.semantic!=='relative'||binding.epoch!==action.startTime||binding.resourceEnd!==undefined||[binding.nativeFarmArrival,binding.nativeRoute,binding.nativeGate,binding.nativeSuspended,binding.nativeResume,binding.nativeStart,binding.nativeConsequence,binding.nativeSettlement,binding.nativeHome,binding.nativeStroll,binding.nativeInitialIdleBody,binding.nativeIdleCycle].some(Boolean))throw TypeError('Invalid native action phase clock');
      }
      if(binding.nativeResume&&capabilities.nativeResumeVersion!==1)throw Error('Draw owner does not support native resume authority');
      if(binding.nativeSuspended&&capabilities.nativeSuspendedVersion!==1)throw Error('Draw owner does not support native suspended body authority');
      const key = `${buffer[REF]}:${binding.byteOffset}`;
      const captured=structuredClone(binding);
      clockBindings.set(key, captured);
      send({ type: 'clock-binding', id: buffer[REF], binding:captured });
    },
    registerCameraBinding(buffer, binding) { send({ type: 'camera-binding', id: buffer[REF], binding }); },
    // This is a requirement, never an automatic tag for existing resources.
    // Only the preparation owner knows when it has applied that native world.
    requiredNativeWorldBoundary:()=>requiredWorldBoundary,
    setCameraMailbox(mailbox) { send({ type: 'camera-mailbox', mailbox }); },
    inspect: () => ({ ...metrics, transportInFlight,transportPeak, pendingFrame: pendingFrame?.sequence || null, openFrame: frame?.sequence || null, clockBindings: clockBindings.size, retainedResources: retainedCounts.size, weakResources: weakResources.size, finalizationAvailable: !!finalizer, frameTimings: frameTimings.slice(), fenceTimings: fenceTimings.slice(), backend: 'remote-webgpu', failed: !!fatalError }),
    inspectAsync: () => request({ type: 'inspect' }).then(consumer => ({ ...api.inspect(), consumer })),
    // Stop/drain happens at the draw owner. A preparer closing its own port
    // cannot certify that the independent queue stopped submitting.
    disposeAsync(){if(disposalPromise)return disposalPromise;if(disposed)return Promise.reject(Error('Remote GPU already disposed without a drain receipt'));if(fatalError)return Promise.reject(fatalError);disposalPromise=request({type:'dispose'}).then(result=>{if(result?.disposed!==true)throw Error('Remote GPU close lacks its drain receipt');finishDisposal();return result;});return disposalPromise;},
    dispose() {
      if (disposed) return;
      port.postMessage({ type: 'dispose' });
      finishDisposal();
    },
  };
  return api;
}

export async function createRemoteWebGpu({ canvas, port: suppliedPort, intentControl = null, onError, onPresented, onRetainedHomeFlight, onNativeWorldBoundary, workerFactory = () => new Worker(new URL('./webgpu-draw-worker.js', import.meta.url), { type: 'module', name: 'wild-guardians-gpu-draw' }) }) {
  if(intentControl!==null&&(suppliedPort||!intentControl.port||typeof intentControl.port.postMessage!=='function'))throw TypeError('Native intent control must be attached by the draw Worker owner');
  const worker = suppliedPort ? null : workerFactory();
  const channel = suppliedPort ? null : new MessageChannel();
  const port = suppliedPort || channel.port1;
  const capabilities = await new Promise((resolve, reject) => {
    port.onmessage = event => {
      if (event.data.type === 'ready') resolve(event.data.capabilities);
      else if (event.data.type === 'error') reject(Error(event.data.error));
    };
    port.start?.();
    if (worker) {
      worker.addEventListener('error', event => reject(Error(event.message)), { once: true });
      worker.postMessage({ type: 'init', canvas, port: channel.port2, ...(intentControl?{intentControl}:{}) }, [canvas, channel.port2,...(intentControl?[intentControl.port]:[])]);
    }
  });
  return createRemoteWebGpuClient({ port, capabilities, onError, onPresented, onRetainedHomeFlight, onNativeWorldBoundary, terminate: () => worker?.terminate() });
}
