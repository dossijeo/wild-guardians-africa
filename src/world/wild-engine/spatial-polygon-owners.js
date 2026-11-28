const ownerKey=({kind,entityId,buildingKey})=>JSON.stringify([kind,entityId,buildingKey??null]);
const compare=(a,b)=>a<b?-1:a>b?1:0;

export function sortSpatialPolygonOwners(rows){
  return rows.map(({kind,entityId,buildingKey,polygonId})=>({kind,entityId,
    ...(kind==='village'?{buildingKey}:{}),polygonId})).sort((a,b)=>compare(ownerKey(a),ownerKey(b)));
}

export function validateSpatialPolygonOwners(rows,state){
  if(!Array.isArray(rows)||!Array.isArray(state?.polygons)||rows.length!==state.polygons.length)
    throw TypeError('Native polygon owners are incomplete');
  const polygons=new Map(state.polygons.map(row=>[row.id,row]));
  const owners=new Set(),ids=new Set();
  for(const row of rows){
    if(!row||!['village','center','shield'].includes(row.kind)||typeof row.entityId!=='string'||!row.entityId||
       (row.kind==='village'?typeof row.buildingKey!=='string'||!row.buildingKey:row.buildingKey!==undefined)||
       !Number.isInteger(row.polygonId)||ids.has(row.polygonId)||owners.has(ownerKey(row))||
       polygons.get(row.polygonId)?.passMask!==(row.kind==='shield'?1:0))
      throw TypeError('Invalid native polygon owner');
    ids.add(row.polygonId);owners.add(ownerKey(row));
  }
  return rows;
}

// Bootstrap has built provisional footprints from Game on an unpublished core.
// Restore the saved allocation only when each owner names precisely that shape.
export function prepareSpatialPolygonOwnerRestore(actual,saved,provisional,expected){
  validateSpatialPolygonOwners(provisional,actual);
  validateSpatialPolygonOwners(expected,saved);
  if(provisional.length!==expected.length||saved.nextPolygonId<actual.nextPolygonId)
    throw Error('Native polygon allocation differs from Game');
  const byOwner=new Map(expected.map(row=>[ownerKey(row),row.polygonId]));
  const canonical=new Map(actual.polygons.map(polygon=>[polygon.id,polygon]));
  const savedById=new Map(saved.polygons.map(polygon=>[polygon.id,polygon]));
  const remap=new Map(),nativeCenters=new Map(),polygons=[];
  for(const owner of provisional){
    const id=byOwner.get(ownerKey(owner)),source=canonical.get(owner.polygonId),target=savedById.get(id);
    if(!target||source.passMask!==target.passMask||source.points.length!==target.points.length||
       source.points.some(({x,z},i)=>x!==target.points[i].x||z!==target.points[i].z))
      throw Error('Native polygon footprint differs from Game');
    remap.set(owner.polygonId,id);
    polygons.push({...source,id});
    if(owner.kind==='center'){
      const value=Number(/^structure-([1-9][0-9]*)$/.exec(owner.entityId)?.[1]);
      if(!Number.isSafeInteger(value)||value>0x7fffffff)throw Error('Invalid native work center owner');
      nativeCenters.set(id,value);
    }
  }
  polygons.sort((a,b)=>a.id-b.id);
  return {polygons,remap,nativeCenters};
}
