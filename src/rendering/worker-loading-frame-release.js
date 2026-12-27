// The parent already coalesces updates while awaiting a frame acknowledgement.
// On software adapters, the first draws also initialize shadow targets while
// the scene is being admitted. Keep just one incomplete draw in flight, then
// allow a second once the garden is ready. Only the frame acknowledgement is
// delayed. Admission, device loss and cancellation remain independent.
export function gardenFrameRelease(device,acknowledge,smokeTrace){
 let fallback=false;
 try{fallback=device.adapterInfo?.isFallbackAdapter===true;}catch{}
 if(!fallback)return ()=>{smokeTrace?.rendered();acknowledge();};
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
