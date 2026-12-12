import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {deserialize} from '../../src/persistence/snapshots.js';
import {prepareSavedWorkerCheckpoint} from '../../src/simulation/repair-saved-village.js';
import {publishShelteredCenterStrikeStartup,shelteredCenterStrikeStartup} from '../../src/app/webgpu-native-startup.js';
import {nativeProductionAuthority} from '../../tests/helpers/native-production-authority.js';
const file=new URL('../../tests/fixtures/desierto709-two-gates-last-strike.json.gz',import.meta.url);
const opening=Number(process.argv[2]??0);
assert([0,1].includes(opening));
const wasm=new WebAssembly.Module(readFileSync(new URL('../../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
const catalog=JSON.parse(readFileSync(new URL('../../public/content/villages.json',import.meta.url)));
const {initial}=prepareSavedWorkerCheckpoint(gunzipSync(readFileSync(file)).toString(),catalog,{module:wasm,normalizeForStart:true});
const state=deserialize(initial.snapshot),cut=shelteredCenterStrikeStartup(state),peer=state.structures.find(s=>s.id==='structure-10');
peer.gateOpen=opening;
const base=state.workerNativeAuthorityCheckpoint;
assert(state.structures.indexOf(peer)<state.structures.findIndex(wall=>wall.id==='structure-5'));
const peerOwner=base.wallOwners.find(owner=>owner.entityId===peer.id);
const peerProxies=base.spatialState.barriers.filter(proxy=>peerOwner.ids.includes(proxy.id));
assert.equal(cut?.purpose,'gate');
assert.equal(state.raid.animals[0].hitsRemaining,1);
state.pauses.push('loading-reveal');
const game=await nativeProductionAuthority(state,{...initial,emptyBeastPhysics:true});
try{
 const first=await publishShelteredCenterStrikeStartup({cut,isCurrent:()=>true,
   runtime:{async submit(command){const result=await game.command(command);await game.present();return result;}},
   client:{async inspect(){await game.present();return {drawExecution:{consumer:game.host.inspect()}};}}});
 assert.equal(first.animal.nativeAnimalCrop.bodyId,1);
 await game.command({kind:'resume',reason:'loading-reveal'});
 let remaining,latest;
 const events=[];
 let ruinFrame;
 for(let i=0;i<3200;i++){
   const step=await game.command({kind:'advance',seconds:remaining??.025,steps:1,nightFastForward:false});
   remaining=step.centerMotionPublication?.remainingSeconds||undefined;
   events.push(...step.events);
   await game.present();
   latest=JSON.parse(step.snapshot);
   assert.deepEqual(latest.structures.find(s=>s.id===peer.id),peer);
   if(step.events.some(row=>row.type==='StructureRuined')){
    const record=game.records.find(row=>row.kind==='barrier-addition');
    await record.packet.presented;
    ruinFrame=game.host.inspect().nativeRouteFrame;
   }
   if(!latest.raid)break;
 }
 assert.equal(latest.raid,null);
 const relevant=events.filter(row=>['StructureHit','StructureRuined','AnimalLogicalHit','RaidEnded'].includes(row.type));
 assert.deepEqual(relevant.map(row=>[row.type,row.targetId]),[['StructureHit','structure-5'],['AnimalLogicalHit','structure-5'],
   ['StructureRuined','structure-5'],['RaidEnded',undefined]]);
 const record=game.records.find(row=>row.kind==='barrier-addition');
 assert(record?.committed);
 const proof=record.resources.nativeBarrierAddition;
 assert.equal(proof.version,11);
 assert.deepEqual(proof.removal.nativeIds,[1,2,3]);
 assert.equal(proof.retreat.reference.bodyId,1);
 assert.equal(ruinFrame.clockElapsed,proof.collapse.end);
 assert.equal(ruinFrame.bindings.find(row=>row.nativeAnimalCrop?.purpose==='retreat').nativeAnimalCrop.bodyId,1);
 const checkpoint=await game.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
 assert.deepEqual(checkpoint.nativeAuthorityCheckpoint.wallOwners,[peerOwner]);
 assert.deepEqual(checkpoint.nativeAuthorityCheckpoint.spatialState.barriers,peerProxies);
 assert.deepEqual([...game.errors,...game.faults],[]);
 console.log(JSON.stringify({first,peer,proof,relevant,ruinFrame,peerOwner,peerProxies},null,2));
}catch(error){
 console.error({faults:game.faults,errors:game.errors,outline:game.records.map(r=>[r.kind,r.committed,r.aborted])},error);
 throw error;
}finally{await game.close();}
