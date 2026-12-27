// The parent already coalesces updates while awaiting a frame acknowledgement.
// On fallback adapters, allow one more frame behind an unfinished submission.
// Only delay that acknowledgement. Admission, input and loss notifications keep
// running, and the normal hardware path does not issue queue probes.
export function gardenFrameRelease(device,acknowledge,smokeTrace){
 let fallback=false;
 try{fallback=device.adapterInfo?.isFallbackAdapter===true;}catch{}
 if(!fallback)return ()=>{smokeTrace?.rendered();acknowledge();};
 let previous;
 return ()=>{
  const work=device.queue.onSubmittedWorkDone();
  smokeTrace?.rendered(work);
  const older=previous;
  previous=work;
  const settled=()=>{if(previous===work)previous=null;};
  work.then(settled,settled);
  // A settled queue is not proof of success. Keep device.lost authoritative.
  if(older)older.then(acknowledge,acknowledge);
  else acknowledge();
 };
}
