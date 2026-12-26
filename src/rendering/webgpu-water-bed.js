import {DataTexture, LinearFilter, RGBAFormat, Vector2, Vector4} from 'three';
import {Fn, dot, float, floor, fract, fwidth, length, materialReference, max, mix, positionWorld, sin, smoothstep, vec2, vec3} from 'three/tsl';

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
export function assetWaterOutlineCoverage(distance){
  const boundary=mix(.08,.65,large).add(fine.mul(.10));
  return smoothstep(boundary,boundary.add(.45),distance);
}
const edge = mix(.015,.19,large).add(fine.mul(.035)), width = mix(.075,.23,large);
export const waterBedCoverage = smoothstep(edge,edge.add(width),waterBedDepth)
  .mul(smoothstep(large.mul(.35).add(.04),large.mul(.35).add(.48),sample.b.mul(4)));
// Canyon bed samples already exclude polygon edges (including region seams).
// Its approved shore is defined solely by depth across a wider gravel bank.
const canyonEdge = mix(.015,.07,large).add(fine.mul(.02));
const canyonCoverage = smoothstep(canyonEdge,canyonEdge.add(mix(.24,.48,large)),waterBedDepth);

// The regional worker packs distance to the sediment bank in alpha.
export function regionalBankColor(base){
  const point=positionWorld.xz;
  const noise=Fn(([p])=>{
    const i=floor(p),r=fract(p),f=r.mul(r).mul(float(3).sub(r.mul(2)));
    const hash=v=>{
      const q=fract(vec3(v.x,v.y,v.x).mul(vec3(.1031,.1030,.0973))).toVar();
      q.addAssign(dot(q,q.yzx.add(19.19)));
      return fract(q.x.add(q.y).mul(q.z));
    };
    return mix(mix(hash(i),hash(i.add(vec2(1,0))),f.x),
      mix(hash(i.add(vec2(0,1))),hash(i.add(1)),f.x),f.y);
  });
  const deposit=noise(point.mul(.31)), detail=smoothstep(.15,.7,length(fwidth(point))).oneMinus();
  const fine=mix(.5,noise(point.mul(1.4)),detail),width=mix(.35,3.5,smoothstep(.25,.80,deposit));
  const shallow=smoothstep(0,width,sample.a.mul(4)).oneMinus().mul(smoothstep(.18,.65,deposit));
  return mix(base,mix(vec3(.23,.37,.27),vec3(.42,.48,.28),fine),shallow.mul(.85));
}

export function attachWaterBed(material, bed, interior=null) {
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
  material.opacityNode = interior ? canyonCoverage : waterBedCoverage;
  if(interior){
    interior.bedMap=texture;
    interior.bedBounds=material.bedBounds;
    interior.bedRange=material.bedRange;
    interior.bedSize=material.bedSize;
    interior.maskNode=canyonCoverage.greaterThanEqual(1);
    interior.transparent=false;
    interior.depthWrite=true;
    material.maskNode=canyonCoverage.greaterThan(0).and(canyonCoverage.lessThan(1));
    material.canyonInterior=interior;
  }
  material.userData.ownedTerrainTextureBytes = bed.bytes.byteLength;
  material.addEventListener('dispose',() => {interior?.dispose();texture.dispose();});
}
