import {deserialize,validateSnapshot} from './snapshots.js';
import {confirmedStateSaveAvailable,deserializeConfirmedState} from '../simulation/confirmed-live-state.js';
import {declareShiftReturns} from '../simulation/raids.js';
import {validateNativeAuthorityCheckpoint,validateNightGateClosing} from '../simulation/native-authority-checkpoint.js';
import {validateRaidWaitBindings} from '../simulation/raid-wait-handoff.js';
import {nativeEncounterCheckpointActors} from '../simulation/native-encounter-checkpoint.js';
import {validateRefugeReturnState} from '../world/native-refuge-return.js';
import {nativeRaidFlightCheckpointActors} from '../simulation/native-raid-flight-checkpoint.js';
import {validateNativeCropWaveCheckpoint} from '../simulation/native-crop-wave-checkpoint.js';
import {validateNativeCivilFarmGateCheckpoint} from '../simulation/native-civil-farm-gate-checkpoint.js';
import {validateNativeCivilFarmReturnCheckpoint} from '../simulation/native-civil-farm-return-checkpoint.js';
import {validateExpiredShieldStrike} from '../simulation/expired-shield-strike-checkpoint.js';

// This runs next to the storage transaction when an IndexedDB Worker owns
// persistence. It is also used by the compatibility path on the main thread.
export function prepareWorkerCheckpoint(result,{slotId,policy,savedAt}){
 if(!result||!Number.isSafeInteger(result.sequence)||result.sequence<0||typeof result.saveAvailable!=='boolean'||typeof result.snapshot!=='string')throw TypeError('Invalid worker checkpoint');
 const physical=!result.saveAvailable&&policy.physics&&typeof result.physicsCheckpoint==='string'?result.physicsCheckpoint:null;
 if(!result.saveAvailable&&!physical)return {saved:false,reason:'physics-active',sequence:result.sequence};
 if(!policy.nativeAuthority&&result.nativeAuthorityCheckpoint?.shiftReturns!==undefined)
  throw Error('Shift returns require a native checkpoint policy');
 if(!policy.nativeAuthority&&result.nativeAuthorityCheckpoint?.cropWave!==undefined)
  throw Error('Native crop wave requires a native checkpoint policy');
 if(!policy.nativeAuthority&&result.nativeAuthorityCheckpoint?.nightGateClosing!==undefined)
  throw Error('Night gate closing requires a native checkpoint policy');
 if(!policy.nativeAuthority&&result.nativeAuthorityCheckpoint?.civilFarmGate!==undefined)
  throw Error('Civil Farm gate requires a native checkpoint policy');
 if(!policy.nativeAuthority&&result.nativeAuthorityCheckpoint?.civilFarmReturn!==undefined)
  throw Error('Civil Farm return requires a native checkpoint policy');
 if(!policy.nativeAuthority&&result.nativeAuthorityCheckpoint?.expiredShieldStrike!==undefined)
  throw Error('Expired Shield strike requires a native checkpoint policy');
 const checkpoint=policy.nativeAuthority?validateNativeAuthorityCheckpoint(result.nativeAuthorityCheckpoint):null;
 const encounterHome=!!(checkpoint?.encounter?.home||checkpoint?.encounter?.homeProgram);
 const flight=checkpoint?.raidFlight;
 const state=physical||encounterHome||flight||checkpoint?.shiftReturns?deserializeConfirmedState(result.snapshot):deserialize(result.snapshot);
 if(state.slotId!==slotId)throw Error('Worker checkpoint slot mismatch');
 if(checkpoint?.civilFarmGate!==undefined){
  if(physical)throw Error('Civil Farm gate cannot store beast physics');
  validateNativeCivilFarmGateCheckpoint(state,checkpoint.civilFarmGate);
 }
 if(checkpoint?.civilFarmReturn!==undefined){
  if(physical)throw Error('Civil Farm return cannot store beast physics');
  validateNativeCivilFarmReturnCheckpoint(state,checkpoint.civilFarmReturn);
 }
 if(checkpoint?.expiredShieldStrike!==undefined){
  if(physical)throw Error('Expired Shield strike does not store beast physics');
  validateExpiredShieldStrike(state,checkpoint.expiredShieldStrike,checkpoint.spatialState);
 }
 if(encounterHome){
  const worker=state.workers[0];
  if(worker?.nativeRouteAdmission!=='native-home')throw Error('Saved encounter Home has no acquired source');
  delete worker.nativeRouteAdmission;
  validateSnapshot(state);
 }
 if(checkpoint?.encounter)nativeEncounterCheckpointActors(state,checkpoint.encounter);
 if(checkpoint?.refugeReturn)validateRefugeReturnState(state,checkpoint.refugeReturn);
 if(checkpoint?.nightGateClosing){
  if(physical)throw Error('Night gate closing does not persist beast physics');
  validateNightGateClosing(state,checkpoint.nightGateClosing);
 }
 if(physical&&checkpoint?.shiftReturns)throw Error('Shift returns cannot store beast physics');
 const shifts=checkpoint?.shiftReturns?declareShiftReturns(state,checkpoint.shiftReturns):[];
 if(checkpoint?.cropWave){
  if(!!physical!==checkpoint.cropWave.actors.some(a=>a.mode==='grounded'))throw Error('Unmatched saved Guardian impact');
  validateNativeCropWaveCheckpoint(checkpoint.cropWave,state);
 }
 for(const w of shifts)delete w.nativeRouteAdmission;
 if(shifts.length)validateSnapshot(state);
 if(flight){
  const {worker}=nativeRaidFlightCheckpointActors(state,flight);
  const admission=flight.farmStop?'pending-farm-flight-stop':flight.homePending?'pending-raid-flight-resources':'native-home';
  if(worker.nativeRouteAdmission!==admission)throw Error('Saved raid flight differs from its declared stage');
  delete worker.nativeRouteAdmission;
  if(flight.farmStop)delete worker.nativeFarmFlightSample;
  validateSnapshot(state);
 }
 if(physical){if(state.pauses.includes('campaign-cinematic'))return {saved:false,reason:'physics-active',sequence:result.sequence};state.workerPhysicsCheckpoint=physical;}
 else if(!confirmedStateSaveAvailable(state))throw Error('Worker checkpoint is not restorable');
 validateRaidWaitBindings(state,result.raidWaitBindings);
 state.workerRaidWaitBindings=structuredClone(result.raidWaitBindings);
 if(checkpoint)state.workerNativeAuthorityCheckpoint=structuredClone(checkpoint);
 state.savedAt=savedAt;return {saved:true,sequence:result.sequence,elapsed:state.elapsed,state};
}
