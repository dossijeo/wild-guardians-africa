import {deserialize,serialize} from '../persistence/snapshots.js';
import {foundVillage,observeGameEvents,previewVillage} from './game.js';
import {createSpatialGameSession} from '../world/wild-engine/spatial-game-session.js';
import {createSpatialNavigationMovement,SpatialChunkUnavailable} from '../world/wild-engine/spatial-navigation-movement.js';
import {operational} from './rules.js';
import {deserializeConfirmedState} from './confirmed-live-state.js';

// A failed isolated attempt may have changed its temporary world.
// Every retry starts with the same published Game state and the larger local window.
function withVillageResidency(module,snapshot,chunkKeys,command,{bounds=null,maxAdded=64,nativeBootstrap=null}={},readState,inspect){
 if(!(module instanceof WebAssembly.Module)||typeof snapshot!=='string'||!Array.isArray(chunkKeys)||!command||!Number.isSafeInteger(maxAdded)||maxAdded<0)throw TypeError('Invalid isolated village preparation');
 const keys=new Set(chunkKeys),initialSize=keys.size,added=[];
 for(;;){
  const state=readState(snapshot),loaded=new Map(),session=createSpatialGameSession(module,state,{nativeBootstrap,
   loaded:()=>loaded,onData:data=>loaded.set(`${data.cx},${data.cz}`,data)});
  try{
   for(const key of keys){
    if(typeof key!=='string'||!/^(-?\d+),(-?\d+)$/.test(key))throw TypeError('Invalid chunk key');
    const [cx,cz]=key.split(',').map(Number);
    if(!Number.isSafeInteger(cx)||!Number.isSafeInteger(cz)||cx<-2147483648||cx>2147483647||
       cz<-2147483648||cz>2147483647||`${cx},${cz}`!==key)throw TypeError('Invalid chunk coordinates');
    if(session.core.selectChunk(cx,cz)<0&&session.core.addChunk(cx,cz)<0)throw Error('Could not add isolated chunk '+key);
    session.stream.onData(session.core.chunkPayload());
   }
   const nav=createSpatialNavigationMovement(session,state);if(bounds!==null)nav.setActiveBounds(bounds);
   return inspect(state,nav,added,keys,session);
  }catch(error){
   if(!(error instanceof SpatialChunkUnavailable)||!Array.isArray(error.missing)||!error.missing.length)throw error;
   let progress=false;for(const {cx,cz} of error.missing){if(!Number.isInteger(cx)||!Number.isInteger(cz)||cx<-2147483648||cx>2147483647||cz<-2147483648||cz>2147483647)throw error;const key=`${cx},${cz}`;if(!keys.has(key)){keys.add(key);added.push(key);progress=true;}}
   if(!progress||keys.size-initialSize>maxAdded)throw error;
  }finally{session.dispose();}
 }
}

export function previewVillageIsolated(module,snapshot,chunkKeys,command,options){
 return withVillageResidency(module,snapshot,chunkKeys,command,options,deserializeConfirmedState,(state,nav)=>
  previewVillage(state,command.culture,command.x,command.z,command.payload,nav));
}

export function prepareVillageIsolated(module,snapshot,chunkKeys,command,options){
 return withVillageResidency(module,snapshot,chunkKeys,command,options,deserialize,(state,nav,added,keys,session)=>{
  const before=options?.nativeFoundation?session.core.snapshot():null,suppressionStart=state.suppressed.length;
  const events=[],stopEvents=observeGameEvents(state,event=>events.push(structuredClone(event)));
  try{
   const value=foundVillage(state,command.id,command.culture,command.x,command.z,command.payload,nav);
   const topology=value&&before?foundationTopology(before,session.core.snapshot(),state.villages.at(-1),state.suppressed.slice(suppressionStart)):null;
   return {value,snapshot:serialize(state),events,addedChunks:added,requiredChunks:[...keys].sort(),source:snapshot,
    ...(topology?{topology}:{}),
    command:structuredClone(command),preparedCenters:state.structures.filter(operational).map(c=>
     ({id:c.id,villageId:c.villageId??null,culture:c.culture??null}))};
  }finally{stopEvents();}
 });
}

function foundationTopology(before,after,entity,suppressed){
 const sites=after.settlements.slice(before.settlements.length),polygons=after.polygons.slice(before.polygons.length),
  solids=entity.buildings.filter(building=>building.kind!=='Zona común');
 if(!sites.length||polygons.length!==solids.length||!polygons.length||
    JSON.stringify(after.settlements.slice(0,before.settlements.length))!==JSON.stringify(before.settlements)||
    JSON.stringify(after.barriers)!==JSON.stringify(before.barriers)||after.nextBarrierId!==before.nextBarrierId||
    JSON.stringify(after.polygons.slice(0,before.polygons.length))!==JSON.stringify(before.polygons)||
    after.nextPolygonId!==before.nextPolygonId+polygons.length||
    polygons.some((row,i)=>row.id!==before.nextPolygonId+i||row.passMask!==0||row.points.length!==solids[i].footprint.length||
      row.points.some(({x,z},n)=>x!==Math.fround(solids[i].footprint[n].x)||z!==Math.fround(solids[i].footprint[n].z))))
  throw Error('Isolated village changed unrelated native topology');
 const added=new Set(suppressed),expected=new Set(before.removedProps.map(({group,gx,gz})=>`spatial:${group}:${gx}:${gz}`));
 if(added.size!==suppressed.length||suppressed.some(id=>expected.has(id))||after.removedProps.length!==expected.size+added.size||
    after.removedProps.some(({group,gx,gz})=>{const id=`spatial:${group}:${gx}:${gz}`;return !expected.has(id)&&!added.has(id);}))
  throw Error('Isolated village suppression differs from its paid props');
 return {entity,sites,polygons,after,suppressed};
}

export function applyVillageIsolatedPlan(state,nav,plan,{residentChunks,acquiredTopology=false}={}){
 const id=plan?.command?.id;if(typeof id!=='string'||!id)throw TypeError('Invalid village command');
 // Match commit(): a repeated command is a no-op even when its original
 // preparation has become stale or its former regions are no longer resident.
 if(state.commandIds.includes(id)||Object.hasOwn(state.ledger.entries,id))return false;
 if(!plan||typeof plan.source!=='string'||typeof plan.snapshot!=='string'||!plan.command||!Array.isArray(plan.preparedCenters)||!Array.isArray(plan.requiredChunks)||!Array.isArray(residentChunks)||new Set(residentChunks).size!==residentChunks.length||JSON.stringify([...residentChunks].sort())!==JSON.stringify(plan.requiredChunks)||serialize(state)!==plan.source)throw Error('Stale village preparation');
 const committed=deserialize(plan.snapshot),expected=committed.structures.filter(operational).map(c=>({id:c.id,villageId:c.villageId??null,culture:c.culture??null}));
 if(JSON.stringify(expected)!==JSON.stringify(plan.preparedCenters))throw Error('Invalid village preparation');
 const c=plan.command;
 let preparedSite=null;
 if(acquiredTopology){
  const entity=committed.villages.at(-1),suppress=committed.suppressed.slice(state.suppressed.length);
  if(!plan.topology||committed.villages.length!==state.villages.length+1||entity.id!==`village-${state.nextId}`||
     entity.culture!==c.culture||JSON.stringify(entity)!==JSON.stringify(plan.topology.entity)||
     JSON.stringify(suppress)!==JSON.stringify(plan.topology.suppressed))throw Error('Acquired village differs from its prepared purchase');
  preparedSite={...entity,suppress};
 }
 return foundVillage(state,c.id,c.culture,c.x,c.z,c.payload,nav,{preparedCenters:plan.preparedCenters,preparedSite});
}
