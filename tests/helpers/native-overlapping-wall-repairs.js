import {nativeIdleCycleGameFixture} from './native-idle-cycle-game.js';
import {createPlant} from '../../src/simulation/crops.js';
import {rational} from '../../src/simulation/money.js';

export function overlappingRepairsState(){
 const fixture=nativeIdleCycleGameFixture({mode:'rest',remaining:50,peer:false});
 try{
  const state=structuredClone(fixture.state),[worker]=state.workers;
  const first=state.structures.find(item=>item.kind==='wall'&&item.status==='intact'&&!item.gate&&item.material==='zarzas');
  const second={...structuredClone(first),id:'structure-900013'};
  const ruined={hp:0,status:'ruined',collapseRemaining:0,yaw:0};
  Object.assign(first,fixture.point(1,4),ruined);
  Object.assign(second,fixture.point(1,-4),ruined);
  state.nextId=1000000;
  state.structures.push(second);
  state.ledger.balance=rational(100000);
  Object.assign(worker,fixture.point(-6,4));
  const peer={...structuredClone(worker),...fixture.point(-6,-4),id:'worker-900012'};
  peer.idleState.anchorId='farm-plant-900099';
  state.workers.push(peer);
  const anchor=state.plants.find(plant=>plant.id==='plant-900098');
  Object.assign(anchor,{x:worker.x,z:worker.z});
  const peerAnchor=createPlant('plant-900099','mijo',peer.x,peer.z,peer.centerId);
  for(const slot of [...anchor.water,...peerAnchor.water])slot.status='manual';
  state.plants.push(peerAnchor);
  return {state,wallIds:[first.id,second.id],chunkKeys:Array.from({length:12},(_,i)=>[i%4-1,Math.floor(i/4)-1].join(','))};
 }finally{fixture.close();}
}
