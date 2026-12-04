import {
  attribute, cameraPosition, clamp, cross, dFdx, dFdy, dot, length, materialReference,
  max, mix, normalize, normalWorld, positionGeometry, positionWorld, pow, reflect,
  sRGBTransferOETF, smoothstep, texture, uv as meshUV, vec2, vec3, vec4
} from 'three/tsl';
import {sampleGroundSky} from './webgpu-sky-atmosphere.js';
import {desertToonColor} from './webgpu-desert-toon.js';
import {globalNightLight} from './global-visual-lighting.js';

export function mangroveSubstrateOutput({atlases, mud, uv, boost, sun, visibility, night, environment, groundLight, roots=null, composition=null, patch=false}) {
  const localUV = positionGeometry.xz.add(24).div(48).mul(512).add(1).div(514);
  const cached = composition ?? materialReference('substrate', 'texture').context({getUV: () => localUV});
  const dx = dFdx(uv), dy = dFdy(uv);
  const rotate = v => vec2(v.y.negate(), v.x).mul(.57);
  const secondary = rotate(uv).add(vec2(.371,.619));
  function moss(map) {
    return [
      texture(map, uv).grad(dx.mul(1.35), dy.mul(1.35)).rgb,
      texture(map, secondary).grad(rotate(dx).mul(1.35), rotate(dy).mul(1.35)).rgb
    ];
  }
  const [colorA, colorB] = moss(atlases[0]), [normalA, normalB] = moss(atlases[1]);
  const mossColor = mix(colorB, colorA, cached.r).mul(vec3(1,1.03,.96));
  const n2 = normalB.mul(2).sub(1);
  const mossN = normalize(mix(vec3(n2.y.negate(), n2.x, n2.z), normalA.mul(2).sub(1), cached.r));

  // Mud patches own the authored soil maps. Their albedo uses hardware sRGB
  // decoding; recover the encoded sample expected by the legacy soil grade.
  const soilRaw = sRGBTransferOETF(texture(mud.map, uv).grad(dx,dy).rgb);
  const soilAlbedo = pow(soilRaw, 2.2).mul(vec3(.58,.61,.64));
  const soilN = texture(mud.normalMap,uv).grad(dx,dy).rgb.mul(2).sub(1);
  const soilRough = max(.04, texture(mud.roughnessMap,uv).grad(dx,dy).g.mul(.52));
  const geometric = normalize(normalWorld), axis = vec3(.8,0,.6);
  const tangent = normalize(axis.sub(geometric.mul(dot(axis,geometric))));
  const bitangent = normalize(cross(geometric,tangent));
  const fade = smoothstep(.12,.60,max(length(dFdx(positionWorld)), length(dFdy(positionWorld)))).oneMinus();
  function normal(n, strength) {
    return normalize(tangent.mul(n.x.mul(strength).mul(fade))
      .add(bitangent.mul(n.y.mul(strength).mul(fade))).add(geometric.mul(max(n.z,.08))));
  }
  const soilNormal = normal(soilN,.55);
  const view = normalize(cameraPosition.sub(positionWorld));
  function soilLight(albedo, surfaceNormal, roughness, style) {
    const direction = normalize(reflect(view.negate(),surfaceNormal));
    const reflection = environment ? sampleGroundSky(environment,direction,roughness,night) : vec3(0);
    return pow(desertToonColor({albedo,normal:surfaceNormal,view,sun,roughness,night,
      visibility:visibility.mul(.93).add(.07),world:positionWorld,reflection,...style}).max(0),2.2);
  }
  let surfaceNormal = normalize(mix(soilNormal, normal(mossN,boost), cached.g));
  let color = mix(sRGBTransferOETF(soilAlbedo), mossColor, cached.g);
  let roughness = cached.a, ao = cached.b, patchWeight, patchLight;
  if (patch) {
    // The mud artwork has its own UVs and tangent basis. Its border samples the
    // same regional substrate and interpolated terrain normal as the ground.
    const patchUV = meshUV(), albedo = texture(mud.map,patchUV).rgb.mul(vec3(.58,.61,.64));
    const mapped = texture(mud.normalMap,patchUV).rgb.mul(2).sub(1), packed = texture(mud.roughnessMap,patchUV);
    const t = normalize(vec3(1,0,0).sub(geometric.mul(geometric.x))), b = normalize(cross(geometric,t));
    const patchNormal = normalize(t.mul(mapped.x.mul(.55)).add(b.mul(mapped.y.mul(.55))).add(geometric.mul(max(mapped.z,.1))));
    patchWeight = smoothstep(.05,.85,attribute('qaMudEdge','float'));
    color = mix(color,sRGBTransferOETF(albedo),patchWeight);
    surfaceNormal = normalize(mix(surfaceNormal,patchNormal,patchWeight));
    roughness = mix(roughness,max(.30,packed.g.mul(.52)),patchWeight);
    ao = mix(ao,packed.r,patchWeight);
    const leaf = smoothstep(.018,.13,albedo.g.sub(albedo.r.mul(.87))).mul(smoothstep(.06,.20,albedo.g));
    patchLight = soilLight(albedo,patchNormal,max(.04,packed.g.mul(.52)),{leaf,nightLight:globalNightLight(true,'manglares')});
  }
  const mossLit = groundLight(color,surfaceNormal,roughness,ao);
  const base = mix(soilLight(soilAlbedo,soilNormal,soilRough),pow(mossLit,2.2),cached.g);
  // The reference blends the mud interior over the root-lit substrate.
  const lit=roots?roots.shade(base):base;
  return vec4(sRGBTransferOETF(patch ? mix(lit,patchLight,patchWeight) : lit),1);
}
