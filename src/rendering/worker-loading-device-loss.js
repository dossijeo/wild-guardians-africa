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
    const {size,visibleReady}=diagnostics();
    detail=` [garden reason=${info?.reason||'unknown'} size=${size||'before-frame'} visible=${visibleReady}]`;
    const adapter=device.adapterInfo;
    if(adapter)detail+=` [adapter=${adapter.vendor||'unknown'}/${adapter.architecture||'unknown'} fallback=${adapter.isFallbackAdapter??'unknown'}]`;
   }catch{}
  }
  onError(Error('WebGPU loading device lost: '+message+detail));
 };
 Promise.resolve(device.lost).then(report,report);
 return ()=>{cancelled=true;};
}
