// The active terrain rectangle is finite even though the generated world is not.
// Keep this calculation independent of Three so simulation-only runs can use
// the same default region before a renderer supplies its actual camera region.
export function activeChunkRegion(eye,quality='media',rangeOverride=null){
  if(rangeOverride!==null&&(!Number.isInteger(rangeOverride)||rangeOverride<1||rangeOverride>3))throw Error('Invalid active chunk radius');
  const cx=Math.floor((eye.x+24)/48),cz=Math.floor((eye.z+24)/48),range=rangeOverride??(quality==='alta'?3:2);
  return {cx,cz,range,bounds:[(cx-range)*48-24,(cz-range)*48-24,(cx+range)*48+24,(cz+range)*48+24]};
}

// A remote camera can be watching another settlement across a river. Test
// exterior access around the defended area, without loading the intervening
// rectangle. The native route and footprint checks still require resident land.
export function raidExteriorBounds(active,box){
  if(!active||!box||active[0]<=box[0]&&active[1]<=box[1]&&active[2]>=box[2]&&active[3]>=box[3])return active;
  return [box[0]-48,box[1]-48,box[2]+48,box[3]+48];
}

export function validActiveBounds(bounds){
  return Array.isArray(bounds)&&bounds.length===4&&bounds.every(Number.isFinite)&&bounds[2]>bounds[0]&&bounds[3]>bounds[1];
}
