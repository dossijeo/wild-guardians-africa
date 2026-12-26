// The same production authority drives this headless host and the browser
// worker. All input is serialized on one pipe; only confirmed poses leave it.
import {readFileSync, readSync, writeSync} from 'node:fs';
import {join} from 'node:path';
import {StringDecoder} from 'node:string_decoder';
import {randomUUID} from 'node:crypto';
import {createSimulationAuthority} from 'game/src/simulation/simulation-authority.js';
import {executeWithDrawClock} from 'game/src/simulation/advance-draw-clock-boundary.js';
import {prepareFreshWorkerBootstrapFromOptions} from 'game/src/simulation/fresh-worker-bootstrap.js';
import {savedNativeAuthorityOptions} from 'game/src/simulation/native-authority-checkpoint.js';
import {loadAuthoredCenterTemplates} from 'game/src/simulation/authored-center-templates.js';
import {prepareWorkerCheckpoint} from 'game/src/persistence/prepare-worker-checkpoint.js';
import {RECOVERY_EXIT_SECONDS} from 'game/src/simulation/worker-recovery.js';
import workforce from 'game/public/content/worker-actions.json';
import {BALANCE as balance} from 'game/src/simulation/balance.js';
import villages from 'game/public/content/villages.json';
import {ANIMAL_ACTIONS} from 'game/src/simulation/animal-actions-data.js';
import {defenseView,defenseCommand,defenseCues} from './defense.mjs';
import {musicPublication} from './music-facts.mjs';
import {advanceReceipt,notDispatchedReceipt} from './advance-receipt.mjs';
import {mergeConfirmedEvents} from './farm-cues.mjs';
import {VillageContacts} from './village-contacts.mjs';
import {temperament} from './actors/temperament.mjs';
import {HarvestAudioProjection} from './harvest-audio-projection.mjs';
import {SowAudioProjection} from './sow-audio-projection.mjs';
import {WaterAudioProjection} from './water-audio-projection.mjs';
import {TUTORIAL_IDS} from 'game/src/tutorial/messages.js';
import {translate as translateTutorial} from 'game/public/i18n/catalog.js';

// Resolve the pose source at build time. An authority that transports only
// logical state never imports a scene graph, model decoder or skeleton.
const {workerPose,animalPose,decodeCharacterPreview,confirmedPalettes} =
 (typeof __WILD_CAMPAIGN_PHYSICS__ !== 'undefined' && __WILD_CAMPAIGN_PHYSICS__)
 ? require('./campaign-physics/clips.mjs') : require('./reference-poses.mjs');

// The simulation may request only its own immutable local physics data.
const allowed=new Set(['/content/worker-center-templates.json','/content/destruction.json',
 '/content/guardian/recovery/recovery.json','/content/guardian/recovery/recovery.bin',
 '/content/guardian/ragdoll-fallback/falls.json','/content/guardian/ragdoll-fallback/falls.bin']);
const rigs=new Map(['warthog','lion','rhino','buffalo','hyena'].map(species=>[ANIMAL_ACTIONS.animals[species].url,species]));
const decoded=new Map();
globalThis.fetch=async name=>{
 const species=rigs.get(name);
 if(species){
  if(!decodeCharacterPreview)throw Error('Character preview unavailable in headless authority');
  if(!decoded.has(species)){
   const bytes=readFileSync(join(__dirname,'content','character-preview',species,'preview.glb'));
   decoded.set(species,decodeCharacterPreview(bytes));
  }
  return new Response(await decoded.get(species));
 }
 if(!allowed.has(name))throw Error('Missing local simulation resource: '+String(name).slice(0,128));
 return new Response(readFileSync(join(__dirname,name)));
};
const session=randomUUID();
// Eliminated by esbuild in the ordinary host. The experimental projection
// reads only the same local immutable preview resources as the authority.
const wildActors=(typeof __WILD_ACTORS__ !== 'undefined' && __WILD_ACTORS__);
const projection=(typeof __WILD_ACTORS__ !== 'undefined' && __WILD_ACTORS__) ? require('./actors/live-projection.mjs').createLiveProjection({
 readPreview:species=>readFileSync(join(__dirname,'content','character-preview',species,'preview.glb')),
 decoder:require('meshoptimizer/decoder').MeshoptDecoder
}) : {actors:referenceActors,confirmedPalettes};
const profiles=['youngMale','youngFemale','olderMale','olderFemale'];
const clips={Idle:'idle',Walk_Skip:'walk',Run:'run',Plant:'plant',Water:'water',Harvest:'harvest',
 Carry_Crate:'carry',Alert:'alert',Fall:'fall',Worker_GetUp:'getup',Dig:'Dig'};
let game, authority, sequence=0, musicEvents=false, nativeAnimals=false, traceImpact=false, impactViewSequence=0;
// A checkpoint can retain the previous contact after its last physical pose.
// No pre-contact frame belongs to the new presentation session.
let resumedAt=-1;
function referenceActors(s){
 const result=[],tasks=new Map(s.tasks.map(t=>[t.id,t]));
 for(const w of s.workers){
  if(w.status==='home'||w.status==='gone')continue;
  const pose=workerPose(w,tasks.get(w.taskId),s.elapsed,workforce[w.profile]);
  result.push([w.id,w.profile,clips[pose.name]||pose.name,w.x,w.z,
   w.downHeading!=null&&(w.fallRemaining>0||w.recovery)?w.downHeading:w.heading||0,pose.time,
    Math.min(1,Math.max(0,(w.recoveryExitRemaining||0)/RECOVERY_EXIT_SECONDS)),w.personId ?? w.id,temperament(w)]);
 }
 for(const a of s.raid?.animals??[]){
  if(a.status==='gone')continue;
  if(nativeAnimals&&!a.magicDown&&!poseOwner(a.id)){
   if(a.path!=null&&!Array.isArray(a.path))throw Error('Invalid animal path');
   const path=a.path==null?null:a.path.length?[{x:a.path[0].x,z:a.path[0].z}]:[];
   // Only the logical fields used by the native sampler cross the session pipe.
   const {id,species,status,x,z,heading,motionPhase}=a;
   const row={id,species,status,x,z,heading,motionPhase,path};
   if(status==='attacking'){
    const {animation,attackId,attackDuration,attackRemaining}=a;
    Object.assign(row,{animation,attackId,attackDuration,attackRemaining});
   }
   if(a.magicImpact&&!(resumedAt>=0&&Number.isFinite(a.magicImpact.impactAt)&&a.magicImpact.impactAt<resumedAt)){
    const {at,impactAt,point,direction,ground,intensity}=a.magicImpact;
    row.radius=a.radius;
    row.magicImpact={at,impactAt,point:{x:point.x,y:point.y,z:point.z},
     direction:{x:direction.x,y:direction.y,z:direction.z},ground,intensity};
   }
   result.push(row);
  }else{
   const pose=animalPose(a,s.elapsed);
   result.push([a.id,a.species,pose.name==='Walking'?'walk':pose.name==='Running'?'run':pose.name,
    a.x,a.z,a.heading||0,pose.time]);
  }
 }
 return result;
}
async function begin(snapshot){
 if(authority)throw Error('A session already exists');
 const wasm=new WebAssembly.Module(readFileSync(join(__dirname,'spatial-savanna.wasm')));
 const state=JSON.parse(snapshot);
 if(Object.hasOwn(state,'villageBonds')){
  village.reset(state.villageBonds);
  delete state.villageBonds;
  snapshot=JSON.stringify(state);
 }else village.reset();
 if(state.workerPhysicsCheckpoint)throw Error('Saved impact is still active');
 let initial;
 if(state.workerNativeAuthorityCheckpoint){
  initial=savedNativeAuthorityOptions(snapshot);
  resumedAt=state.elapsed;
 }else{
  const {culture,biome,slotId}=state;
  if(state.elapsed!==0||state.structures.length||state.workers.length||state.plants.length||state.day!==1)
   throw Error('A live save requires a checkpoint');
  const pack=villages.find(x=>x.id===(culture==='saheliana'?'saheliano':culture));
  const result=await prepareFreshWorkerBootstrapFromOptions(wasm,{culture,biome,slotId,seed:Number(state.seed)},pack);
  initial=result.initial;
  const fresh=JSON.parse(initial.snapshot);
  const a=fresh.villages[0],b=state.villages[0];
  if(a.x!==b.x||a.z!==b.z||!b.buildings.length||a.buildings.length!==b.buildings.length)
   throw Error('Terrain and settlement do not match');
 }
 const {chunkKeys,snapshot:text,...options}=initial;
 authority=createSimulationAuthority(wasm,text,chunkKeys,{...options,presentation:'none',nativeWorkerLifecycle:true});
 if(options.nativeBootstrap)authority.verifyNativeBootstrap(options.nativeBootstrap);
 const structureTemplates=await loadAuthoredCenterTemplates(state);
 await authority.enableBeastPhysics(undefined,{allowEmpty:true,structureTemplates,shareSpeciesClips:true,shareAdmissionSource:true});
}
async function execute(command){
 const ordered={...command,sequence:sequence+1};
 if(command.kind==='castAttack')await authority.prepareBeastAttack(ordered);
 if(['placeStructure','buildWallChain','castShield','bless'].includes(command.kind))
  await authority.beginNativeStructureCommand(ordered);
 const reply=await executeWithDrawClock(authority,ordered);
 sequence=ordered.sequence;
 return reply;
}
const harvestProjection=new HarvestAudioProjection();
// One lazy target index per confirmed observation, shared across farm sounds.
function farmLookup(state){
 let tasks,plants,crates;
 function index(values){
  const result=new Map();
  for(const item of values)result.set(item.id,item);
  return result;
 }
 return {
  resolveTask:id=>(tasks??=index(state.tasks)).get(id),
  resolveTarget:(kind,id)=>kind==='crate'?(crates??=index(state.crates)).get(id):(plants??=index(state.plants)).get(id)
 };
}
const sowProjection=new SowAudioProjection();
const waterProjection=new WaterAudioProjection();
const village=new VillageContacts();
let palettes=[],gesture=null,localPhysics=null,impactMetadataOnly=false,metadataOwners=null;
// When negotiated at startup, the presentation owns skin evaluation. Forward only
// the local transforms on the same confirmed reply, never a renderer acknowledgement.
function poseOwner(id){
 return impactMetadataOnly ? metadataOwners.has(id) : localPhysics ? localPhysics.some(p=>p.actorId===id) : palettes.some(p=>p[0]===id);
}
// Preserve only owner identities from this confirmed reply, never physical TRS.
function confirmOwnerIds(reply,s){
 metadataOwners.clear();
 const animals=s.raid?.animals;
 if(!animals?.length)return;
 for(const pose of reply.physicsPoses??(reply.physicsPose?[reply.physicsPose]:[]))
  if(pose.active&&animals.some(a=>a.id===pose.actorId&&a.status!=='gone'))metadataOwners.add(pose.actorId);
}
function confirmedLocals(reply,s){
 const result=[];
 for(const pose of reply.physicsPoses??(reply.physicsPose?[reply.physicsPose]:[])){
  if(!pose.active)continue;
  const actor=s.raid?.animals.find(a=>a.id===pose.actorId);
  if(!actor||actor.status==='gone')continue;
  const {actorId,active,root,model,bones}=pose;
  result.push({actorId,active,root,model,bones});
 }
 return result;
}
let hiringNarration=null;
let tutorialEnabled=false,tutorialLanguage='es',tutorialPresentation=null,tutorialResult=null,tutorialRecords=[];
function acceptTutorial(data){
 if(!data||!Array.isArray(data.profileRecords))throw Error('Invalid tutorial response');
 tutorialPresentation=data.presentation??null;tutorialResult=data.value;tutorialRecords.push(...data.profileRecords);
}
function tutorialProjection(){
 const p=tutorialPresentation;
 return {hiringNarration:game.pauses.includes('hiring')?hiringNarration:null,presentation:p?{...p,text:translateTutorial(p.text,tutorialLanguage)}:null,profileRecords:[...tutorialRecords],value:tutorialResult};
}
// Presentation metadata only. The authority remains the owner of all physical state.
function impactOwners(s){
 if(!Number.isSafeInteger(impactViewSequence+1))throw Error('Impact view sequence exhausted');
 const rows=[];
 for(const a of s.raid?.animals??[]){
  if(!a.magicDown)continue;
  rows.push({id:a.id,species:a.species,phase:a.magicDown.phase,since:a.magicDown.since,
   at:a.magicImpact?.at??null,impactAt:a.magicImpact?.impactAt??null,
   palette:poseOwner(a.id)});
 }
 return {session,seq:++impactViewSequence,rows};
}
function view(note='',extra={}){
 const s=game,center=s.structures.find(x=>x.kind==='center'&&x.status==='intact');
 const {n,d}=s.ledger.balance;
 // Do not transport navigation, checkpoint or the event history on every tick.
 const placed={structures:s.structures.map(({x,z,yaw,kind,status,culture,material,hp,maxHp,gate,baseScaleX})=>
  ({x,z,yaw,kind,status,culture,material,hp,maxHp,gate,baseScaleX})),
  plants:s.plants.filter(p=>p.alive).map(({x,z,species,growth,alive})=>({x,z,species,growth,alive}))};
 return {day:s.day,nights:s.completedNights,time:s.time,elapsed:s.elapsed,money:Number(n)/Number(d),
  center:!!center,hiring:s.pauses.includes('hiring'),extra:!!center&&s.hiringPaidDay===s.day&&!s.raid&&s.time<300,
  wages:[balance.workers.young_wage,balance.workers.older_wage],
  energy:Math.floor(Math.min(100,Math.max(0,s.awakenings?.progress??0))),
  raid:!!s.raid,pauses:s.pauses,workers:s.workers.length,actors:projection.actors(s),result:s.result,placed,note,
  ...(village.active.length?{village:village.rows(s.elapsed)}:{}),
  ...(village.exchange?{exchange:village.exchange}:{}),
  ...(village.rests?{rests:village.rests}:{}),
  ...(village.emotions.rows?{emotions:village.emotions.rows}:{}),
  defense:defenseView(s),palettes,gesture,...(localPhysics?{localPhysics}:{}),...(nativeAnimals?{nativeAnimals:1}:{}),...(traceImpact?{impactOwners:impactOwners(s)}:{}),...(tutorialEnabled?{tutorial:tutorialProjection()}:{}),...extra};
}
async function submit(input){
 const {action}=input,id=session+'-'+(sequence+1);
 // Only the standalone headless bundle can opt out of all rig publication.
 if(typeof __WILD_CAMPAIGN_PHYSICS__ !== 'undefined' && __WILD_CAMPAIGN_PHYSICS__ &&
    ((action==='start' && input.impactMetadataOnly!==1) || input.restoreImpactPalettes!==undefined))
  throw Error('Headless campaign requires impact metadata only');
 if(input.nativeAnimals!==undefined&&(action!=='start'||input.nativeAnimals!==1||wildActors))throw Error('Invalid nativeAnimals option');
 if(input.localPhysics!==undefined&&(action!=='start'||input.localPhysics!==1||input.nativeAnimals!==1||wildActors))throw Error('Invalid localPhysics option');
 if(input.traceImpact!==undefined&&(action!=='start'||input.traceImpact!==1||input.nativeAnimals!==1||wildActors))throw Error('Invalid traceImpact option');
 if(input.impactMetadataOnly!==undefined&&(action!=='start'||input.impactMetadataOnly!==1||input.nativeAnimals!==1||input.traceImpact!==1||input.localPhysics!==undefined||wildActors))throw Error('Invalid impactMetadataOnly option');
 if(input.restoreImpactPalettes!==undefined&&
    (action!=='advance'||!impactMetadataOnly||input.restoreImpactPalettes!==1))
  throw Error('Invalid impact transport change');
 const tracking=action==='advance'&&input.requestId!==undefined;
 if(tracking&&(!Number.isSafeInteger(input.requestId)||input.requestId<1||
    !Number.isFinite(input.seconds)||input.seconds<=0||input.seconds>1))
  throw Error('Invalid advance identity or interval');
 tutorialRecords=[];tutorialResult=null;
 if(action==='start'){
  if(input.tutorial!==undefined&&(!input.tutorial||typeof input.tutorial!=='object'||Array.isArray(input.tutorial)||input.tutorial.enabled!==true||!Array.isArray(input.tutorial.seen)||!['es','en'].includes(input.tutorial.language)))throw Error('Invalid tutorial start');
  await begin(input.snapshot);
  musicEvents=input.musicEvents===1;
  nativeAnimals=input.nativeAnimals===1;
  localPhysics=input.localPhysics===1?[]:null;
  traceImpact=input.traceImpact===1;impactViewSequence=0;
  impactMetadataOnly=input.impactMetadataOnly===1;
  metadataOwners=impactMetadataOnly?new Set():null;
  waterProjection.reset();
  sowProjection.reset();
  harvestProjection.reset();
  if(input.tutorial?.enabled===true){
   tutorialEnabled=true;tutorialLanguage=input.tutorial.language;
   // Ignore retired profile keys without changing the saved campaign or writing the profile.
   const seen=[...new Set(input.tutorial.seen.filter(id=>TUTORIAL_IDS.includes(id)))];
   const initial=await execute({kind:'tutorialStart',seen});
   game=JSON.parse(initial.liveSnapshot??initial.snapshot);acceptTutorial(initial.value);
  }
 }
 if(!authority)throw Error('No campaign');
 let command;
 switch(action){
  case 'start': command={kind:'snapshot'};break;
  case 'continuePostgame':
   if(game.result!=='victory')return view('unavailable');
   command={kind:action};break;
  case 'cinematicStart':case 'cinematicFinish':
   command={kind:action,act:input.act};break;
  case 'tutorialSkip':{
   if(!tutorialEnabled)throw Error('Tutorial not enabled');
   if(tutorialPresentation?.id!=='basic.introduction'||tutorialPresentation.reading!==true||tutorialPresentation.canSkip!==true){tutorialResult=false;return view();}
   command={kind:'tutorialCommand',action:'skip',narrating:input.narrating??null};break;
  }
  case 'tutorialGuide':{
   if(!tutorialEnabled)throw Error('Tutorial not enabled');
   if(!['center','plant'].includes(input.toolKind))throw Error('Invalid tutorial guide tool');
   command={kind:'tutorialGuideTarget',toolKind:input.toolKind,toolSpell:null};break;
  }
  case 'tutorialUpdate':case 'tutorialPresent':case 'tutorialDismiss':{
   if(!tutorialEnabled)throw Error('Tutorial not enabled');
   const narrating=input.narrating??null;
   command=action==='tutorialDismiss'?{kind:'tutorialCommand',action:'dismiss',automatic:input.automatic===true,messageId:input.messageId,variant:input.variant||null,narrating}:
    {kind:'tutorialCommand',action:action==='tutorialUpdate'?'update':'present',narrating};
   break;
  }
  case 'advance':
   if(game.pauses.length||game.result){
    if(!tracking)return view();
    const ack=notDispatchedReceipt({sequence:input.requestId,seconds:input.seconds});
    return view('',{advanceAck:{requestId:input.requestId,inputSecondsConsumed:ack.inputSecondsConsumed}});
   }
   command={kind:'advance',seconds:input.seconds,steps:1,nightFastForward:false,...(tracking?{captureInputConsumption:true}:{})};break;
  case 'center':case 'recommended':{
   const {x,z}=action==='recommended'?game.villages[0].center:input;
   command={kind:'placeStructure',id,structure:{kind:'center',x,z,yaw:0}};break;
  }
  case 'plant':command={kind:'plant',id,species:balance.crops[input.crop].id,x:input.x,z:input.z};break;
  case 'hire':case 'extra':{
   const selection=Object.fromEntries(profiles.map((k,i)=>[k,input.crew[i]]));
   command=action==='hire'?{kind:'hire',id,selection}:{kind:'hireAdditional',id,selection,
     centerId:game.structures.find(c=>c.kind==='center'&&c.status==='intact')?.id};
   break;
  }
  case 'shield':case 'attack':case 'growth':case 'multiply':case 'bless':case 'wall':case 'repair':
   command=defenseCommand(game,input,id);
   if(!command)return view('target-unavailable');
   break;
  case 'save':{
   const result=await execute({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
   const saved=prepareWorkerCheckpoint(result,{slotId:game.slotId,policy:{nativeAuthority:true},savedAt:Date.now()});
   if(!saved.saved||!saved.state.workerNativeAuthorityCheckpoint||saved.state.workerPhysicsCheckpoint)
    return view('save-unavailable');
   const checkpoint={...saved.state,slotId:randomUUID()};
   savedNativeAuthorityOptions(JSON.stringify(checkpoint));
   const bonds=village.bonds.save();
   const text=JSON.stringify({...checkpoint,...(bonds.length?{villageBonds:bonds}:{})});
   return view('',{save:text});
  }
  default:throw Error('Invalid session command');
 }
 const expected=sequence+1;
 let reply=await execute(command);
 const receipt=tracking?advanceReceipt({sequence:expected,seconds:input.seconds},reply):null;
 let confirmedEvents=reply.events??[];
 game=JSON.parse(reply.liveSnapshot??reply.snapshot);
 if(action==='tutorialUpdate'||action==='tutorialPresent'||action==='tutorialDismiss'||action==='tutorialSkip')acceptTutorial(reply.value);
 if(action==='plant'&&reply.value&&game.initialPreparation&&!game.pauses.includes('hiring')){
  // Capture the confirmed hiring line before the modal hides the tutorial.
  // Only presentation consumes this copy. No audio acknowledgement is needed.
  if(tutorialEnabled){
   const before=await execute({kind:'tutorialCommand',action:'update',narrating:null});
   acceptTutorial(before.value);
   hiringNarration=null;
   if(tutorialPresentation?.id==='basic.hiring'){
    const presented=await execute({kind:'tutorialCommand',action:'present',narrating:null});
    acceptTutorial(presented.value);
    if(tutorialPresentation?.id==='basic.hiring')hiringNarration=tutorialProjection().presentation;
   }
  }
  reply=await execute({kind:'openInitialHiring'});
  confirmedEvents=mergeConfirmedEvents(confirmedEvents,reply.events);
  game=JSON.parse(reply.liveSnapshot??reply.snapshot);
 }
 if(tutorialEnabled&&!['start','tutorialUpdate','tutorialPresent','tutorialDismiss','tutorialSkip','tutorialGuide'].includes(action)){
  const updated=await execute({kind:'tutorialCommand',action:'update',narrating:input.narrating??null});
  game=JSON.parse(updated.liveSnapshot??updated.snapshot);acceptTutorial(updated.value);
 }
 if(!game.pauses.includes('hiring'))hiringNarration=null;
 // One-way transport change on an ordinary reply. The command, authority and
 // clock are identical, including when a native reader failed during a fall.
 if(input.restoreImpactPalettes===1){
  impactMetadataOnly=false;traceImpact=false;metadataOwners=null;
 }
 if(impactMetadataOnly){confirmOwnerIds(reply,game);palettes.length=0;}
 else if(localPhysics)localPhysics=confirmedLocals(reply,game);
 else palettes=await projection.confirmedPalettes(reply,game);
 // Start a gesture only for an accepted command, never when reopening a save.
 for(const {type,kind,presentation} of reply.events??[]){
  if(type==='SpellActivated'&&presentation?.contact)
   gesture={kind,at:presentation.elapsed,origin:presentation.origin??null,contact:presentation.contact};
 }
 if(gesture&&game.elapsed-gesture.at>=2.2)gesture=null;
 const confirmation=!tracking?{}:receipt
  ?{advanceAck:{requestId:input.requestId,inputSecondsConsumed:receipt.inputSecondsConsumed,
    ...(receipt.inputStopReason && !game.pauses.length && !game.result && !game.raid
      ? {inputStopReason:receipt.inputStopReason} : {})}}
  :{advanceUnconfirmed:{requestId:input.requestId}};
 let waterAudio=[],sowAudio=[],harvestAudio=[];
 if(action!=='tutorialGuide'){
  const lookup=farmLookup(game);
  try {waterAudio=waterProjection.update(game,lookup);}
  catch(error){
   // A presentation error cannot turn a committed command into a failed reply.
   waterAudio=waterProjection.reset();
   console.warn('Water audio projection',error.message);
  }
  try {sowAudio=sowProjection.update(game,lookup);}
  catch(error){
   sowAudio=sowProjection.reset();
   console.warn('Sow audio projection',error.message);
  }
  try {harvestAudio=harvestProjection.update(game,lookup);}
  catch(error){
   harvestAudio=harvestProjection.reset();
   console.warn('Harvest audio projection',error.message);
  }
  try {village.update(game,lookup,action==='start'?[]:confirmedEvents,[sowAudio,waterAudio,harvestAudio],gesture);}
   catch(error){village.clearMotion();console.warn('Village projection',error.message);}
 }
 return view(reply.rejection|| (reply.value===false?'rejected':''),{...confirmation,
  ...(musicEvents&&action!=='tutorialGuide'?{music:musicPublication(game,confirmedEvents,sequence,action==='start')}:{ }),
  ...(harvestAudio.length?{harvestAudio}:{}),...(sowAudio.length?{sowAudio}:{}),...(waterAudio.length?{waterAudio}:{}),cues:defenseCues(confirmedEvents,game),...(action==='tutorialGuide'?{guide:{toolKind:input.toolKind,sequence:reply.sequence,target:reply.value??null,...(reply.rejection?{rejection:reply.rejection}:{})}}:{})});
}
// SDL passes synchronous Win32 pipe handles. Node's async stream wrapper
// expects overlapped handles. Only this dedicated child blocks between commands.
const writeFrame=(typeof __WILD_CAMPAIGN_PHYSICS__ !== 'undefined' && __WILD_CAMPAIGN_PHYSICS__ &&
 process.env.WG_CAMPAIGN_FRAMES==='1') ? require('./campaign-physics/frames.mjs').writeFrame : null;
function publish(result){
 if(writeFrame)return writeFrame(result,writeAll);
 writeAll(Buffer.from(JSON.stringify(result)+'\n'));
}
function writeAll(payload){
 for(let offset=0;offset<payload.length;){
  const count=writeSync(1,payload,offset,Math.min(payload.length-offset,32768));
  if(!count)throw Error('Closed campaign output');
  offset+=count;
 }
}
// Sample the headless child only, after the synchronous reply is drained.
// Diagnostics stay outside the pose stream and never initiate a collection.
const nightProfile=process.env.WG_NIGHT_PROFILE==='1';
let sampledRows=0,replyCount=0;
function sampleHost(action,reply){
 const rows=reply.impactOwners?.rows.length??0;
 if(++replyCount%32===0||rows!==sampledRows||action!=='advance'||reply.hiring){
  const sample={seq:replyCount,elapsed:reply.elapsed,rows,...process.memoryUsage()};
  writeSync(2,'NIGHT_MEMORY '+JSON.stringify(sample)+'\n');
 }
 sampledRows=rows;
}
async function main(){
 const chunk=Buffer.alloc(32768), decoder=new StringDecoder('utf8');
 let line='';
 for(;;){
  const count=readSync(0,chunk,0,chunk.length,null);
  if(!count)return;
  line+=decoder.write(chunk.subarray(0,count));
  if(line.length>96*1024*1024)throw Error('Excessive session request');
  for(let index;(index=line.indexOf('\n'))>=0;){
   const command=JSON.parse(line.slice(0,index));
   line=line.slice(index+1);
   const reply=await submit(command);
   publish(reply);
   if(nightProfile)sampleHost(command.action,reply);
  }
 }
}
main().catch(error=>{
 publish({error:String(error?.message||error).slice(0,512)});
 process.exitCode=1;
}).finally(()=>authority?.dispose());
