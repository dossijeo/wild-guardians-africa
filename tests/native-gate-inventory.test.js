import test from 'node:test';
import assert from 'node:assert/strict';
import {copyNativeCivilFarmGateCheckpoint} from '../src/simulation/native-civil-farm-gate-checkpoint.js';
import {copyNativeRaidFlightCheckpoint} from '../src/simulation/native-raid-flight-checkpoint.js';
import {copyRefugeReturnCheckpoint,sameCheckpointGateOpenings} from '../src/world/native-refuge-return.js';

const pose={x:1,z:2,yaw:0,runPhase:0,walkPhase:0,carryPhase:0,runRemaining:1};
const common={actorId:1,animalId:2,contractDay:1,personId:'person-1',centerId:'structure-3',villageId:'village-1',spawnSequence:15};
const flight={...common,at:1,workerPose:pose,animalPose:{x:2,z:5,yaw:0,phase:0,targetId:'structure-3',reservation:'center:3:2'},
 homePath:[{x:1,z:2}],version:7,gateCollapse:{gateId:'structure-4',hitId:'event-20'}};
const farm={version:1,workerId:'worker-1',at:1,pose,program:{startTime:0,pose,motionFlags:0,endTime:3,waiting:false,
 motors:[{gateId:4,from:0,target:1,at:1,endsAt:2}]}};

for(const count of [2,3,7,1024,1025,2049])test('gate checkpoint inventory is independent of route width ('+count+')',()=>{
 const gates=Array.from({length:count},(_,i)=>({id:'structure-'+(4+i),opening:0}));
 const world=gates.map(row=>({id:row.id,gateOpen:row.opening}));
 for(const read of [
  rows=>copyRefugeReturnCheckpoint({...common,version:2,pose,gates:rows}),
  rows=>copyNativeCivilFarmGateCheckpoint({...farm,gates:rows}),
  rows=>copyNativeRaidFlightCheckpoint({...flight,gates:rows.map(row=>({...row,reservedByHome:false}))})
 ]){
  const copy=read(gates);
  assert(sameCheckpointGateOpenings(world,copy));
  assert(!sameCheckpointGateOpenings(world.slice(1),copy));
  assert.throws(()=>read([...gates,gates.at(-1)]));
  assert.throws(()=>read([...gates,{id:'structure-999999',opening:1.1}]));
 }
 const rest=gates.slice(1).map(row=>({...row,reservedByHome:false}));
 const ruined={...flight,gates:rest,gateCollapse:{...flight.gateCollapse,ruinId:'event-21'}};
 assert(sameCheckpointGateOpenings(world.slice(1),copyNativeRaidFlightCheckpoint(ruined)));
 assert.throws(()=>copyNativeRaidFlightCheckpoint({...ruined,gates:[...rest,{...gates[0],reservedByHome:false}]}));
});
