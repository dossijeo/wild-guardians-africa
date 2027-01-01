import {prepareSkyPixels} from './sky-pixels.js';

// The installed Windows app can fetch the nested module as JS but WebView2
// has failed to start it from the loading worker. Both renderers already run
// in dedicated workers. Decode there on this origin, never on the UI thread.
export function useSkyWorker(scope){
 if(typeof scope.Worker!=='function')return false;
 return !!scope.document||scope.location?.hostname!=='tauri.localhost';
}

// A script load failure can arrive as a bare Event without source location.
function skyWorkerError(event,index){
 const parent=import.meta.url.split(/[?#]/)[0].split('/').pop();
 const reason=event.message||event.error?.message||event.constructor?.name||'error';
 const file=event.filename?.split(/[?#]/)[0].split('/').pop();
 const where=file?' '+file+':'+(event.lineno??0)+':'+(event.colno??0):'';
 return new Error(`Sky worker failed [parent=${parent} panorama=${index}] ${reason}${where}`);
}

export function prepareSkyPixelsAsync(buffer,index,{signal,waterSlope=false,createWorker=()=>new Worker(new URL('./sky-pixels-worker.js',import.meta.url),{type:'module'}),workerAvailable=useSkyWorker(globalThis)}={}){
 if(typeof waterSlope!=='boolean')throw TypeError('Invalid sky water preparation');
 if(signal?.aborted)return Promise.reject(new Error('Sky preparation cancelled'));
 // Once started, local decoding is synchronous. Preserve rejection and
 // allow cancellation before the decode starts. Never retry a failed worker.
 if(!workerAvailable)return Promise.resolve().then(()=>{
  if(signal?.aborted)throw new Error('Sky preparation cancelled');
  return prepareSkyPixels(buffer,index,{waterSlope});
 });
 return new Promise((resolve,reject)=>{
  let worker;try{worker=createWorker();}catch(error){reject(error);return;}
  let settled=false;
  const finish=(error,result)=>{if(settled)return;settled=true;signal?.removeEventListener('abort',abort);worker.terminate();error?reject(error):resolve(result);};
  const abort=()=>finish(new Error('Sky preparation cancelled'));
  signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted){abort();return;}
  worker.onmessage=event=>{const data=event?.data;if(!data||typeof data!=='object'){finish(new Error('Invalid sky worker response'));return;}data.error?finish(new Error(data.error)):finish(null,data);};
  worker.onerror=event=>finish(skyWorkerError(event,index));
  worker.onmessageerror=()=>finish(new Error('Sky worker message could not be decoded'));
  try{worker.postMessage({buffer,index,...(waterSlope?{waterSlope:true}:{})},[buffer]);}catch(error){finish(error);}
 });
}
