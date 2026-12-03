import {DataTexture, LinearFilter, RGBAFormat, Vector2, Vector4} from 'three';
import {Fn, dot, float, floor, fract, materialReference, max, mix, positionWorld, sin, smoothstep, vec2} from 'three/tsl';

// The red/green bytes encode bed height. Blue stores distance from the
// unclipped shore. The half texel maps world coordinates to grid sample centers.
const bounds = materialReference('bedBounds','vec4'), size = materialReference('bedSize','vec2');
const range = materialReference('bedRange','vec2');
const uv = positionWorld.xz.sub(bounds.xy).div(bounds.zw).mul(size.sub(1)).add(.5).div(size);
const sample = materialReference('bedMap','texture').context({getUV: () => uv});
const height = dot(sample.rg,vec2(65280,255)).div(65535).mul(range.y).add(range.x);
export const waterBedDepth = max(0,positionWorld.y.sub(height));
const shoreNoise = Fn(([p]) => {
  const cell=floor(p), r=fract(p), f=r.mul(r).mul(float(3).sub(r.mul(2)));
  const hash=v=>fract(sin(dot(v,vec2(127.1,311.7))).mul(43758.5453));
  return mix(mix(hash(cell),hash(cell.add(vec2(1,0))),f.x),
    mix(hash(cell.add(vec2(0,1))),hash(cell.add(1)),f.x),f.y);
});
const large = shoreNoise(positionWorld.xz.mul(.48)), fine = shoreNoise(positionWorld.xz.mul(2.7));
const edge = mix(.015,.19,large).add(fine.mul(.035)), width = mix(.075,.23,large);
export const waterBedCoverage = smoothstep(edge,edge.add(width),waterBedDepth)
  .mul(smoothstep(large.mul(.35).add(.04),large.mul(.35).add(.48),sample.b.mul(4)));

export function attachWaterBed(material, bed) {
  const texture = new DataTexture(bed.bytes,bed.nx,bed.nz,RGBAFormat);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  material.bedMap = texture;
  material.bedBounds = new Vector4(bed.minX,bed.minZ,bed.width,bed.height);
  material.bedRange = new Vector2(bed.lo,bed.span);
  material.bedSize = new Vector2(bed.nx,bed.nz);
  material.transparent = material.forceSinglePass = true;
  material.depthWrite = false;
  material.opacityNode = waterBedCoverage;
  material.userData.ownedTerrainTextureBytes = bed.bytes.byteLength;
  material.addEventListener('dispose',() => texture.dispose());
}
