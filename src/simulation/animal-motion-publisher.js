// Passive, replaceable subscription. Receipt bounds the mailbox only. No
// callback from the viewer can grant, cancel or suspend native execution.
export function createAnimalMotionPublisher(port){
 let closed=false,outstanding=null,latest=null,next=0;
 function close(reason){
  if(closed)return;
  closed=true;latest=null;sent=null;outstanding=null;
  try{port.postMessage(reason?{kind:'motionError',message:String(reason.message??reason)}:{kind:'motionClosed'});}catch{}
  port.onmessage=port.onmessageerror=null;
  port.close();
 }
 // Keep a reference to each immutable WASM program, but send its rows only
 // once per viewer. A membership change replaces the entire previous roster.
 let sent=null;
 function flush(){
  if(closed||outstanding!==null||!latest)return;
  const {actors,...clock}=latest;
  const prior=sent?.actors;
  const unchanged=(actor,i)=>{
   const old=prior?.[i];
   return old&&old.id===actor.id&&old.bodyId===actor.bodyId&&old.species===actor.species&&
    old.program===actor.program&&old.status===actor.status&&
    (actor.program||old.x===actor.x&&old.z===actor.z&&old.yaw===actor.yaw&&old.phase===actor.phase);
  };
  if(sent&&sent.raidId===clock.raidId&&sent.paused===clock.paused&&sent.rate===clock.rate&&
     prior.length===actors.length&&actors.every(unchanged)){
   // Clock drift correction only. Pauses and stationary rosters need none.
   const moving=actors.some(a=>a.program);
   const interval=actors.some(a=>a.program?.reference.kind===27)?1:3;
   if(!moving||clock.paused||clock.elapsed-sent.elapsed<interval){latest=null;return;}
  }
  const rows=actors.map(({program,...pose},i)=>{
   const old=prior?.[i];
   const same=old&&old.id===pose.id&&old.bodyId===pose.bodyId&&old.program===program;
   return {...pose,ticket:program?.worldBoundary.ticket??null,...(!same&&program?{program}:{})};
  });
  outstanding=++next;
  port.postMessage({kind:'animalMotion',version:1,serial:outstanding,...clock,actors:rows});
  sent=latest;latest=null;
 }
 port.onmessage=({data})=>{
  if(data?.kind==='motionDetached'){close();return;}
  if(data?.kind!=='motionReceived'||data.serial!==outstanding||outstanding===null)return;
  outstanding=null;
  try{flush();}catch(error){close(error);}
 };
 port.onmessageerror=()=>close(Error('Invalid motion channel'));
 return {close,publish(authority){
  if(closed)return;
  try{
   latest=authority.captureAnimalMotion();
   flush();
  }catch(error){close(error);}
 }};
}
