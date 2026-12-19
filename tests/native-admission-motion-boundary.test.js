import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {deserialize} from '../src/persistence/snapshots.js';
import {nativeIdleStrollGameSave} from './helpers/native-idle-stroll-restoration-game.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {validateConfirmedMotion} from '../src/rendering/confirmed-motion-validation.js';

for(const paused of [true,false])for(const first of ['advance','view'])test(`actual native admission is an atomic source boundary before ordinary motion observations resume (paused=${paused}, first=${first})`,async()=>{
 const state=nativeIdleStrollGameSave().state;state.pauses=paused?['native-admission-boundary']:[];const f=await nativeProductionAuthority(state,{attach:false,observeWorldMotion:true,compactViewAcks:true,compactPausedAcks:true});
 try{
  const before=f.command({kind:'snapshot'}),old=JSON.parse(before.snapshot);await f.authority.attachNativeIntentControl(f.controlPort,'production-control');await f.authority.attachNativeResourcePreparation(f.resourcePort,'production-resources');
  const end=Date.now()+8000;while(f.authority.nativeIntentProductionStatus().last?.status!=='committed'){if(f.faults.length)throw Error(f.faults.join('\n'));if(Date.now()>end)throw Error('Native admission did not complete');await f.present();}
  assert.equal(f.records[0].kind,'idle-stroll');
  const advance=()=>f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false,captureClockSegments:true}),view=()=>f.command({kind:'setNavigationView',view:{bounds:[-24,-24,24,24],eye:{x:0,z:0},target:{x:0,z:0}}}),publication=first==='advance'?advance():view();assert.equal(publication.unchanged,undefined);const current=JSON.parse(publication.snapshot);
  assert.equal(current.workers[0].nativeRouteAdmission,'native-idle-stroll');assert.equal(Object.hasOwn(publication,'worldMotionTrace'),false,'cannot certify an interval that started after an unpublished native admission');assert.equal(Object.hasOwn(publication,'motionTrace'),false);assert.equal(f.authority.nativeIntentProductionStatus().last.publicationSequence,before.sequence);if(first==='advance')assert(publication.clockSegments);assert.doesNotThrow(()=>validateConfirmedMotion(publication,current,old.elapsed,old));
  const next=advance(),after=JSON.parse(next.snapshot);assert(next.worldMotionTrace);assert.equal(Object.hasOwn(next,'nativeWorldResources'),false);assert.doesNotThrow(()=>validateConfirmedMotion(next,after,current.elapsed,current));assert.equal(paused?after.elapsed===old.elapsed:after.elapsed>old.elapsed,true);assert.deepEqual(f.faults,[]);
 }finally{await f.close();}
});

test('the first camera publication after a native strike GO delivers the acquiring Game state to HUD',async()=>{
  const file=new URL('./fixtures/raid-pressure-v3-saved-night6.json.gz',import.meta.url);
  const state=deserialize(gunzipSync(readFileSync(file)).toString());
  const chunkKeys=Array.from({length:25},(_,i)=>`${i%5},${Math.floor(i/5)-2}`);
  const view={bounds:[-72,-72,144,144],eye:{x:10,z:20},target:{x:-12,z:0}};
  let heldStrike,release,viewResult;
  const run=await nativeProductionAuthority(state,{chunkKeys,navigationView:view,nativeWorkerLifecycle:true,
    emptyBeastPhysics:true,drawCropCohort:true,compactViewAcks:true,
    onReady(record,options){
      if(!heldStrike&&record.kind==='animal-crop-strike'&&options.confirmCropMotion){
        heldStrike=record;
        return new Promise(resolve=>{release=resolve;});
      }
    },
    onCommit(record){
      if(record===heldStrike)viewResult=run.command({kind:'setNavigationView',view});
    }});
  const step={kind:'advance',seconds:.05,steps:2,nightFastForward:false};
  try{
    for(let i=0;i<1600&&!release;i++){
      const result=await withDraw(run,run.command(step));
      for(const key of result.residency.missing)run.command({kind:'addChunk',key});
      await run.present();
    }
    assert(heldStrike,'Expected a strike with an acquired peer');
    const before=run.snapshot();
    assert.equal(run.command({kind:'setNavigationView',view}).unchanged,true);
    release();
    await untilProduction(run,()=>viewResult!==undefined,{publish:false});
    const publication=await viewResult;
    assert.notEqual(publication.unchanged,true,'The camera ACK would hide the acquired strike from HUD');
    const after=JSON.parse(publication.snapshot);
    assert.equal(after.elapsed,before.elapsed);
    assert.equal(after.sequence,before.sequence+1);
    const attacker=after.raid.animals.find(animal=>animal.id==='animal-'+heldStrike.cropBinding.reference.actorId);
    assert.equal(attacker.attackId,'attack-'+heldStrike.cropBinding.attackId);
    assert.equal(attacker.status,'attacking');
    await withDraw(run,heldStrike.packet.presented);
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(run.errors,[]);
  }finally{release?.();await run.close();}
});

async function withDraw(run,value,options){
  if(!(value instanceof Promise))return value;
  let settled=false;
  void value.finally(()=>{settled=true;}).catch(()=>{});
  await untilProduction(run,()=>settled,options);
  return value;
}
