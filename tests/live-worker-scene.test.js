import test from 'node:test';
import assert from 'node:assert/strict';
import {liveWorkerScene,startLiveWorkerScene} from '../src/app/early-worker-authority.js';

test('live presentation is independent of the save, game rules and diagnostic URLs',()=>{
 const options={worker:true,remoteDraw:true,temporal:null,recovery:{enabled:false}};
 assert.equal(liveWorkerScene(options),true);
 for(const change of [{worker:false},{remoteDraw:false},{temporal:{}},{recovery:{enabled:true}}])
  assert.equal(liveWorkerScene({...options,...change}),false);
});

function pending(){
 let resolve,reject;
 const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
 return {promise,resolve,reject};
}
function scene(){
 const gpu=pending(),simulation=pending(),activated=pending(),log=[];
 const client={terrainPort:{},presentationPort:{},ready:gpu.promise};
 const port={close(){log.push('close');}};
 const runtime={
  start(options){log.push(['start',options]);return simulation.promise;},
  observeSceneMotion(p,options){assert.equal(p,port);log.push(['observe',options]);},
  activateClock(){log.push('clock');activated.resolve();},
  dispose(){log.push('dispose');}
 };
 const options={runtime,client,port,onStarted:r=>log.push(['started',r.sequence]),isCurrent:()=>true};
 return {options,gpu,simulation,activated,log};
}
test('Continue can run before Surface downloads and needs no presentation receipt',async()=>{
 const {options,simulation,gpu,activated,log}=scene();
 const startupCommand={kind:'pause',reason:'hidden'};
 const done=startLiveWorkerScene({...options,startupCommand});
 const first={sequence:1,elapsed:100};
 simulation.resolve(first);
 await activated.promise;
 assert.deepEqual(log,[['start',{terrainPort:options.client.terrainPort,presentationPort:options.client.presentationPort,startupCommand}],
  ['observe',{workers:true}],['started',1],'clock']);
 gpu.resolve();
 assert.equal(await done,first);
});
test('a failed Surface cannot subsequently activate a cancelled world',async()=>{
 const {options,simulation,gpu,log}=scene();
 const done=startLiveWorkerScene(options);
 gpu.reject(Error('device'));
 await assert.rejects(done,/device/);
 simulation.resolve({sequence:1});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(log.slice(1),['close','dispose']);
});
test('a closing menu cannot bind an obsolete viewer even when the device is ready',async()=>{
 const {options,simulation,gpu,log}=scene();
 let active=true;
 const done=startLiveWorkerScene({...options,isCurrent:()=>active});
 active=false;
 gpu.resolve();simulation.resolve({sequence:1});
 await assert.rejects(done,{name:'AbortError'});
 assert.deepEqual(log.slice(1),['close','dispose']);
});

test('leaving the menu while the first frame is withheld closes the running authority promptly',async()=>{
 const {options,simulation,gpu,activated,log}=scene();
 const controller=new AbortController();
 const done=startLiveWorkerScene({...options,signal:controller.signal});
 simulation.resolve({sequence:1});
 await activated.promise;
 controller.abort();
 await assert.rejects(done,{name:'AbortError'});
 assert.deepEqual(log.slice(-3),['clock','close','dispose']);
 gpu.resolve();
});
