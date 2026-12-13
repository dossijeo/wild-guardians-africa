import {evaluateRemoteClock} from './remote-presentation-clock.js';

function reject(code,message){const error=new Error(message);error.code=code;throw error;}

// Guard the time actually submitted, not the producer's earlier clock sample.
// Propose before changing a GPU generation; consume only after its submission
// succeeds. It never changes a lease; an explicit, certified mutation minimum
// may advance within its resource ceiling, but cannot invent wider coverage.
export function createRemoteFrameTimeGuard(){
 let revision=0,generation=0,elapsed=null,epoch=null,sequence=null,observedSource=null;
 const proposals=new WeakMap();
 const status=()=>({revision,generation,elapsed,epoch,sequence});
 return {
  propose({generation:nextGeneration,lease=null,absoluteNow,minimum=null,observed=false}={}){
   if(!Number.isSafeInteger(nextGeneration)||nextGeneration<1||!Number.isFinite(absoluteNow))throw TypeError('Invalid remote frame time proposal');
   if(nextGeneration<generation)reject('remote-frame-generation-regression','Remote frame generation precedes the presented generation');
   let nextElapsed=null,nextEpoch=epoch,nextSequence=sequence;
    if(minimum!==null&&(!Number.isFinite(minimum)||minimum<0))throw TypeError('Invalid remote frame minimum');
    if(observed&&!lease)reject('remote-clock-lease-missing','Missing observation');
    if(lease===null){
     if(minimum!==null)reject('remote-clock-lease-missing','A causal mutation boundary requires a clock lease');
    if(elapsed!==null)reject('remote-clock-lease-missing','A timed presentation cannot be replaced without a clock lease');
   }else{
     nextElapsed=evaluateRemoteClock(lease,absoluteNow);
     if(elapsed!==null&&observed!==(observedSource!==null))
      reject('remote-clock-mode-mismatch','Cannot switch between observed and causal clocks');
     if(observed&&(minimum!==null||lease.sequence===undefined))
      reject('remote-clock-invalid-observation','An observation requires a serial and cannot authorize a mutation');
     if(minimum!==null){
      if(minimum>lease.safeUntil)reject('remote-clock-resource-expired','Prepared resources do not cover the causal mutation boundary');
      nextElapsed=Math.max(nextElapsed,minimum);
     }
    nextEpoch=lease.epoch;
    if(epoch!==null&&nextEpoch!==epoch)reject('remote-clock-epoch-mismatch','A new clock epoch requires a new presentation session');
    if(lease.sequence!==undefined){
     if(!Number.isSafeInteger(lease.sequence)||lease.sequence<0)throw TypeError('Invalid remote clock sequence');
     nextSequence=lease.sequence;
     if(sequence!==null&&nextSequence<sequence)reject('remote-clock-sequence-regression','Remote clock sequence precedes the presented sequence');
    }
    // A replay estimates time, not simulation progress. A newer observation
    // can correct an overshoot, including a pause received after its cut.
    if(observedSource!==null&&(lease.elapsed<observedSource||nextSequence===sequence&&lease.elapsed!==observedSource))
     reject('remote-clock-source-regression','Invalid observation time');
    const correction=observed&&nextSequence>sequence&&nextGeneration>generation;
    if(elapsed!==null&&nextElapsed<elapsed&&!correction)reject('remote-frame-time-regression',`Remote frame would rewind presented time from ${elapsed} to ${nextElapsed}`);
   }
   const ticket=Object.freeze({generation:nextGeneration,elapsed:nextElapsed,absoluteNow});
   proposals.set(ticket,{revision,generation:nextGeneration,elapsed:nextElapsed,epoch:nextEpoch,sequence:nextSequence,observedSource:observed?lease.elapsed:null});
   return ticket;
  },
  consume(ticket){
   const proposal=proposals.get(ticket);
   if(!proposal||proposal.revision!==revision)reject('remote-frame-time-proposal-stale','Remote frame time proposal is stale or was already consumed');
   proposals.delete(ticket);
   generation=proposal.generation;elapsed=proposal.elapsed;epoch=proposal.epoch;sequence=proposal.sequence;observedSource=proposal.observedSource;revision++;
   return status();
  },
  status,
 };
}
