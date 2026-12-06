// A shared data-layout check, not an authority or presentation entry point.
// Route and pending-resume callers retain their distinct identity contracts.
export function copyNativePresentationSamples(value){
 const {rows,startTime,endTime,rowWidth}=value,width=16;
 if(rowWidth!==width||!(rows instanceof Float64Array)||rows.length<width||rows.length%width!==0||rows.length/width>16384||!Number.isFinite(startTime)||startTime<0||!Number.isFinite(endTime)||endTime<startTime||rows[0]!==startTime||rows.at(-width)!==endTime)throw TypeError('Invalid native presentation samples');
 for(let i=0;i<rows.length;i+=width){
  for(let column=0;column<width;column++)if(!Number.isFinite(rows[i+column]))throw TypeError('Invalid native presentation sample');
  if(i>0&&rows[i]<=rows[i-width]||!Number.isSafeInteger(rows[i+6])||rows[i+6]<0||![0,1].includes(rows[i+7])||![0,1].includes(rows[i+14])||rows[i+15]<0)throw TypeError('Invalid native presentation interval');
 }
 return rows.slice();
}

export function copyNativeMotionAges(value,rows){
 const {motionAges:ages,startTime}=value;
 if(ages===undefined)return undefined;
 if(!(ages instanceof Float64Array)||ages.length!==rows.length/16||ages[0]!==0||
    ages.some((age,i)=>!Number.isFinite(age)||i>0&&age<=ages[i-1]||startTime+age!==rows[i*16]))
  throw TypeError('Native motion ages differ from the route knots');
 return ages.slice();
}

// Kind 26 has no holds. Use the same distance schedule as the native route,
// before adding its publication epoch.
export function nativeAnimalMotionAges(rows,speed,runDistance,runSpeed){
 return Float64Array.from({length:rows.length/16},(_,i)=>{
  const distance=rows[i*16+3],running=Math.min(distance,runDistance);
  return (running>0?running/runSpeed:0)+(distance-running)/speed;
 });
}
