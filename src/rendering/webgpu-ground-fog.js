import {Color} from 'three';
import {mix,positionView,smoothstep,uniform} from 'three/tsl';
import {FAR_GROUND_FOG} from './far-vegetation-profile.js';

// WebGL applies fog after its display transfer. The atmospheric palette itself
// interpolates in linear RGB as the world moves between day and night.
export function createGroundFog(options=FAR_GROUND_FOG){
 const day=new Color(options.fogDayColor),dark=new Color(options.fogNightColor);
 const color=uniform(day.clone().convertLinearToSRGB());
 let previousNight=0;
 return {
  update(night){
   if(previousNight===night)return;
   previousNight=night;
   color.value.copy(day).lerp(dark,night).convertLinearToSRGB();
  },
  apply(displayColor){
   return mix(displayColor,color,smoothstep(options.fogStart,options.fogEnd,positionView.z.negate()));
  }
 };
}
