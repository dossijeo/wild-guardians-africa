// The two low bits distinguish admitted work, a settled checkpoint and an
// an advance awaiting its claim or a completed advance whose result was sent.
const TERMINAL=-1,EXHAUSTED=-2,STRIDE=4,SETTLED=1,UNCLAIMED=2,POSTED=3,MAX_TICKET=0x7ffffffc;

export function validAuthorityDispatchTicket(ticket){
 return Number.isInteger(ticket)&&ticket>0&&ticket<=MAX_TICKET&&(ticket&(STRIDE-1))===0;
}

export function createAuthorityDispatchFence(buffer=new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)){
 if(!(buffer instanceof SharedArrayBuffer)||buffer.byteLength!==Int32Array.BYTES_PER_ELEMENT)
   throw TypeError('Invalid authority dispatch fence');
 const cell=new Int32Array(buffer);
 function admit(advance){
   for(;;){
    const previous=Atomics.load(cell,0);
    if(previous===TERMINAL)throw Error('Authority dispatch sealed for replacement');
    if(previous===EXHAUSTED)return null;
    const upper=previous&~(STRIDE-1),ticket=upper===MAX_TICKET?EXHAUSTED:upper+STRIDE;
    const queued=advance&&ticket!==EXHAUSTED&&(previous&(STRIDE-1))===SETTLED;
    if(Atomics.compareExchange(cell,0,previous,queued?ticket+UNCLAIMED:ticket)===previous)
      return ticket===EXHAUSTED?null:ticket;
   }
 }
 return {
  buffer,
  admit:()=>admit(false),
  admitAdvance:()=>admit(true),
  claimAdvance(ticket){
   if(!validAuthorityDispatchTicket(ticket))throw Error('Invalid advance dispatch ticket');
   // A concurrent mutation may advance the token. In that case the older
   // advance is still executable, but can no longer be discarded by Window.
   return Atomics.compareExchange(cell,0,ticket+UNCLAIMED,ticket)!==TERMINAL;
  },
  markAdvancePosted(ticket){
   return validAuthorityDispatchTicket(ticket)&&Atomics.compareExchange(cell,0,ticket,ticket+POSTED)===ticket;
  },
  hasPostedAdvance(ticket){
   return validAuthorityDispatchTicket(ticket)&&Atomics.load(cell,0)===ticket+POSTED;
  },
  hasClaimedAdvance(ticket){
   return validAuthorityDispatchTicket(ticket)&&Atomics.load(cell,0)===ticket;
  },
  confirm(ticket){
   if(!validAuthorityDispatchTicket(ticket))return false;
   const previous=Atomics.compareExchange(cell,0,ticket,ticket+SETTLED);
   return previous===ticket||previous===ticket+POSTED&&Atomics.compareExchange(cell,0,previous,ticket+SETTLED)===previous;
  },
  seal(ticket,{allowUnclaimedAdvance=false,allowPostedAdvance=false,allowStagedAdvance=false}={}){
   if(!validAuthorityDispatchTicket(ticket))return false;
   const settled=ticket+SETTLED;
   if(Atomics.compareExchange(cell,0,settled,TERMINAL)===settled)return true;
   if(allowPostedAdvance){
    const posted=ticket+POSTED;
    if(Atomics.compareExchange(cell,0,posted,TERMINAL)===posted)return true;
    return allowStagedAdvance&&Atomics.compareExchange(cell,0,ticket,TERMINAL)===ticket;
   }
   if(!allowUnclaimedAdvance||ticket===MAX_TICKET)return false;
   const queued=ticket+STRIDE+UNCLAIMED;
   return Atomics.compareExchange(cell,0,queued,TERMINAL)===queued;
  }
 };
}
