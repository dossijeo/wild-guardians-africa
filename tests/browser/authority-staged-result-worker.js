// QA only: skip the ordinary notification after the real authority has
// published its complete shared result. Exercise either a Worker error or a
// silent exit, without letting the dispatch fence record a posted result.
const send=self.postMessage.bind(self);
const cut='QA authority loss before staged-result notification';
const mode=new URL(self.location.href).searchParams.get('loss');
const silent=mode==='silent', unstampedCut='QA authority loss before shared-result stamp';
let resultBuffer;
let faulted=false;
self.postMessage=(message,...args)=>{
 if(!faulted&&message.kind==='stagedResult'){
  faulted=true;
  // Do not allow the authority to advance its dispatch stamp to "posted".
  throw Error(cut);
 }
 const injected=mode==='unstamped'?unstampedCut:cut;
 if(faulted&&message.kind==='error'&&message.message.includes(injected)){
  if(silent)self.close();
  else setTimeout(()=>{throw Error(injected);},0);
  return;
 }
 return send(message,...args);
};
// Static import is safe: the authority installs its handler on evaluation,
// but does not send anything until it receives the initialize message.
import '../../src/simulation/simulation-authority-worker.js';

if(mode==='unstamped'){
 const receive=self.onmessage,store=Atomics.store;
 self.onmessage=event=>{
  if(event.data.kind==='initialize')resultBuffer=event.data.authorityResultSlot;
  return receive.call(self,event);
 };
 Atomics.store=(view,index,value)=>{
  // Only the final positive stamp on this specific buffer. Bytes and length
  // must already exist, but the client must not treat them as confirmed.
  if(resultBuffer&&view.buffer===resultBuffer&&index===0&&value>0&&
     Atomics.load(view,0)===0&&Atomics.load(view,1)>0){
   faulted=true;throw Error(unstampedCut);
  }
  return store(view,index,value);
 };
}
