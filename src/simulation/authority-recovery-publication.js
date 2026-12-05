import {validAuthorityDispatchTicket} from './authority-dispatch-fence.js';

// This receipt accompanies the confirmed publication on the way to Window.
// The capture has its own sequence. Later receipts can reference that capture
// only after the authority has compared the state at both boundaries.
export function validateAuthorityRecoveryPublication(value,publication,{allowLiveSnapshot=false}={}){
 const {base,checkpoint,ticket,running}=value??{};
 const descriptor=checkpoint&&Object.getOwnPropertyDescriptor(checkpoint,'snapshot');
 const snapshotPresent=typeof descriptor?.value==='string'||typeof descriptor?.get==='function';
 if(!Number.isSafeInteger(base)||base<1||base>publication.sequence||
    !Array.isArray(publication.pauses)||(running===true?publication.pauses.length!==0||base!==publication.sequence:
      running!==undefined||!publication.pauses.includes('menu'))||
    (base===publication.sequence)!==(checkpoint!==undefined)||
    ticket!==undefined&&!validAuthorityDispatchTicket(ticket)||
    checkpoint!==undefined&&(!snapshotPresent&&!(running&&allowLiveSnapshot&&descriptor===undefined)||
     !checkpoint?.nativeAuthorityCheckpoint||typeof checkpoint.nativeAuthorityCheckpoint!=='object'||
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
