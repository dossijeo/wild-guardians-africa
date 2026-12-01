// QA only: skip the ordinary notification after the real authority has
// published its complete shared result. Exercise either a Worker error or a
// silent exit, without letting the dispatch fence record a posted result.
const send=self.postMessage.bind(self);
const cut='QA authority loss before staged-result notification';
const silent=new URL(self.location.href).searchParams.get('loss')==='silent';
let faulted=false;
self.postMessage=(message,...args)=>{
 if(!faulted&&message.kind==='stagedResult'){
  faulted=true;
  // Do not allow the authority to advance its dispatch stamp to "posted".
  throw Error(cut);
 }
 if(faulted&&message.kind==='error'&&message.message.includes(cut)){
  if(silent)self.close();
  else setTimeout(()=>{throw Error(cut);},0);
  return;
 }
 return send(message,...args);
};
// Static import is safe: the authority installs its handler on evaluation,
// but does not send anything until it receives the initialize message.
import '../../src/simulation/simulation-authority-worker.js';
