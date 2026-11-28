import {Raycaster,Vector3} from 'three';
import {usesWadingWorkerTerrain} from '../world/wild-engine/spatial-movement-profiles.js';
import {createWorkerWaterSupport,workerWaterHeight} from './webgpu-worker-water-support.js';
export function hasResidentActorTerrain(residency,x,z){const get=residency.getVisible??residency.get;return !!get.call(residency,Math.floor((x+24)/48),Math.floor((z+24)/48));}
// The terrain residency replaces a chunk mesh on revision; reusing the last
// sample is exact while both coordinates and mesh identity remain unchanged.
export function createActorTerrainSampler(residency,{workerBiome}={}){
 if(typeof residency?.get!=='function')throw TypeError('Invalid terrain residency');const ray=new Raycaster(),origin=new Vector3(),down=new Vector3(0,-1,0);let lastMesh,lastX,lastZ,height=0;
 const groundSample=(x,z)=>{const cx=Math.floor((x+24)/48),cz=Math.floor((z+24)/48),mesh=(residency.getVisible??residency.get).call(residency,cx,cz);if(mesh&&typeof residency.canonicalSurface==='function'){const canonical=residency.canonicalSurface(x,z,mesh);if(Number.isFinite(canonical))return canonical;}if(mesh===lastMesh&&x===lastX&&z===lastZ)return height;lastMesh=mesh;lastX=x;lastZ=z;if(!mesh)return height=0;const fx=x-Math.floor(x),fz=z-Math.floor(z),edge=fx<1e-9||fz<1e-9||1-fx<1e-9||1-fz<1e-9||Math.abs(fx+fz-1)<1e-9;if(!edge&&mesh===residency.get(cx,cz)){const residentHeight=residency.surface?.(x,z);if(Number.isFinite(residentHeight))return height=residentHeight;}mesh.updateWorldMatrix(true,false);ray.set(origin.set(x,1000,z),down);height=ray.intersectObject(mesh,false)[0]?.point.y??0;return height;};
 if(!usesWadingWorkerTerrain(workerBiome))return groundSample;
 const water=createWorkerWaterSupport(residency);
 return (x,z)=>{
  const cx=Math.floor((x+24)/48),cz=Math.floor((z+24)/48);
  const mesh=residency.getVisible(cx,cz);
  const fluid=mesh&&water.inspect(mesh,cx,cz);
  return fluid?workerWaterHeight(fluid,x,z,groundSample(x,z)):null;
 };
}
