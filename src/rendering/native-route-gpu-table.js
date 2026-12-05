import {copyNativeAnimalCropProposal} from '../world/native-animal-crop-resource.js';
import {copyNativeIdleStrollProposal} from '../world/native-idle-stroll.js';
import {copyNativeFarmArrivalRouteProposal,nativeFarmArrivalSourcePose} from '../world/native-farm-arrival-route.js';
import {copyNativeHomeRouteProposal,nativeHomeRouteSource} from '../world/native-home-route.js';
import {copyNativeTaskConsequenceProposal} from '../world/native-task-consequence.js';
import {copyNativeResumeProposal} from '../world/native-resume-presentation.js';
import {copyNativeTaskStartProposal} from '../world/native-task-start-presentation.js';
import {copyNativeRoutePresentation,NATIVE_ROUTE_PRESENTATION_WIDTH as sourceWidth} from '../world/native-route-presentation.js';
import {ceilFloat32,floorFloat32} from './float32-time.js';

// Five RGBA texels per knot, packed across rows instead of assuming a texture
// can be 16385 pixels high. No route point or terrain interval is discarded.
export const NATIVE_ROUTE_GPU_WIDTH=20;
export const NATIVE_ROUTE_GPU_FIELDS=Object.freeze(['at','x','y','z','distance','phase','yaw','firstRemainingPoint','arrived','runPhase','walkPhase','carryPhase','runDistance','walkDistance','runRemaining','running','currentSpeed']);
export function prepareNativeRouteGpuTable(support,originYaw){
 if(support?.kind!=='native-route-terrain-support'||support.valid?.()!==true||!Array.isArray(support.actor?.segments))throw TypeError('Native route requires current terrain support');
 const presentation=copyNativeRoutePresentation(support.presentation);
 return packNativeMotion(support,presentation,presentation.nativeRoute.actorId,{nativeRoute:presentation.nativeRoute},originYaw);
}
export function prepareNativeResumeGpuTable(support){
 if(support?.kind!=='native-resume-terrain-support'||support.valid?.()!==true||!Array.isArray(support.actor?.segments))throw TypeError('Native resume requires current terrain support');
 const presentation=copyNativeResumeProposal(support.presentation);
 return packNativeMotion(support,presentation,presentation.actorId,{nativeResume:presentation.nativeResume});
}
export function prepareNativeTaskStartGpuTable(support){
 if(support?.kind!=='native-task-start-terrain-support'||support.valid?.()!==true||!Array.isArray(support.actor?.segments))throw TypeError('Native task start requires current terrain support');
 const presentation=copyNativeTaskStartProposal(support.presentation);
 return packNativeMotion(support,presentation,presentation.actorId,{nativeStart:presentation.nativeStart},presentation.restoredOriginYaw);
}
export function prepareNativeTaskConsequenceGpuTable(support){
 if(support?.kind!=='native-task-consequence-terrain-support'||support.valid?.()!==true||!Array.isArray(support.actor?.segments))throw TypeError('Native consequence requires current terrain support');
 const presentation=copyNativeTaskConsequenceProposal(support.presentation);
 return packNativeMotion(support,presentation,presentation.actorId,{nativeConsequence:presentation.nativeConsequence},presentation.sourceRestore?.pose.yaw);
}
export function prepareNativeFarmArrivalGpuTable(support){
 if(support?.kind!=='native-farm-arrival-terrain-support'||support.valid?.()!==true||!Array.isArray(support.actor?.segments))throw TypeError('Native farm arrival requires current terrain support');
 const presentation=copyNativeFarmArrivalRouteProposal(support.presentation),reference=presentation.nativeFarmArrival;
 return packNativeMotion(support,presentation,presentation.actorId,{nativeFarmArrival:reference},nativeFarmArrivalSourcePose(reference).yaw);
}
export function prepareNativeHomeRouteGpuTable(support){
 if(support?.kind!=='native-home-route-terrain-support'||support.valid?.()!==true||!Array.isArray(support.actor?.segments))throw TypeError('Native Home route requires current terrain support');
 const presentation=copyNativeHomeRouteProposal(support.presentation),reference=presentation.nativeHome;
 return packNativeMotion(support,presentation,presentation.actorId,{nativeHome:reference},nativeHomeRouteSource(reference).pose.yaw);
}
export function prepareNativeIdleStrollGpuTable(support){
 if(support?.kind!=='native-idle-stroll-terrain-support'||support.valid?.()!==true||!Array.isArray(support.actor?.segments))throw TypeError('Native Idle stroll requires current terrain support');
 const presentation=copyNativeIdleStrollProposal(support.presentation);return packNativeMotion(support,presentation,presentation.actorId,{nativeStroll:presentation.nativeIdleStroll},presentation.nativeIdleStroll.sourceRequest?.pose.yaw);
}
export function prepareAnimalCropGpuTable(support){
 if(support?.kind!=='native-animal-crop-route-support'||support.valid?.()!==true||!Array.isArray(support.actor?.segments))throw Error('Crop route terrain unavailable');
 const p=copyNativeAnimalCropProposal(support.presentation,26);
 return packNativeMotion(support,p,p.reference.actorId,{nativeAnimalCrop:p.reference});
}
function packNativeMotion(support,presentation,actorId,identity,originYaw=presentation.rows[5]){
 const {rows:source,startTime:epoch,endTime,motionAges}=presentation,{segments,startHeight,endHeight}=support.actor;
 const knot=i=>motionAges?motionAges[i/sourceWidth]:source[i],start=knot(0),end=knot(source.length-sourceWidth);
 if(presentation.executionScope==='unadmitted-desert-gate-candidate'||segments.length>16384||![startHeight,endHeight].every(Number.isFinite)||support.actor.actorId!==String(actorId))throw TypeError('Unusable native route support');
 const count=segments.length+1,columns=Math.min(count,256),width=columns*5,height=Math.ceil(count/columns),data=new Float32Array(width*height*4),duration=floorFloat32(end-start);
 if(duration===0&&end>start)throw TypeError('Native route intervals cannot be represented on GPU');
 let cursor=0,previous=start,x=source[1],y=startHeight,z=source[2];
 function write(row,at,xx,yy,zz,interior){
  while(cursor+sourceWidth<source.length&&knot(cursor+sourceWidth)<=interior)cursor+=sourceWidth;
  const next=Math.min(cursor+sourceWidth,source.length-sourceWidth),span=knot(next)-knot(cursor),fraction=span>0?Math.max(0,Math.min(1,(at-knot(cursor))/span)):0;
  const interpolate=column=>source[cursor+column]+(source[next+column]-source[cursor+column])*fraction,offset=row*NATIVE_ROUTE_GPU_WIDTH;
  // A terrain cut can round up past the floored duration. Pack it at the
  // endpoint, where the decoder selects the last row at that age. The clock
  // margin exceeds the rounding error and keeps arrival at or after native time.
  // Keep the handed-off yaw at age zero and the right-hand heading throughout
  // the first travel interval. Both fit in the existing packed row.
  const age=row===count-1?duration:Math.min(ceilFloat32(at-start),duration);
  data.set([age,xx,yy,zz,interpolate(3),interpolate(4),source[cursor+5],source[cursor+6],source[cursor+7],interpolate(8),interpolate(9),interpolate(10),interpolate(11),interpolate(12),interpolate(13),source[cursor+14],source[cursor+15],row===0?originYaw:0,0,0],offset);
  if(!data.subarray(offset,offset+NATIVE_ROUTE_GPU_WIDTH).every(Number.isFinite))throw TypeError('Native route intervals cannot be represented on GPU');
  if(row>0){
   const previousOffset=offset-NATIVE_ROUTE_GPU_WIDTH,previousAge=data[previousOffset];
   if(age<previousAge)throw TypeError('Native route intervals cannot be represented on GPU');
   if(age===previousAge&&age!==duration&&(data[offset+1]!==data[previousOffset+1]||
      data[offset+2]!==data[previousOffset+2]||data[offset+3]!==data[previousOffset+3])){
    // Keep both sides of a terrain crossing that round up to the same age.
    // The upper-bound lookup skips the interval, so require the native speed
    // limit and the confirmed terrain height tolerance on the omitted span.
    const {t0,t1,x0,y0,z0,x1,y1,z1}=segments[row-1];
    if(Math.hypot(x1-x0,z1-z0)>data[previousOffset+16]*(t1-t0)+1e-8||Math.abs(y1-y0)>.0001)
     throw TypeError('Native route intervals cannot be represented on GPU');
   }
  }
 }
 for(let i=0;i<segments.length;i++){
  const part=segments[i];
  if(![part.t0,part.t1,part.x0,part.y0,part.z0,part.x1,part.y1,part.z1].every(Number.isFinite)||part.t0!==previous||part.t1<=part.t0||part.t1>end||Math.abs(part.x0-x)>1e-8||Math.abs(part.y0-y)>1e-8||Math.abs(part.z0-z)>1e-8)throw TypeError('Discontinuous native terrain support');
  write(i,part.t0,part.x0,part.y0,part.z0,part.t0+(part.t1-part.t0)*.5);previous=part.t1;x=part.x1;y=part.y1;z=part.z1;
 }
 if(previous!==end||Math.abs(x-source.at(-sourceWidth+1))>1e-8||Math.abs(y-endHeight)>1e-8||Math.abs(z-source.at(-sourceWidth+2))>1e-8||end>start&&!segments.length)throw TypeError('Incomplete native terrain support');
 write(count-1,end,x,endHeight,z,end);
 if(support.valid()!==true)throw Error('Native terrain support changed during preparation');
 return Object.freeze({data,count,columns,width,height,epoch,duration,...identity,presentation,start:Object.freeze({at:epoch,x:source[1],y:startHeight,z:source[2]}),end:Object.freeze({at:endTime,x:source.at(-sourceWidth+1),y:endHeight,z:source.at(-sourceWidth+2)})});
}

// Picking/debugging mirrors the packed resource, not a second route executor.
// The preparing worker never advances or publishes positions through this API.
export function sampleNativeRouteGpuTable(table,at){
 if(!Number.isFinite(at)||at<table.epoch)throw TypeError('Invalid native route sample time');
 return sampleNativeRouteGpuTableRelative(table,floorFloat32(at-table.epoch));
}
export function sampleNativeRouteGpuTableRelative(table,raw){
 if(!Number.isFinite(raw)||raw<0||Math.fround(raw)!==raw)throw TypeError('Invalid submitted native route age');
 const margin=Math.fround(Math.max(Math.abs(raw),1)*.000000476837158203125),time=Math.max(0,Math.min(Math.fround(raw-margin),table.duration)),{data,count}=table;
 let low=0,high=count;while(low<high){const middle=Math.floor((low+high)/2);if(data[middle*NATIVE_ROUTE_GPU_WIDTH]<=time)low=middle+1;else high=middle;}
 const index=Math.max(0,low-1),offset=index*NATIVE_ROUTE_GPU_WIDTH,next=Math.min(index+1,count-1)*NATIVE_ROUTE_GPU_WIDTH,span=data[next]-data[offset],fraction=span>0?Math.max(0,Math.min(1,(time-data[offset])/span)):0,result={};
 for(let column=1;column<NATIVE_ROUTE_GPU_FIELDS.length;column++)result[NATIVE_ROUTE_GPU_FIELDS[column]]=[6,7,8,15,16].includes(column)?data[offset+column]:data[offset+column]+(data[next+column]-data[offset+column])*fraction;
 if(raw===0)result.yaw=data[17];
 return {...result,relativeTime:time};
}
