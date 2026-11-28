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
   for(const key of keys){if(typeof key!=='string'||!/^(-?\d+),(-?\d+)$/.test(key))throw TypeError('Invalid chunk key');const [cx,cz]=key.split(',').map(Number);if(!Number.isSafeInteger(cx)||!Number.isSafeInteger(cz)||cx<-2147483648||cx>2147483647||cz<-2147483648||cz>2147483647||`${cx},${cz}`!==key)throw TypeError('Invalid chunk coordinates');if(session.core.selectChunk(cx,cz)<0&&session.core.addChunk(cx,cz)<0)throw Error('Could not add isolated chunk '+key);loaded.set(key,{...session.core.chunkPayload(),terrainRevision:0});}
   const nav=createSpatialNavigationMovement(session,state);if(bounds!==null)nav.setActiveBounds(bounds);
   return inspect(state,nav,added,keys);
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
 return withVillageResidency(module,snapshot,chunkKeys,command,options,deserialize,(state,nav,added,keys)=>{
  const events=[],stopEvents=observeGameEvents(state,event=>events.push(structuredClone(event)));
  try{
   const value=foundVillage(state,command.id,command.culture,command.x,command.z,command.payload,nav);
   return {value,snapshot:serialize(state),events,addedChunks:added,requiredChunks:[...keys].sort(),source:snapshot,
    command:structuredClone(command),preparedCenters:state.structures.filter(operational).map(c=>
     ({id:c.id,villageId:c.villageId??null,culture:c.culture??null}))};
  }finally{stopEvents();}
 });
}

// Experimental: verifies the state boundary before using assignments from a
// successful isolated run. Native mutation itself is not yet transactional.
export function applyVillageIsolatedPlan(state,nav,plan,{residentChunks}={}){
 const id=plan?.command?.id;if(typeof id!=='string'||!id)throw TypeError('Invalid village command');
 // Match commit(): a repeated command is a no-op even when its original
 // preparation has become stale or its former regions are no longer resident.
 if(state.commandIds.includes(id)||Object.hasOwn(state.ledger.entries,id))return false;
 if(!plan||typeof plan.source!=='string'||typeof plan.snapshot!=='string'||!plan.command||!Array.isArray(plan.preparedCenters)||!Array.isArray(plan.requiredChunks)||!Array.isArray(residentChunks)||new Set(residentChunks).size!==residentChunks.length||JSON.stringify([...residentChunks].sort())!==JSON.stringify(plan.requiredChunks)||serialize(state)!==plan.source)throw Error('Stale village preparation');
 const expected=deserialize(plan.snapshot).structures.filter(operational).map(c=>({id:c.id,villageId:c.villageId??null,culture:c.culture??null}));
 if(JSON.stringify(expected)!==JSON.stringify(plan.preparedCenters))throw Error('Invalid village preparation');
 const c=plan.command;
 return foundVillage(state,c.id,c.culture,c.x,c.z,c.payload,nav,{preparedCenters:plan.preparedCenters});
}
