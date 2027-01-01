function softwareGarden(device){
 try{return device.adapterInfo?.isFallbackAdapter===true;}catch{return false;}
}

// A frame without the floor cannot reveal the garden. On software adapters
// give its admission a head start, but never wait on plants: their shadow
// targets may need that very first render. Start the budget at initialization.
export function gardenFirstFrame(device,soil){
 if(!softwareGarden(device))return null;
 let timer;
 const deadline=new Promise(resolve=>{timer=setTimeout(resolve,200,'timeout');});
 return Promise.race([soil.then(()=>'soil'),deadline]).finally(()=>clearTimeout(timer));
}

// The parent already coalesces updates while awaiting a frame acknowledgement.
// On software adapters, the first draws also initialize shadow targets while
// the scene is being admitted. Keep just one incomplete draw in flight, then
// allow a second once the garden is ready. Only the frame acknowledgement is
// delayed. Admission, device loss and cancellation remain independent.
export function gardenFrameRelease(device,acknowledge,smokeTrace){
 if(!softwareGarden(device))return ()=>{smokeTrace?.rendered();acknowledge();};
 let previous;
 return (visibleReady=true)=>{
  const work=device.queue.onSubmittedWorkDone();
  smokeTrace?.rendered(work);
  if(!visibleReady){
   work.then(acknowledge,acknowledge);
   return;
  }
  const older=previous;
  previous=work;
  const settled=()=>{if(previous===work)previous=null;};
  work.then(settled,settled);
  // A settled queue is not proof of success. Keep device.lost authoritative.
  if(older)older.then(acknowledge,acknowledge);
  else acknowledge();
 };
}
