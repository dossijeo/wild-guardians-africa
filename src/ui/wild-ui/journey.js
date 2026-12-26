const duration=1700;
function smooth(value){
 const t=Math.max(0,Math.min(1,value));
 return t*t*(3-2*t);
}

// One reversible clock for the perspective camera, scenery and controls.
// Navigation changes immediately. Only the presentation follows the clock.
export function createJourney(){
 let door=null,target=0,from=0,start=0;
 function position(now){
  const step=Math.max(0,now-start)/duration;
  return target?Math.min(1,from+step):Math.max(0,from-step);
 }
 function go(section,now,reduced){
  const next=section?1:0;
  if(next!==target){
   from=position(now);start=now;target=next;
   if(section)door=section;
  }
  if(reduced)from=target;
 }
 function sample(now){
  const t=position(now),home=t<.5;
  const progress=smooth((t-.075)/.85);
  const arc=Math.sin(progress*Math.PI);
  const side=door==='options'||door==='exit'?-1:1;
  return {
   door,progress,arc,sway:side*arc*(1-2*progress)*2.1,
   moving:t!==target,departing:home===!!target,
   opacity:home?1-smooth(t/.12):smooth((t-.78)/.22)
  };
 }
 return {go,sample,finish(){from=target;}};
}
