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
