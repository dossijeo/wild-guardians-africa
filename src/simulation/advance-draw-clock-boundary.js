// Buffer only direct clock permits, never an intent change or an awaited GPU
// exchange. Once an advance reaches either dependency it keeps the original
// ordered protocol rather than waiting for a result that may depend on Draw.
export function createAdvanceDrawClockBoundary(){
 let queued=null;
 return {
  begin(){if(queued)throw Error('Draw clock boundary already open');queued=[];},
  clock(send){if(queued)queued.push(send);else send();},
  release(){const permits=queued;queued=null;if(permits)for(const send of permits)send();},
  discard(){queued=null;},
 };
}

// Keep the FIFO command intact while an admitted wave action is being prepared.
// A spatial rejection settles immediately. The producer can try a peer at
// this publication, but an unassigned group never waits for a future clock.
export function executeWithDrawClock(authority,command,boundary){
 const pending=command.kind==='advance'&&authority.pendingWaveAdmission();
 if(pending){
  boundary?.release();
  return pending.then(()=>executeWithDrawClock(authority,command,null));
 }
 const execution=authority.execute(command);
 // Asynchronous authority paths may wait for a live Draw observation.
 if(execution instanceof Promise)boundary?.release();
 return execution;
}
