import {createWorkerHostedRuntime} from '../simulation/worker-hosted-runtime.js';

// The host is prepared before a graphical Worker exists. Its callbacks may be
// attached later, once the presentation has claimed the same session.
export function createEarlyWorkerAuthority({session,initial,adapter,clientOptions,runtimeOptions,recoveryOptions={},temporalOptions=null,hidden=false,onError,runtimeFactory=createWorkerHostedRuntime}){
 if(typeof session!=='string'||!session||typeof initial?.snapshot!=='string'||!initial.navigationView||!adapter||!clientOptions||!runtimeOptions||runtimeOptions.startupSuspended!==true||typeof runtimeOptions.presentationInputs!=='boolean'||typeof hidden!=='boolean'||typeof onError!=='function'||typeof runtimeFactory!=='function')throw TypeError('Invalid early worker authority');
 if(temporalOptions!==null&&(!temporalOptions||typeof temporalOptions.recovery!=='boolean'||(runtimeOptions.historicalRecovery===true||runtimeOptions.testHistoricalRecovery===true)!==temporalOptions.recovery||runtimeOptions.presentationTimeline!==true||JSON.stringify(clientOptions.terrainHistory)!==JSON.stringify(temporalOptions.terrainHistory)||(clientOptions.mudPresentation===true)!==(temporalOptions.presentation?.mudPresentation===true)||(clientOptions.captureHistoricalEvents===true)!==(temporalOptions.presentation?.historicalEvents===true))||temporalOptions===null&&(runtimeOptions.presentationTimeline===true||clientOptions.terrainHistory!=null||clientOptions.mudPresentation===true&&clientOptions.presentation!=='none'||clientOptions.captureHistoricalEvents===true))throw TypeError('Invalid prepared temporal authority');
 const early={session,liveScene:clientOptions.presentation==='none',liveMud:clientOptions.presentation==='none'&&clientOptions.mudPresentation===true,hudOnly:runtimeOptions.mainThreadHudOnly===true,snapshot:initial.snapshot,navigationView:initial.navigationView,guardianPlacement:clientOptions.guardianPlacement,presentationInputs:runtimeOptions.presentationInputs===true,farVisualQueries:clientOptions.farVisualQueries===true,recoveryOptions,temporalOptions:temporalOptions===null?null:structuredClone(temporalOptions),adapter,onEvents:null,onState:null,onVisualBackpressure:null,onTerrainRecoveryRequired:null,runtime:null,ready:null,desiredHidden:hidden};
 early.runtime=runtimeFactory({confirmedReceiver:adapter,session,clientOptions,runtimeOptions,onConfirmedEvents:(events,settlements)=>early.onEvents?.(events,settlements),onConfirmedState:(sequence,hud)=>early.onState?.(sequence,hud),...(temporalOptions?.recovery?{onTerrainRecoveryRequired:error=>early.onTerrainRecoveryRequired?.(error)}:{}),...(recoveryOptions.qaVisualBackpressureRecovery||recoveryOptions.visualRecovery?.backpressure?{onVisualBackpressure:info=>early.onVisualBackpressure?.(info)}:{}),onError});
 return early;
}
// A live viewer may join at any point in a native action. The table replay
// protocol still owns historical checkpoints until its replacement is ready.
export function liveWorkerScene({worker,remoteDraw,temporal,recovery}){
 return worker===true&&remoteDraw===true&&temporal===null&&recovery?.enabled===false;
}

export async function startLiveWorkerScene({runtime,client,port,startupCommand,isCurrent,onStarted,signal}){
 // Surface owns the other ends of these ports already. It can be downloading
 // its modules while the first snapshot and subsequent actions are sent.
 let cancelled=false,abort;
 const closed=()=>new DOMException('Worker scene closed','AbortError');
 const current=()=>{if(cancelled||signal?.aborted||!isCurrent())throw closed();};
 const start=async()=>{
  current();
  const first=await runtime.start({terrainPort:client.terrainPort,presentationPort:client.presentationPort,
   ...(startupCommand?{startupCommand}:{})});
  current();
  runtime.observeSceneMotion(port,{workers:true});
  await onStarted(first);
  current();
  await runtime.activateClock();
  return first;
 };
 try{
  const opening=Promise.all([start(),client.ready]);
  const [first]=await (signal?Promise.race([opening,new Promise((_,reject)=>{
   abort=()=>reject(closed());
   if(signal.aborted)abort();
   else signal.addEventListener('abort',abort,{once:true});
  })]):opening);
  current();
  return first;
 }catch(error){
  cancelled=true;
  port.close();
  runtime.dispose();
  throw error;
 }finally{
  if(abort)signal.removeEventListener('abort',abort);
 }
}
