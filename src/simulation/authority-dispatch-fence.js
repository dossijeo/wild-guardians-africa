// The even token belongs to the most recent admission. Its low bit is
// set only after Hosted settles a recoverable publication. Window can
// replace that exact token with the terminal value before replacing Hosted.
const TERMINAL=-1,EXHAUSTED=-2,MAX_TICKET=0x7ffffffe;

export function validAuthorityDispatchTicket(ticket){
 return Number.isInteger(ticket)&&ticket>0&&ticket<=MAX_TICKET&&(ticket&1)===0;
}

export function createAuthorityDispatchFence(buffer=new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)){
 if(!(buffer instanceof SharedArrayBuffer)||buffer.byteLength!==Int32Array.BYTES_PER_ELEMENT)
   throw TypeError('Invalid authority dispatch fence');
 const cell=new Int32Array(buffer);
 return {
  buffer,
  admit(){
   for(;;){
    const previous=Atomics.load(cell,0);
    if(previous===TERMINAL)throw Error('Authority dispatch sealed for replacement');
    if(previous===EXHAUSTED)return null;
    const ticket=previous>=MAX_TICKET?EXHAUSTED:(previous&~1)+2;
    if(Atomics.compareExchange(cell,0,previous,ticket)===previous)
      return ticket===EXHAUSTED?null:ticket;
   }
  },
  confirm(ticket){
   return validAuthorityDispatchTicket(ticket)&&Atomics.compareExchange(cell,0,ticket,ticket+1)===ticket;
  },
  seal(ticket){
   return validAuthorityDispatchTicket(ticket)&&Atomics.compareExchange(cell,0,ticket+1,TERMINAL)===ticket+1;
  }
 };
}
