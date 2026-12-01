// QA only: skip the ordinary notification after the real authority has
// published its complete shared result, then surface a real Worker error.
const send=self.postMessage.bind(self);
const cut='QA authority loss before staged-result notification';
let faulted=false;
self.postMessage=(message,...args)=>{
 if(!faulted&&message.kind==='stagedResult'){
  faulted=true;
  // Do not allow the authority to advance its dispatch stamp to "posted".
  throw Error(cut);
 }
 if(faulted&&message.kind==='error'&&message.message.includes(cut)){
  setTimeout(()=>{throw Error(cut);},0);
  return;
 }
 return send(message,...args);
};
// Static import is safe: the authority installs its handler on evaluation,
// but does not send anything until it receives the initialize message.
import '../../src/simulation/simulation-authority-worker.js';
