import {validAuthorityDispatchTicket} from './authority-dispatch-fence.js';

// This receipt accompanies the confirmed publication on the way to Window.
// The capture has its own sequence. Later receipts can reference that capture
// only after the authority has compared the state at both boundaries.
export function validateAuthorityRecoveryPublication(value,publication){
 const {base,checkpoint,ticket}=value??{};
 if(!Number.isSafeInteger(base)||base<1||base>publication.sequence||
    !Array.isArray(publication.pauses)||!publication.pauses.includes('menu')||
    (base===publication.sequence)!==(checkpoint!==undefined)||
    ticket!==undefined&&!validAuthorityDispatchTicket(ticket)||
    checkpoint!==undefined&&(typeof checkpoint?.snapshot!=='string'||
     !checkpoint.nativeAuthorityCheckpoint||typeof checkpoint.nativeAuthorityCheckpoint!=='object'||
     !Array.isArray(checkpoint.raidWaitBindings)))
   throw Error('Invalid authority recovery receipt');
 return value;
}

export function sameConfirmedRecoveryState(a,b){
 if(typeof a==='string'||typeof b==='string')return a===b;
 if(a.size!==b.size)return false;
 for(const [key,value] of a)if(b.get(key)!==value)return false;
 return true;
}
