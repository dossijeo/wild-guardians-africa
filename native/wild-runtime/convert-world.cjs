'use strict';
// WGL1 world resources, in selector order. No browser or runtime dependencies.
// node convert-world.cjs --inputs <repository-root>
// node convert-world.cjs <repository-root> <world-output-directory>
const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');
const map=[['sabana','savanna'],['gran-rio','grand_river'],['manglares','mangrove'],['volcanes','volcanoes'],['gran-canon','canyons'],['desierto','desert']];
const args=process.argv.slice(2),inputsOnly=args[0]==='--inputs';
if(!args[0] || (!inputsOnly&&!args[1])) throw Error('Expected root and world output directory, or --inputs root');
const root=path.resolve(inputsOnly?args[1]||'.':args[0]),pub=path.join(root,'public');
const selectorFile=path.join(pub,'content/selector.json'),groundFile=path.join(pub,'content/ground-materials.json');
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const selector=json(selectorFile),grounds=json(groundFile);
if(!Array.isArray(selector.biomes)||selector.biomes.length!==map.length||map.some(([id],i)=>selector.biomes[i].id!==id))throw Error('Selector biome order changed');
function asset(url) {
 if(typeof url!=='string'||!url.startsWith('/assets/'))throw Error('Invalid asset URL '+url);
 const rel=url.slice(1);if(rel.split(/[\\/]/).includes('..'))throw Error('Asset escapes public');
 const file=path.resolve(pub,rel);if(!file.startsWith(pub+path.sep)||!fs.statSync(file).isFile())throw Error('Missing asset '+url);
 return file;
}
function albedo(list) {
 const item=list?.find(t=>t.role==='baseColor');if(!item?.base64?.url)throw Error('Missing baseColor');return asset(item.base64.url);
}
const plans=map.map(([id,key],i)=>{
 const manifest=path.join(pub,`content/biome-${key}.json`),pack=json(manifest),ground=grounds[key];
 if(pack.biomeId!==key||!Array.isArray(pack.assets)||pack.assets.length!==20||!ground?.base||pack.binary?.encoding!=='external-binary')throw Error('Invalid biome '+key);
 const base=albedo(pack.textures),sets=(pack.textureSets??[]).map(albedo),used=new Set();
 for(const a of pack.assets){
  if(!a.lods?.[0])throw Error('Missing LOD0 '+key);
  const t=a.textureSet===undefined?base:sets[a.textureSet];if(!t)throw Error('Invalid texture set '+key);used.add(t);
 }
 return {id,key,index:i,manifest,pack,binary:asset(pack.binary.url),ground:asset(ground.base),base,sets,used:[...used]};
});
const inputs=[__filename,selectorFile,groundFile,...plans.flatMap(p=>[p.manifest,p.binary,p.ground,...p.used])];
if(inputsOnly){console.log(JSON.stringify([...new Set(inputs)]));return;}
const dest=path.resolve(args[1]),sharp=createRequire(path.join(root,'package.json'))('sharp');
sharp.concurrency(1);
function geometry(buffer,lod,removed,name) {
 function view(d,type) {
  const size=type==='<u2'?2:4;
  if(!d||d.type!==type||!Number.isSafeInteger(d.offset)||d.offset<0||!Number.isSafeInteger(d.count)||d.count<0||d.offset+size*d.count>buffer.length)throw Error('Invalid '+type+' descriptor '+name);
  return d;
 }
 const p=view(lod.position,'<f4'),n=view(lod.normal,'<f4'),uv=view(lod.uv,'<f4');
 const idx=view(lod.index,lod.index?.type);
 if(!['<u2','<u4'].includes(idx.type)||!p.count||p.count%3||n.count!==p.count||uv.count!==p.count/3*2||!idx.count||idx.count%3)throw Error('Invalid geometry counts '+name);
 const vertices=Buffer.alloc(p.count/3*32),bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
 for(let v=0;v<p.count/3;v++) {
  const values=[0,1,2].map(j=>buffer.readFloatLE(p.offset+(v*3+j)*4))
   .concat([0,1,2].map(j=>buffer.readFloatLE(n.offset+(v*3+j)*4)))
   .concat([0,1].map(j=>buffer.readFloatLE(uv.offset+(v*2+j)*4)));
  for(let j=0;j<8;j++){const f=values[j];if(!Number.isFinite(f))throw Error('Nonfinite vertex '+name);vertices.writeFloatLE(f,v*32+j*4);if(j<3){bounds[j]=Math.min(bounds[j],f);bounds[j+3]=Math.max(bounds[j+3],f);}}
 }
 const remove=new Set(removed??[]);
 if(remove.size!==(removed??[]).length||[...remove].some(t=>!Number.isInteger(t)||t<0||t>=idx.count/3))throw Error('Invalid cleanup '+name);
 const indices=Buffer.alloc((idx.count-remove.size*3)*4);let destOffset=0;
 for(let triangle=0;triangle<idx.count/3;triangle++) {
  for(let corner=0;corner<3;corner++) {
   const k=triangle*3+corner,at=idx.offset+k*(idx.type==='<u2'?2:4);
   const value=idx.type==='<u2'?buffer.readUInt16LE(at):buffer.readUInt32LE(at);
   if(value>=p.count/3)throw Error('Index out of bounds '+name);
   if(!remove.has(triangle)){indices.writeUInt32LE(value,destOffset);destOffset+=4;}
  }
 }
 if(!indices.length)throw Error('Empty mesh after cleanup '+name);
 return {vertices,indices,bounds};
}
function groundGeometry() {
 const values=[-.5,0,-.5, 0,1,0, 0,0, .5,0,-.5, 0,1,0, 1,0, 0,0,.5, 0,1,0, .5,1];
 const vertices=Buffer.alloc(96);values.forEach((v,i)=>vertices.writeFloatLE(v,i*4));
 const indices=Buffer.alloc(12);[0,2,1].forEach((v,i)=>indices.writeUInt32LE(v,i*4));
 return {vertices,indices,bounds:[-.5,0,-.5,.5,0,.5]};
}
async function make(plan) {
 const data=fs.readFileSync(plan.binary),textures=[],ids=new Map(),meshes=[];
 async function texture(file,ground=false) {
  const key=file+(ground?':ground':':albedo');if(ids.has(key))return ids.get(key);
  const image=sharp(file).resize(ground?{width:1024,height:1024,fit:'fill'}:{width:2048,height:2048,fit:'inside',withoutEnlargement:true});
  const {data:rgba,info}=await image.toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true});
  // Sharp may report premultiplied processing during resize; its returned
  // RGBA pixels are unpremultiplied again, verified by the alpha fixture.
  if(info.channels!==4||!info.width||!info.height||info.width>2048||info.height>2048||rgba.length!==info.width*info.height*4)throw Error('Invalid albedo '+file);
  const id=textures.length;textures.push({width:info.width,height:info.height,data:rgba});ids.set(key,id);return id;
 }
 for(let slot=0;slot<20;slot++) {
  const a=plan.pack.assets[slot],file=a.textureSet===undefined?plan.base:plan.sets[a.textureSet];
  const mesh=geometry(data,a.lods[0],a.geometryCleanup?.removedTriangles?.[0],`${plan.key}:${slot}`);
  meshes.push({name:`prop:${slot}`,textureId:await texture(file),...mesh});
 }
 meshes.push({name:'ground',textureId:await texture(plan.ground,true),...groundGeometry()});
 const header=Buffer.alloc(24+meshes.length*96+textures.length*16),payload=[];
 header.write('WGL1',0,'ascii');header.writeUInt32LE(1,4);header.writeUInt32LE(meshes.length,8);header.writeUInt32LE(textures.length,12);header.writeUInt32LE(0,20);
 let offset=header.length;
 for(let i=0;i<meshes.length;i++){
  const m=meshes[i],at=24+i*96;if(Buffer.byteLength(m.name,'ascii')>=48)throw Error('Invalid name');
  header.write(m.name,at,'ascii');header.writeUInt32LE(m.textureId,at+48);header.writeUInt32LE(m.vertices.length/32,at+52);header.writeUInt32LE(m.indices.length/4,at+56);
  header.writeUInt32LE(offset,at+60);payload.push(m.vertices);offset+=m.vertices.length;
  header.writeUInt32LE(offset,at+64);payload.push(m.indices);offset+=m.indices.length;
  m.bounds.forEach((v,j)=>header.writeFloatLE(v,at+68+j*4));
 }
 for(let i=0;i<textures.length;i++){
  const t=textures[i],at=24+meshes.length*96+i*16;header.writeUInt32LE(t.width,at);header.writeUInt32LE(t.height,at+4);header.writeUInt32LE(offset,at+8);header.writeUInt32LE(t.data.length,at+12);payload.push(t.data);offset+=t.data.length;
 }
 if(offset>120*1024*1024)throw Error('WGL exceeds 120 MiB: '+plan.key);
 header.writeUInt32LE(offset,16);const file=path.join(dest,`biome${plan.index}.wgl`);fs.writeFileSync(file,Buffer.concat([header,...payload],offset));
 console.log(JSON.stringify({biome:plan.key,file,meshes:meshes.length,textures:textures.length,bytes:offset}));
}
(async()=>{fs.mkdirSync(dest,{recursive:true});for(const plan of plans)await make(plan);})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
