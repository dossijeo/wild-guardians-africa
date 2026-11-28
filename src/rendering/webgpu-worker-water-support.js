const EDGE_EPSILON=1e-9;
const waterByMesh=new WeakMap();
const dry=Object.freeze({floor:-Infinity,positions:null});

export function canWorkerWadeVisually(biome){
 return biome==='manglares'||biome==='gran-canon';
}

// Soil and water are owned by the same terrain publication. Keep the water
// triangles in local coordinates, with the same translation as the soil.
export function createWorkerWaterSupport(residency){
 if(typeof residency.waterForGround!=='function')throw TypeError('Worker water support requires paired terrain');
 function inspect(ground,cx,cz,requireVisible=true){
  const mesh=residency.waterForGround(ground);
  if(!mesh)return dry;
  if(!mesh.parent||mesh.parent!==ground.parent||
     mesh.userData.nativeFluid!=='chunk'||mesh.geometry.index)return null;
  if(requireVisible)for(let node=mesh;node;node=node.parent)if(!node.visible)return null;
  mesh.updateWorldMatrix(true,false);
  const expected=[1,0,0,0,0,1,0,0,0,0,1,0,cx*48,0,cz*48,1];
  if(mesh.matrixWorld.elements.some((value,index)=>value!==expected[index]))return null;
  const geometry=mesh.geometry,attribute=geometry.getAttribute('position'),positions=attribute?.array;
  if(attribute?.itemSize!==3||!(positions instanceof Float32Array)||!positions.length||
     positions.length%9!==0||geometry.drawRange.start!==0||geometry.drawRange.count<attribute.count)return null;
  const previous=waterByMesh.get(mesh);
  if(previous?.geometry===geometry&&previous.attribute===attribute&&previous.positions===positions&&
     previous.version===attribute.version)return previous;
  const level=positions[1],rows=Array.from({length:48},()=>[]);
  if(!Number.isFinite(level))return null;
  for(let i=0;i<positions.length;i+=9){
   const [ax,ay,az,bx,by,bz,dx,dy,dz]=positions.subarray(i,i+9);
   const minX=Math.min(ax,bx,dx),maxX=Math.max(ax,bx,dx),minZ=Math.min(az,bz,dz),maxZ=Math.max(az,bz,dz);
   if(![minX,maxX,minZ,maxZ].every(Number.isFinite)||minX< -24||maxX>24||minZ< -24||
      maxZ>24||ay!==level||by!==level||dy!==level)return null;
   const area=(bx-ax)*(dz-az)-(bz-az)*(dx-ax);
   if(area===0)continue;
   const triangle={minX,maxX,edges:[[ax,az,bx,bz],[bx,bz,dx,dz],[dx,dz,ax,az]],sign:Math.sign(area)};
   for(let row=rowAt(minZ-EDGE_EPSILON);row<=rowAt(maxZ+EDGE_EPSILON);row++)rows[row].push(triangle);
  }
  const result={geometry,attribute,positions,version:attribute.version,floor:level-.10,rows,cx,cz};
  waterByMesh.set(mesh,result);
  return result;
 }
 return {inspect};
}

function rowAt(z){return Math.max(0,Math.min(47,Math.floor(z+24)));}

function* coveredIntervals(water,x0,z0,x1,z1){
 if(!water.rows)return;
 x0-=water.cx*48;x1-=water.cx*48;z0-=water.cz*48;z1-=water.cz*48;
 const minX=Math.min(x0,x1),maxX=Math.max(x0,x1);
 // Callers split the segment at every grid plane before checking coverage.
 for(const {minX:left,maxX:right,edges,sign} of water.rows[rowAt((z0+z1)*.5)]){
  if(left>maxX+EDGE_EPSILON||right<minX-EDGE_EPSILON)continue;
  let from=0,to=1;
  for(const [ax,az,bx,bz] of edges){
   const sx=bx-ax,sz=bz-az,tolerance=EDGE_EPSILON*Math.hypot(sx,sz);
   const a=sign*(sx*(z0-az)-sz*(x0-ax))+tolerance;
   const b=sign*(sx*(z1-az)-sz*(x1-ax))+tolerance;
   if(a<0&&b<0){from=1;to=0;break;}
   if(a<0)from=Math.max(from,a/(a-b));
   else if(b<0)to=Math.min(to,a/(a-b));
  }
  if(from<=to)yield [from,to];
 }
}

export function workerWaterHeight(water,x,z,ground){
 if(ground>=water.floor)return ground;
 for(const _ of coveredIntervals(water,x,z,x,z))return water.floor;
 return ground;
}

// Only the part below the water floor can change the actor's height.
// A partially covered low span would jump vertically at a shore. A linear
// route row must not bridge that jump, even when both vertices are dry.
export function workerWaterCut(water,a,b,y0,y1){
 const floor=water.floor;
 if(y0>=floor&&y1>=floor)return {wet:false,cut:null};
 const cut=y0<floor&&y1>floor||y0>floor&&y1<floor?(floor-y0)/(y1-y0):null;
 const from=y0>floor?cut:0,to=y1>floor?cut:1;
 const x=t=>a.x+(b.x-a.x)*t,z=t=>a.z+(b.z-a.z)*t;
 const intervals=[...coveredIntervals(water,x(from),z(from),x(to),z(to))].sort((a,b)=>a[0]-b[0]);
 if(!intervals.length)return {wet:false,cut:null};
 let through=0;
 for(const [start,end] of intervals){
  if(start>through)return null;
  through=Math.max(through,end);
  if(through===1)return {wet:true,cut};
 }
 return null;
}

export function equivalentWorkerWater(a,b){
 if(a===b)return true;
 const x=a?.positions,y=b?.positions;
 return !!x&&!!y&&a.floor===b.floor&&x.length===y.length&&x.every((value,index)=>value===y[index]);
}
