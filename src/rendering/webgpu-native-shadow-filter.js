import {LinearFilter} from 'three';
import {
  abs, clamp, dFdx, dFdy, dot, float, max, min, mix, normalWorld,
  reference, renderGroup, smoothstep, texture, vec2, vec3,
} from 'three/tsl';
import {NATIVE_LIGHT_DIRECTION} from './shadow-camera.js';

// Port of nativeShadowOcclusion from native-shadow-source.js. Three supplies
// coordinates in the depth texture's space, including WebGPU's Y flip.
export function nativeDirectionalShadowFilter({depthTexture, shadowCoord, shadow, depthLayer}) {
  // Match the comparison sampler on the WebGL solar depth texture. Each of
  // the nine taps interpolates visibility between its neighbouring texels.
  depthTexture.minFilter = LinearFilter;
  depthTexture.magFilter = LinearFilter;
  const texel = vec2(1).div(reference('mapSize', 'vec2', shadow).setGroup(renderGroup));
  const dx = dFdx(shadowCoord);
  const dy = dFdy(shadowCoord);
  const determinant = dx.x.mul(dy.y).sub(dx.y.mul(dy.x));
  const numerator = vec2(dy.y.mul(dx.z).sub(dx.y.mul(dy.z)), dx.x.mul(dy.z).sub(dy.x.mul(dx.z)));
  const hasSlope = abs(determinant).greaterThan(1e-11);
  const slope = hasSlope.select(clamp(numerator.div(hasSlope.select(determinant, 1)), -4, 4), vec2(0));

  const light = vec3(...NATIVE_LIGHT_DIRECTION.toArray());
  const normalBias = max(.00017, float(1).sub(dot(normalWorld, light)).mul(.0004));
  const bias = normalBias.add(dot(abs(slope), texel).mul(.65));
  let visibility = float(0);
  for (let y = -1; y <= 1; y++) {
    for (let x = -1; x <= 1; x++) {
      const offset = texel.mul(vec2(x, y)).mul(1.15);
      let tap = texture(depthTexture, shadowCoord.xy.add(offset));
      if (depthTexture.isArrayTexture) tap = tap.depth(depthLayer);
      const receiverDepth = shadowCoord.z.add(dot(slope, offset)).sub(bias);
      visibility = visibility.add(tap.compare(receiverDepth));
    }
  }
  const edge = min(min(shadowCoord.x, shadowCoord.x.oneMinus()), min(shadowCoord.y, shadowCoord.y.oneMinus()));
  return shadowCoord.z.lessThan(0).select(1, mix(1, visibility.div(9), smoothstep(.005, .045, edge)));
}
