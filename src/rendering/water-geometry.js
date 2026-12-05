import * as THREE from 'three';
import {buildAssetWater} from './water-source.js';
import {nativeChunkWaterData} from './water-data.js';
export {nativeChunkWaterData} from './water-data.js';

// The source recipes emit local chunk coordinates and local asset coordinates.
// Keep that ownership; instance/model matrices supply world coordinates once.
class WaterPositions {
  constructor(){this.positions=[];}
  tri(a,b,c){this.positions.push(...a,...b,...c);}
  geometry(){
    return nativeWaterBuffer(new Float32Array(this.positions));
  }
}
export function nativeChunkWater(field,cx,cz,profile){
  return nativeWaterBuffer(nativeChunkWaterData(field,cx,cz,profile));
}
export function nativeWaterBuffer(positions){
  if(!positions.length)return null;
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}
// Each triangle in the asset fan repeats the center vertex and two outline vertices.
export function installAssetWaterEdgeDistance(geometry){
  if(geometry.hasAttribute('qaEdgeDistance'))return;
  const position=geometry.getAttribute('position'),distance=new Float32Array(position.count);
  const x=position.getX(0),z=position.getZ(0);
  let radius=Infinity;
  for(let i=0;i<position.count;i+=3){
    const ax=position.getX(i+1),az=position.getZ(i+1);
    const dx=position.getX(i+2)-ax,dz=position.getZ(i+2)-az,lengthSquared=dx*dx+dz*dz;
    const t=lengthSquared?Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/lengthSquared)):0;
    radius=Math.min(radius,Math.hypot(x-ax-t*dx,z-az-t*dz));
  }
  for(let i=0;i<distance.length;i+=3)distance[i]=radius;
  geometry.setAttribute('qaEdgeDistance',new THREE.BufferAttribute(distance,1));
}
export function nativeAssetWater(asset){
  if(!asset.water)return null;
  const water=new WaterPositions();buildAssetWater(asset,water);return water.geometry();
}
