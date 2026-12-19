import {indexGrassObstacles} from './grass-obstacles.js';
import {centerFootprint} from '../world/centers.js';
import {wallCollisionPolygon} from '../world/wall-collision-frame.js';
import {footprintDistance} from '../world/footprints.js';

// A batch belongs to its terrain mesh. Keep its attributes and instance
// indices stable when a construction or crop covers a decorative tuft.
export function createYardOccupancy() {
  const batches=new Set();
  let stamp, blockers=new Map();
  function apply({roots,scale,x,z}){
    let changed=false;
    for(let i=0;i<roots.count;i++){
      const px=x+roots.getX(i), pz=z+roots.getZ(i);
      const near=blockers.get(Math.floor(px/8)+','+Math.floor(pz/8));
      const hidden=near?.some(b=>b.polygon
        ? footprintDistance(b.polygon,px,pz)<.55
        : (px-b.x)**2+(pz-b.z)**2<(b.r+.55)**2);
      const value=hidden?0:scale[i];
      if(roots.getW(i)!==value){roots.setW(i,value);changed=true;}
    }
    if(changed)roots.needsUpdate=true;
  }
  return {
    add(mesh,cx,cz){
      const roots=mesh.geometry.getAttribute('meadowRoot');
      const scale=Float32Array.from({length:roots.count},(_,i)=>roots.getW(i));
      const batch={roots,scale,x:cx*48,z:cz*48};
      batches.add(batch);
      mesh.geometry.addEventListener('dispose',()=>batches.delete(batch));
      if(blockers.size)apply(batch);
    },
    sync(state){
      // The founding village is already in the painted mask. Growth, health,
      // watering, job progress and open/closed state do not move a footprint.
      const structures=state.structures??[],plants=state.plants??[],villages=state.villages??[];
      const next=JSON.stringify([
        structures.map(o=>[o.kind,o.x,o.z,o.yaw,o.status==='ruined',o.culture,o.radius,o.baseScaleX,o.gate,o.material]),
        plants.filter(p=>p.alive!==false).map(p=>[p.x,p.z]),
        villages.slice(1).map(v=>[v.id,v.x,v.z,v.culture])
      ]);
      if(next===stamp)return;
      const obstacles=structures.filter(o=>o.status!=='ruined').map(o=>{
        if(o.kind==='center')return centerFootprint(o,state);
        if(o.kind==='wall')return {footprint:wallCollisionPolygon(o,0)};
        return o;
      });
      for(const v of villages.slice(1))obstacles.push(...(v.buildings??[]));
      blockers=indexGrassObstacles(obstacles,plants,.55);
      stamp=next;
      for(const batch of batches)apply(batch);
    }
  };
}
