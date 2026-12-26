import {Color} from 'three';
import {color,mix,positionView,sRGBTransferOETF,smoothstep,uniform} from 'three/tsl';
import {FAR_GROUND_FOG} from './far-vegetation-profile.js';

const defaultDay=new Color(FAR_GROUND_FOG.fogDayColor),defaultNight=new Color(FAR_GROUND_FOG.fogNightColor);

export function writeGroundFogColor(target,night,day=defaultDay,dark=defaultNight){
 return target.copy(day).lerp(dark,night).convertLinearToSRGB();
}
export function applyGroundFog(displayColor,fogColor,options=FAR_GROUND_FOG){
 return mix(displayColor,fogColor,smoothstep(options.fogStart,options.fogEnd,positionView.z.negate()));
}

// Reuse a material's existing night uniform when the palette is fixed.
export function groundFogColorNode(night){
 return sRGBTransferOETF(mix(color(defaultDay),color(defaultNight),night));
}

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
   writeGroundFogColor(color.value,night,day,dark);
  },
  apply(displayColor){
   return applyGroundFog(displayColor,color,options);
  }
 };
}
