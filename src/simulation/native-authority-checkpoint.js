import {validateSpatialWallOwners} from '../world/wild-engine/spatial-wall-mirror.js';
import {validateSpatialShieldOwners} from '../world/wild-engine/spatial-shield-mirror.js';
import {validateSpatialPolygonOwners} from '../world/wild-engine/spatial-polygon-owners.js';
import {validateSpatialState} from '../world/wild-engine/spatial-state.js';
import {validateRaidWaitBindings} from './raid-wait-handoff.js';
import {deserialize} from '../persistence/snapshots.js';
import {deserializeConfirmedState} from './confirmed-live-state.js';
import {copyNativeEncounterCheckpoint,nativeEncounterCheckpointActors} from './native-encounter-checkpoint.js';
import {copyClosingGateCut,copyRefugeReturnCheckpoint,nativeDesertRefugeLayout,sameCheckpointGateOpenings,validateRefugeReturnState} from '../world/native-refuge-return.js';
import {declareShiftReturns} from './raids.js';
import {copyNativeRaidFlightCheckpoint,nativeRaidFlightCheckpointActors} from './native-raid-flight-checkpoint.js';
import {validateNativeCropWaveCheckpoint} from './native-crop-wave-checkpoint.js';
import {nativeDesertShelteredCenterRaid} from './raids.js';
import {copyNativeCivilFarmGateCheckpoint,validateNativeCivilFarmGateCheckpoint} from './native-civil-farm-gate-checkpoint.js';
import {copyNativeCivilFarmReturnCheckpoint,validateNativeCivilFarmReturnCheckpoint} from './native-civil-farm-return-checkpoint.js';
import {copyExpiredShieldStrike,validateExpiredShieldStrike} from './expired-shield-strike-checkpoint.js';

function copyNightGateClosing(value){
 const {version,at,gates,motors,animalId,spawnId}=value??{};
 if(version!==1||typeof animalId!=='string'||!/^animal-[1-9]\d*$/.test(animalId)||
    typeof spawnId!=='string'||!/^event-[1-9]\d*$/.test(spawnId))
  throw Error('Invalid night gate closing owner');
 const closing=copyClosingGateCut(gates,at,motors);
 return Object.freeze({version,at,animalId,spawnId,gates:Object.freeze(gates.map(({id,opening})=>Object.freeze({id,opening}))),motors:closing});
}

export function validateNightGateClosing(state,value){
 const cut=copyNightGateClosing(value),animal=state.raid?.animals[0],layout=nativeDesertRefugeLayout(state);
 const spawn=state.events.findLast(event=>event.type==='RaidSpawned'&&event.raidFacts?.id===state.raid?.id);
 if(!layout||!sameCheckpointGateOpenings(layout.gates,cut)||cut.at!==state.elapsed||
    !nativeDesertShelteredCenterRaid(state,animal)||!['entering','walking'].includes(animal.status)||
    animal.id!==cut.animalId||animal.targetId!==state.structures[0].id||!animal.path?.length||
    spawn?.id!==cut.spawnId||spawn.simulationTime>cut.at||spawn.raidFacts.day!==state.day||
    spawn.raidFacts.actors?.some(actor=>actor.id===animal.id&&actor.species===animal.species)!==true||
    state.events.some(event=>event.type==='RaidEnded'&&event.simulationTime>=spawn.simulationTime))
  throw Error('Night gate closing differs from the saved raid');
 return cut;
}

// The Worker reconstructs authorized Game topology before restoring saved proxy
// identities. Its final verification still requires every native field and ID.
export function validateNativeAuthorityCheckpoint(checkpoint){
 if(!checkpoint||![1,2,3,4].includes(checkpoint.version)||!Array.isArray(checkpoint.chunkKeys)||checkpoint.chunkKeys.length>100000||new Set(checkpoint.chunkKeys).size!==checkpoint.chunkKeys.length)throw TypeError('Invalid native authority checkpoint');
 for(const key of checkpoint.chunkKeys){if(typeof key!=='string'||!/^(-?\d+),(-?\d+)$/.test(key))throw TypeError('Invalid native chunk key');const coords=key.split(',').map(Number);if(coords.some(n=>!Number.isInteger(n)||n< -2147483648||n>2147483647)||coords.join(',')!==key)throw TypeError('Invalid native chunk coordinates');}
 validateSpatialState(checkpoint.spatialState);
 if(checkpoint.version>=2)validateSpatialWallOwners(checkpoint.wallOwners,checkpoint.spatialState);
 if(checkpoint.version===3)validateSpatialShieldOwners(checkpoint.shieldOwners,checkpoint.spatialState);
 if(checkpoint.version===4)validateSpatialPolygonOwners(checkpoint.polygonOwners,checkpoint.spatialState);
 if(checkpoint.workerLifecycle!==undefined&&(checkpoint.version<3||checkpoint.workerLifecycle!==1))
  throw TypeError('Invalid native worker lifecycle checkpoint');
 if(checkpoint.encounter!==undefined){
  if(checkpoint.version<3)throw Error('Native encounter requires checkpoint version 3 or later');
  copyNativeEncounterCheckpoint(checkpoint.encounter);
 }
 if(checkpoint.refugeReturn!==undefined){
  if(checkpoint.version<3||checkpoint.workerLifecycle!==1||checkpoint.encounter!==undefined)
   throw Error('Native refuge return requires its own worker lifecycle checkpoint');
  copyRefugeReturnCheckpoint(checkpoint.refugeReturn);
 }
 if(checkpoint.shiftReturns!==undefined&&(checkpoint.shiftReturns?.version!==1||checkpoint.workerLifecycle!==1||['raidFlight','refugeReturn','encounter','nightGateClosing','civilFarmGate','civilFarmReturn','expiredShieldStrike'].some(k=>checkpoint[k]!==undefined)))throw Error('Invalid shift checkpoint');
 if(checkpoint.raidFlight!==undefined){
  if(checkpoint.version<3||checkpoint.workerLifecycle!==1||checkpoint.encounter!==undefined||checkpoint.refugeReturn!==undefined)
   throw Error('Native raid flight requires its own worker lifecycle checkpoint');
  copyNativeRaidFlightCheckpoint(checkpoint.raidFlight);
 }
 if(checkpoint.cropWave!==undefined){
  if(checkpoint.version<3||checkpoint.workerLifecycle!==1||checkpoint.encounter!==undefined||
     checkpoint.refugeReturn!==undefined||checkpoint.raidFlight!==undefined)
   throw Error('Native crop wave has another checkpoint owner');
  validateNativeCropWaveCheckpoint(checkpoint.cropWave);
 }
 if(checkpoint.nightGateClosing!==undefined){
  if(checkpoint.version<3||checkpoint.workerLifecycle!==1||
     ['encounter','refugeReturn','raidFlight','cropWave'].some(key=>checkpoint[key]!==undefined))
   throw Error('Night gate closing has another checkpoint owner');
  copyNightGateClosing(checkpoint.nightGateClosing);
 }
 if(checkpoint.civilFarmGate!==undefined){
  if(checkpoint.workerLifecycle!==1||
     ['encounter','refugeReturn','raidFlight','cropWave','nightGateClosing'].some(key=>checkpoint[key]!==undefined))
   throw Error('Civil Farm gate has another checkpoint owner');
  copyNativeCivilFarmGateCheckpoint(checkpoint.civilFarmGate);
 }
 if(checkpoint.civilFarmReturn!==undefined){
  if(checkpoint.workerLifecycle!==1||
     ['encounter','refugeReturn','raidFlight','cropWave','nightGateClosing','civilFarmGate','expiredShieldStrike'].some(key=>checkpoint[key]!==undefined))
   throw Error('Civil Farm return has another checkpoint owner');
  copyNativeCivilFarmReturnCheckpoint(checkpoint.civilFarmReturn);
 }
 if(checkpoint.expiredShieldStrike!==undefined){
  if(checkpoint.workerLifecycle!==1||['encounter','refugeReturn','raidFlight','cropWave','nightGateClosing','civilFarmGate']
     .some(key=>checkpoint[key]!==undefined))throw Error('Expired Shield strike has another checkpoint owner');
  copyExpiredShieldStrike(checkpoint.expiredShieldStrike,checkpoint.spatialState);
 }
 const v=checkpoint.navigationView;
 if(v!==null&&(!v||!Array.isArray(v.bounds)||v.bounds.length!==4||!v.bounds.every(Number.isFinite)||![v.eye?.x,v.eye?.z,v.target?.x,v.target?.z].every(Number.isFinite)))throw TypeError('Invalid native navigation view');
 return checkpoint;
}

// Restorable only from an explicitly captured checkpoint; old saves deliberately
// use the existing scene path. Do not silently invent native residency or view.
// Home uses the worker roster. A fallen animal belongs to the raid and
// resumes on the ground, independently of those returning workers.
export function validateRaidPrograms(state,checkpoint,physical,disk=false){
 const wave=checkpoint?.cropWave;
 const shifts=checkpoint?.shiftReturns?declareShiftReturns(state,checkpoint.shiftReturns,{disk}):[];
 if(wave){
  if(!!physical!==wave.actors.some(a=>a.mode==='grounded'))throw Error('Unmatched saved Guardian impact');
  validateNativeCropWaveCheckpoint(wave,state);
 }else if(physical&&shifts.length)throw Error('Missing raid for saved Guardian impact');
 return shifts;
}

export function savedNativeAuthorityOptions(snapshot){
 const raw=JSON.parse(snapshot),state=raw.workerPhysicsCheckpoint?deserializeConfirmedState(snapshot):deserialize(snapshot),checkpoint=validateNativeAuthorityCheckpoint(state.workerNativeAuthorityCheckpoint);
 validateRaidWaitBindings(state,state.workerRaidWaitBindings);
 validateRaidPrograms(state,checkpoint,raw.workerPhysicsCheckpoint,true);
 if(checkpoint.encounter!==undefined)nativeEncounterCheckpointActors(state,checkpoint.encounter);
 if(checkpoint.refugeReturn!==undefined)validateRefugeReturnState(state,checkpoint.refugeReturn);
 if(checkpoint.raidFlight!==undefined)nativeRaidFlightCheckpointActors(state,checkpoint.raidFlight);
 if(checkpoint.nightGateClosing!==undefined){
  if(raw.workerPhysicsCheckpoint)throw Error('Night gate closing does not restore beast physics');
  validateNightGateClosing(state,checkpoint.nightGateClosing);
 }
 if(checkpoint.civilFarmGate!==undefined){
  if(raw.workerPhysicsCheckpoint)throw Error('Civil Farm gate does not restore beast physics');
  validateNativeCivilFarmGateCheckpoint(state,checkpoint.civilFarmGate);
 }
 if(checkpoint.civilFarmReturn!==undefined){
  if(raw.workerPhysicsCheckpoint)throw Error('Civil Farm return does not restore beast physics');
  validateNativeCivilFarmReturnCheckpoint(state,checkpoint.civilFarmReturn);
 }
 if(checkpoint.expiredShieldStrike!==undefined){
  if(raw.workerPhysicsCheckpoint)throw Error('Expired Shield strike does not restore beast physics');
  validateExpiredShieldStrike(state,checkpoint.expiredShieldStrike,checkpoint.spatialState);
 }
 const nativeBootstrap={version:checkpoint.version,chunkKeys:[...checkpoint.chunkKeys],spatialState:structuredClone(checkpoint.spatialState)};
 if(checkpoint.version>=2)nativeBootstrap.wallOwners=structuredClone(checkpoint.wallOwners);
 if(checkpoint.version===3)nativeBootstrap.shieldOwners=structuredClone(checkpoint.shieldOwners);
 if(checkpoint.version===4)nativeBootstrap.polygonOwners=structuredClone(checkpoint.polygonOwners);
 return {snapshot,chunkKeys:[...checkpoint.chunkKeys],raidWaitBindings:structuredClone(state.workerRaidWaitBindings),navigationView:structuredClone(checkpoint.navigationView),...(checkpoint.workerLifecycle===1||checkpoint.encounter?{nativeWorkerLifecycle:true}:{}),nativeBootstrap};
}
