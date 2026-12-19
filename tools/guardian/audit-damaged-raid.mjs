// Prepare the same paid enclosure for the public menu and passive viewer audits.
// Only the pressure plan is advanced. This does not simulate the previous days.
export async function damagedRaidSnapshot(snapshot,{wave=false,walls=false,reload=false}={}){
 const {hitStructure}=await import('../../src/simulation/rules.js');
 const {deserialize,serialize}=await import('../../src/persistence/snapshots.js');
 const game=deserialize(snapshot),gate=game.structures.find(s=>s.gate);
 if(wave){
  const {planNight}=await import('../../src/simulation/raids.js');
  while(game.day<6){game.day++;game.nightPlan=null;planNight(game);}
 }
 if(!hitStructure(gate,gate.hp-40,game.elapsed,game))throw Error('Missing gate damage');
 if(walls){
  for(const w of game.structures)if(w.kind==='wall'&&!w.gate&&w.material==='empalizada')
   if(!hitStructure(w,w.hp-45,game.elapsed,game))throw Error('Missing wall damage');
 }
 snapshot=serialize(game);
 if(reload){
  const {openCampaignWorker}=await import('./campaign-worker.mjs');
  const {savedNativeAuthorityOptions}=await import('../../src/simulation/native-authority-checkpoint.js');
  const {prepareWorkerCheckpoint}=await import('../../src/persistence/prepare-worker-checkpoint.js');
  const {submit,client}=await openCampaignWorker(savedNativeAuthorityOptions(snapshot));
  try{
   for(let i=0;i<200;i++){
    const out=await submit({kind:'advance',seconds:.1,steps:10,nightFastForward:false});
    for(const key of out.residency?.missing??[])await submit({kind:'addChunk',key});
    if(!JSON.parse(out.snapshot).structures.some(s=>s.id===gate.id&&s.status==='collapsing'))continue;
    const cut=await submit({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
    const save=prepareWorkerCheckpoint(cut,{slotId:game.slotId,policy:{nativeAuthority:true},savedAt:1});
    if(!save.saved)throw Error('Collapse checkpoint rejected: '+save.reason);
    return JSON.stringify(save.state);
   }
   throw Error('No collapse');
  }finally{client.dispose();}
 }
 return snapshot;
}
