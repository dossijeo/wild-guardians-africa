// A device loss or shutdown promise can outlive millions of submissions.
// Promise.race attaches a permanent reaction to every unsettled contender.
// Share one reaction per lifetime and unlink each completed job immediately.
const observers=new WeakMap();
function observe(lifetime){
 let listeners=observers.get(lifetime);
 if(!listeners){
  listeners=new Set();
  observers.set(lifetime,listeners);
  const settle=(failed,value)=>{
   observers.delete(lifetime);
   for(const listener of listeners)listener(failed,value);
   listeners.clear();
  };
  lifetime.then(value=>settle(false,value),error=>settle(true,error));
 }
 return listeners;
}

export function raceWithLifetime(work,...lifetimes){
 const sets=lifetimes.filter(Boolean).map(observe);
 if(!sets.length)return work;
 return new Promise((resolve,reject)=>{
  const finish=(failed,value)=>{
   for(const listeners of sets)listeners.delete(finish);
   if(failed)reject(value);else resolve(value);
  };
  for(const listeners of sets)listeners.add(finish);
  work.then(value=>finish(false,value),error=>finish(true,error));
 });
}

const devices=new WeakMap();
export function withDeviceLoss(device,work,release=false){
 if(!device.lost)return work;
 let signals=devices.get(device);
 if(!signals){
  const lost=device.lost.then(info=>{throw Error('WebGPU device lost: '+(info?.message||info?.reason||'unknown'));});
  signals={lost,done:lost.catch(()=>null)};
  devices.set(device,signals);
 }
 return raceWithLifetime(work,release?signals.done:signals.lost);
}
