// Only the desktop smoke worker creates this trace. Never await the queue in
// the draw loop. Promise resolution records callback order, not presentation
// or successful GPU execution (a device loss can settle pending promises).
export function createGardenSmokeTrace(device){
 const queue=[];
 return {
  started:0,returned:0,resizes:0,firstSize:'-',soilPhase:'idle',queue,
  resized(size){
   if(++this.resizes===1)this.firstSize=size;
  },
  rendered(){
   this.returned++;
   if(queue.length>=4)return;
   const index=queue.length;
   queue.push('pending');
   try{
    const work=device.queue.onSubmittedWorkDone();
    work.then(()=>{queue[index]='resolved';},()=>{queue[index]='rejected';});
   }catch{queue[index]='unavailable';}
  }
 };
}

// Sample layer state only on device loss.
export function gardenLossProgress({started,returned,ground,sky,backdrop,mist,sparkles,roster,plants,resizes,firstSize,soilPhase,queue}){
 const read=fn=>{try{return fn()??'?';}catch{return '?';}};
 const flag=value=>value===true?1:value===false?0:'?';
 const ready=layer=>flag(read(()=>layer?.status().ready));
 const trace=queue?` [resizes=${resizes} first=${firstSize} soil=${soilPhase} queue=${queue.join(',')||'-'}]`:'';
 return ` [renderCalls=${started} returned=${returned} ground=${flag(read(()=>ground?.visible))} sky=${ready(sky)} backdrop=${ready(backdrop)} mist=${ready(mist)} sparkles=${ready(sparkles)} plants=${read(()=>roster?.status().plants)}/${plants}]`+trace;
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
    const adapter=device.adapterInfo;
    if(adapter)detail+=` [adapter=${adapter.vendor||'unknown'}/${adapter.architecture||'unknown'} fallback=${adapter.isFallbackAdapter??'unknown'}]`;
   }catch{}
  }
  onError(Error('WebGPU loading device lost: '+message+detail));
 };
 Promise.resolve(device.lost).then(report,report);
 return ()=>{cancelled=true;};
}
