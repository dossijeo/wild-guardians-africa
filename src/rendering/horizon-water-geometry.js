// The native river is a continuous strip, including the near chunks. Keep
// only its exterior for the WebGPU horizon so it can share the river material
// without sampling or writing depth in the resident channel a second time.
export function exteriorHorizonWater(vertices,{cx,cz,bounds}){
 const planes=[[0,bounds[0]-cx*48,1],[0,bounds[2]-cx*48,-1],
               [2,bounds[1]-cz*48,1],[2,bounds[3]-cz*48,-1]];
 const output=[];
 for(let offset=0;offset<vertices.length;offset+=27){
  let inside=[0,9,18].map(i=>vertices.subarray(offset+i,offset+i+9));
  for(const [axis,edge,sign] of planes){
   if(!inside.length)break;
   const next=[],outside=[];
   let previous=inside.at(-1),a=(previous[axis]-edge)*sign;
   for(const point of inside){
    const b=(point[axis]-edge)*sign;
    if(a*b<0){
     const t=a/(a-b),hit=previous.map((v,i)=>v+(point[i]-v)*t);
     hit[axis]=edge;next.push(hit);outside.push(hit);
    }
    if(b>=0)next.push(point);
    if(b<=0)outside.push(point);
    previous=point;a=b;
   }
   for(let i=1;i+1<outside.length;i++)output.push(...outside[0],...outside[i],...outside[i+1]);
   inside=next;
  }
 }
 return Float32Array.from(output);
}
