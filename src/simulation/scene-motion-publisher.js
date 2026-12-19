// Passive, replaceable subscription. Receipt bounds the mailbox only. No
// callback from the viewer can grant, cancel or suspend native execution.
export function createSceneMotionPublisher(port,{workers=false,canSample=()=>true}={}){
 let closed=false,outstanding=null,pending=null,anchorMs,next=0;
 function close(reason){
  if(closed)return;
  closed=true;pending=null;sent=null;outstanding=null;
  try{port.postMessage(reason?{kind:'motionError',message:String(reason.message??reason)}:{kind:'motionClosed'});}catch{}
  port.onmessage=port.onmessageerror=null;
  port.close();
 }
 // Keep a reference to each immutable WASM program, but send its rows only
 // once per viewer. A membership change replaces the entire previous roster.
 let sent=null;
 function flush(){
  // A receipt may arrive while the Worker is executing an async command.
  // Read only committed state. The next commit replaces the pending anchor.
  if(closed||outstanding!==null||!pending||!canSample())return;
  const latest=pending.captureSceneMotion({workers,anchorMs});
  pending=null;
  const {actors,motors=[],...clock}=latest;
  const prior=sent?.actors;
  const unchanged=(actor,i)=>{
   const old=prior?.[i];
   return old&&old.id===actor.id&&old.bodyId===actor.bodyId&&old.species===actor.species&&old.profile===actor.profile&&old.crateId===actor.crateId&&
    old.program===actor.program&&old.status===actor.status&&
    (actor.program||old.x===actor.x&&old.z===actor.z&&old.yaw===actor.yaw&&old.phase===actor.phase);
  };
  if(sent&&sent.raidId===clock.raidId&&sent.paused===clock.paused&&sent.rate===clock.rate&&
     prior.length===actors.length&&actors.every(unchanged)&&
     motors.length===(sent.motors?.length??0)&&motors.every((gate,i)=>sent.motors[i]===gate)){
   // Clock drift correction only. Pauses and stationary rosters need none.
   const moving=motors.length||actors.some(a=>a.program);
   const interval=actors.some(a=>a.program?.reference.kind===27)?1:3;
   if(!moving||clock.paused||clock.elapsed-sent.elapsed<interval)return;
  }
  // Removing a peer shifts array positions, not the programs already
  // held by this viewer. Only the last delivered roster is reusable.
  const delivered=new Map(prior?.map(actor=>[actor.id,actor]));
  const rows=actors.map(({program,...pose})=>{
   const old=delivered.get(pose.id);
   const same=old&&old.bodyId===pose.bodyId&&old.species===pose.species&&old.profile===pose.profile&&old.program===program;
   return {...pose,ticket:program?.worldBoundary.ticket??null,...(!same&&program?{program}:{})};
  });
  const gates=motors.map(gate=>({id:gate.entityId,ticket:gate.worldBoundary.ticket,
    ...(!sent?.motors?.includes(gate)?{gate}:{})}));
  outstanding=++next;
  port.postMessage({kind:'sceneMotion',version:1,serial:outstanding,...clock,actors:rows,...(gates.length?{gates}:{})});
  sent=latest;
 }
 port.onmessage=({data})=>{
  if(data?.kind==='motionDetached'){close();return;}
  if(data?.kind!=='motionReceived'||data.serial!==outstanding||outstanding===null)return;
  outstanding=null;
  try{flush();}catch(error){close(error);}
 };
 port.onmessageerror=()=>close(Error('Invalid motion channel'));
 return {close,publish(authority,committedAt=performance.timeOrigin+performance.now()){
  if(closed)return;
  try{
   pending=authority;anchorMs=committedAt;
   flush();
  }catch(error){close(error);}
 }};
}
