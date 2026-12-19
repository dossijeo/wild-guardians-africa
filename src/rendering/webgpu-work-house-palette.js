import {Vector3} from 'three';
import {uniform,vec4} from 'three/tsl';

// Fits the median authored roof albedo to the dwellings of the same culture.
// The reference measurements are in visual-parity-20261203/sabana-center/work-house-palette.json.
const roofOdds={
  mapungubwe:[1.966197,.720377,.559604],
  saheliana:[1.124703,1.221706,2.041080],
  suajili:[.793122,.925545,1.695942],
  musgum:[.877316,1,1.553359],
  etiope:[.726541,1.190387,2.476507]
};

export function villageWorkHouseAlbedo(source,culture){
  const values=roofOdds[culture];
  if(!values)return source;
  const gain=uniform(new Vector3(...values));
  // A monotonic curve fixes black and white and preserves detail near saturation.
  const rgb=source.rgb;
  return vec4(rgb.mul(gain).div(rgb.mul(gain.sub(1)).add(1)),source.a);
}
