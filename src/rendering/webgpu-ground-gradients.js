import {dFdx,dFdy,property} from 'three/tsl';

// An explicit assignment in the outer fragment stack also runs for pixels
// that skip parallax. A lazy gradient first used inside the relief loop can
// otherwise be zero when the color, normal and roughness atlases are sampled.
export function groundAtlasGradients(uv){
 const dx=property('vec2','groundUvDx'),dy=property('vec2','groundUvDy');
 dx.assign(dFdx(uv));
 dy.assign(dFdy(uv));
 return {dx,dy};
}
