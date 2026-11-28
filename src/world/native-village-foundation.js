export const NATIVE_VILLAGE_FOUNDATION=28;

export function copyNativeVillageFoundation(value){
 const entity=value?.entity,buildings=entity?.buildings,props=value?.suppressed,polygons=value?.polygonIds;
 if(value?.version!==1||typeof value.commandId!=='string'||!value.commandId||
    typeof entity?.id!=='string'||!/^village-[1-9]\d*$/.test(entity.id)||
    typeof entity.culture!=='string'||!entity.culture||![entity.x,entity.z,entity.entry?.x,entity.entry?.z].every(Number.isFinite)||
    !Array.isArray(buildings)||!buildings.length||buildings.length>256||
    !Array.isArray(props)||props.length>100000||new Set(props).size!==props.length||props.some(id=>
     typeof id!=='string'||!/^spatial:[0-5]:-?\d+:-?\d+$/.test(id)||id.split(':').slice(2).map(Number).some(n=>!Number.isInteger(n)||n<-2147483648||n>2147483647))||
    !Array.isArray(polygons)||!polygons.length||new Set(polygons).size!==polygons.length||polygons.some(id=>!Number.isInteger(id)||id<1||id>0x7fffffff))
  throw TypeError('Invalid native village foundation');
 const keys=new Set();let solids=0;
 const layout=buildings.map(b=>{
  if(typeof b?.key!=='string'||!b.key||keys.has(b.key)||typeof b.kind!=='string'||
     ![b.x,b.z,b.yaw??0].every(Number.isFinite)||!Array.isArray(b.footprint)||b.footprint.length<3||b.footprint.length>64||
     b.footprint.some(p=>![p?.x,p?.z].every(Number.isFinite)))throw TypeError('Invalid native village building');
  keys.add(b.key);if(b.kind!=='Zona común')solids++;
  return Object.freeze({key:b.key,kind:b.kind,x:b.x,z:b.z,yaw:b.yaw??0,
   footprint:Object.freeze(b.footprint.map(({x,z})=>Object.freeze({x,z})))});
 });
 if(solids!==polygons.length)throw TypeError('Native village footprint count differs from its buildings');
 return Object.freeze({version:1,commandId:value.commandId,entity:Object.freeze({id:entity.id,culture:entity.culture,x:entity.x,z:entity.z,
  entry:Object.freeze({x:entity.entry.x,z:entity.entry.z}),buildings:Object.freeze(layout)}),
  suppressed:Object.freeze([...props].sort()),polygonIds:Object.freeze([...polygons])});
}

export function sameNativeVillageFoundation(a,b){return !!a&&!!b&&JSON.stringify(a)===JSON.stringify(b);}

export function matchesNativeVillageEntity(entity,source){
 if(!entity||!source||entity.id!==source.entity.id)return false;
 return sameNativeVillageFoundation(source,copyNativeVillageFoundation({...source,entity}));
}
