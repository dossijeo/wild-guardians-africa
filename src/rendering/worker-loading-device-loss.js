// Only instrument the garden's own device, after init, in desktop smoke.
// A zero count excludes calls through this method while installed. It says
// nothing about the browser, other contexts or earlier saved references.
function watchGardenDevice(device){
 const state={destroy:'unavailable',uncaptured:'unavailable'};
 let restore,remove;
 try{
  const original=device.destroy;
  const own=Object.getOwnPropertyDescriptor(device,'destroy');
  if(typeof original==='function'&&(!own||own.configurable&&own.writable)){
   const wrapped=function(...args){
    if(this===device)state.destroy++;
    return Reflect.apply(original,this,args);
   };
   Object.defineProperty(device,'destroy',{configurable:true,writable:true,enumerable:own?.enumerable??false,value:wrapped});
   state.destroy=0;
   restore=()=>{
    if(Object.getOwnPropertyDescriptor(device,'destroy')?.value!==wrapped)return;
    if(own)Object.defineProperty(device,'destroy',own);
    else delete device.destroy;
   };
  }
 }catch{}
 try{
  const record=event=>{
   if(state.uncaptured!=='none')return;
   state.uncaptured='other';
   try{
    const type=event.error?.constructor?.name;
    if(['GPUValidationError','GPUOutOfMemoryError','GPUInternalError'].includes(type))state.uncaptured=type;
   }catch{}
  };
  device.addEventListener('uncapturederror',record);
  state.uncaptured='none';
  remove=()=>device.removeEventListener('uncapturederror',record);
 }catch{}
 return {state,stop(){
  try{restore?.();}catch{}
  try{remove?.();}catch{}
  restore=remove=null;
 }};
}

// Only the desktop smoke worker creates this trace. Never await the queue in
// the draw loop. Promise resolution records callback order, not presentation
// or successful GPU execution (a device loss can settle pending promises).
export function createGardenSmokeTrace(device){
 const queue=[];
 const watch=watchGardenDevice(device);
 return {
  deviceCalls:watch.state,stop:watch.stop,
  started:0,returned:0,resizes:0,firstSize:'-',soilPhase:'idle',queue,
  resized(size){
   this.resizes++;
   if(this.firstSize==='-')this.firstSize=size;
  },
  rendered(submitted){
   this.returned++;
   if(queue.length>=4)return;
   const index=queue.length;
   queue.push('pending');
   try{
    const work=submitted??device.queue.onSubmittedWorkDone();
    work.then(()=>{queue[index]='resolved';},()=>{queue[index]='rejected';});
   }catch{queue[index]='unavailable';}
  }
 };
}

// Sample layer state only on device loss.
export function gardenLossProgress({started,returned,ground,sky,backdrop,mist,sparkles,roster,plants,resizes,firstSize,soilPhase,queue,deviceCalls,firstDraws,firstFrame,renderer,lighting,admission}){
 const read=fn=>{try{return fn()??'?';}catch{return '?';}};
 const flag=value=>value===true?1:value===false?0:'?';
 const ready=layer=>flag(read(()=>layer?.status().ready));
 const calls=deviceCalls?` [jsDestroy=${deviceCalls.destroy} uncaptured=${deviceCalls.uncaptured}]`:'';
 const trace=queue?calls+` [resizes=${resizes} first=${firstSize} soil=${soilPhase} queue=${queue.join(',')||'-'}]`:'';
 // CPU counters at the loss callback, not proof of GPU completion. Keep the
 // expensive admission snapshot out of the render loop and omit object names.
 let pipeline='';
 if(admission){
  const counts=read(()=>{
   const s=admission.status();
   return `waiters=${s.shadowWaiters} compiling=${s.inflightCompiles} uploads=${s.uploads} queued=${s.queued} active=${flag(s.active)} closed=${flag(s.closed)}`;
  });
  const render=read(()=>renderer.info.render);
  const shadow=read(()=>!!lighting.sun.shadow.map);
  pipeline=` [draws=${read(()=>render.drawCalls)} triangles=${read(()=>render.triangles)} shadow=${flag(shadow)} ${counts==='?'?'admission=?':counts} firstDraws=${firstDraws??'?'}]`;
  if(firstFrame)pipeline+=' [start='+firstFrame+']';
 }
 return ` [renderCalls=${started} returned=${returned} ground=${flag(read(()=>ground?.visible))} sky=${ready(sky)} backdrop=${ready(backdrop)} mist=${ready(mist)} sparkles=${ready(sparkles)} plants=${read(()=>roster?.status().plants)}/${plants}]`+trace+pipeline;
}

// A lost device cannot produce the visible-ready frame awaited by the loader.
// Ignore intentional destruction during disposal, and report a real loss once.
export function observeLoadingDeviceLoss(device,{isClosed=()=>false,onError,diagnostics}={}){
 if(!device?.lost||typeof device.lost.then!=='function'||typeof isClosed!=='function'||typeof onError!=='function')throw TypeError('Invalid loading WebGPU device');
 let cancelled=false;
 const report=info=>{
  if(cancelled||isClosed())return;
  const message=info?.message||info?.reason||'unknown';
  let detail='';
  if(diagnostics){
   // Read only the device that failed. Diagnostics must never mask its error.
   try{
    const {size,visibleReady,progress}=diagnostics();
    detail=` [garden reason=${info?.reason||'unknown'} size=${size||'before-frame'} visible=${visibleReady}]`;
    if(progress)detail+=gardenLossProgress(progress);
    if(Number.isFinite(progress?.lostAt))detail+=' [gardenLostAt='+progress.lostAt+']';
    const adapter=device.adapterInfo;
    if(adapter)detail+=` [adapter=${adapter.vendor||'unknown'}/${adapter.architecture||'unknown'} fallback=${adapter.isFallbackAdapter??'unknown'}]`;
   }catch{}
  }
  onError(Error('WebGPU loading device lost: '+message+detail));
 };
 Promise.resolve(device.lost).then(report,report);
 return ()=>{cancelled=true;};
}
