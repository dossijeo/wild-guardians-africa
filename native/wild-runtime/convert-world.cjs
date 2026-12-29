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
function asset(url,prefix='/assets/') {
 if(typeof url!=='string'||!url.startsWith(prefix))throw Error('Invalid asset URL '+url);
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
 const materials=pack.assets.map(a=>{
  if(!a.lods?.[0])throw Error('Missing LOD0 '+key);
  // One source of color per mesh. Resolve corner seams offline so the two
  // graphics APIs consume the same UVs without a second sampler or draw.
  const near=a.nearTextures;
  if(near?.textures?.baseColor){
   const file=url=>asset(url,'/content/trees-near/');
   return {color:file(near.textures.baseColor),corners:file(near.cornerUV)};
  }
  return {color:albedo(a.textureSet===undefined?pack.textures:pack.textureSets?.[a.textureSet])};
 });
 const used=materials.flatMap(v=>v.corners?[v.color,v.corners]:[v.color]);
 return {id,key,index:i,manifest,pack,binary:asset(pack.binary.url),ground:asset(ground.base),materials,used};
});
const blades=asset('/assets/visual-lab/continuous-grass/modules.json');
const yardFiles=['webgpu-savanna-yard.js','webgpu-village-yard.js'].map(x=>path.join(root,'src/rendering',x));
const inputs=[__filename,selectorFile,groundFile,blades,...yardFiles,...plans.flatMap(p=>[p.manifest,p.binary,p.ground,...p.used])];
if(inputsOnly){console.log(JSON.stringify([...new Set(inputs)]));return;}
const dest=path.resolve(args[1]),sharp=createRequire(path.join(root,'package.json'))('sharp');
sharp.concurrency(1);
function geometry(buffer,lod,removed,name,corners) {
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
 if(corners && corners.length!==idx.count*8)throw Error('Invalid corner UV count '+name);
 const remap=corners?new Map():null,split=corners?Buffer.allocUnsafe(idx.count*32):null;
 const indices=Buffer.alloc((idx.count-remove.size*3)*4);let destOffset=0;
 for(let triangle=0;triangle<idx.count/3;triangle++) {
  for(let corner=0;corner<3;corner++) {
   const k=triangle*3+corner,at=idx.offset+k*(idx.type==='<u2'?2:4);
   const value=idx.type==='<u2'?buffer.readUInt16LE(at):buffer.readUInt32LE(at);
   if(value>=p.count/3)throw Error('Index out of bounds '+name);
   if(remove.has(triangle))continue;
   let vertex=value;
   if(corners){
    // Cleanup indices refer to the unfiltered triangles. Read by original
    // corner, even when an earlier triangle has been removed.
    const u=corners.readFloatLE(k*8),v=corners.readFloatLE(k*8+4);
    if(!Number.isFinite(u)||!Number.isFinite(v))throw Error('Invalid corner UV '+name);
    const key=value+':'+u+':'+v;
    vertex=remap.get(key);
    if(vertex===undefined){
     vertex=remap.size;remap.set(key,vertex);
     vertices.copy(split,vertex*32,value*32,value*32+24);
     corners.copy(split,vertex*32+24,k*8,k*8+8);
    }
   }
   indices.writeUInt32LE(vertex,destOffset);destOffset+=4;
  }
 }
 if(!indices.length)throw Error('Empty mesh after cleanup '+name);
 return {vertices:split?split.subarray(0,remap.size*32):vertices,indices,bounds};
}
// Reuse the two geometry factories and per-biome palette at build time.
const yardModule={exports:{}};
const yardCode=createRequire(path.join(root,'package.json'))('esbuild').buildSync({
 stdin:{contents:"export {vergeShapes} from './src/rendering/webgpu-savanna-yard.js';export {yardProfiles} from './src/rendering/webgpu-village-yard.js';",resolveDir:root},
 bundle:true,platform:'node',format:'cjs',write:false,define:{'import.meta.env':'{}','import.meta.url':'"file:///yard"'}
});
new Function('module','exports','require',yardCode.outputFiles[0].text)(yardModule,yardModule.exports,require);
function yardGeometry({p,tints}) {
 // These two unlit meshes use the second float3 for the authored linear tint.
 const count=p.length/3,vertices=Buffer.alloc(count*32),indices=Buffer.alloc(count*4);
 if(!count||count%3||tints.length!==p.length)throw Error('Invalid verge shape');
 const bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
 for(let i=0;i<count;i++){
   for(let j=0;j<3;j++){
    const v=p[3*i+j];
    vertices.writeFloatLE(v,32*i+4*j);
    vertices.writeFloatLE(tints[3*i+j],32*i+12+4*j);
    bounds[j]=Math.min(bounds[j],v);bounds[3+j]=Math.max(bounds[3+j],v);
   }
   indices.writeUInt32LE(i,4*i);
 }
 return {vertices,indices,bounds};
}
function groundGeometry() {
 // The ground entry carries the authored clump, using the same atlas as the soil.
 const {position,normal,uv,index}=json(blades).refined;
 const count=position.length/3, bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
 if(!count||normal.length!==count*3||uv.length!==count*2||!index.length||index.length%3)
   throw Error('Invalid grass module');
 const vertices=Buffer.alloc(count*32),indices=Buffer.alloc(index.length*4);
 for(let i=0;i<count;i++){
   for(let j=0;j<3;j++){
     const v=position[i*3+j];
     bounds[j]=Math.min(bounds[j],v);bounds[3+j]=Math.max(bounds[3+j],v);
     vertices.writeFloatLE(v,32*i+4*j);
     vertices.writeFloatLE(normal[i*3+j],32*i+12+4*j);
   }
   vertices.writeFloatLE(uv[i*2],32*i+24);
   vertices.writeFloatLE(uv[i*2+1],32*i+28);
 }
 index.forEach((v,i)=>{
   if(!Number.isInteger(v)||v<0||v>=count)throw Error('Invalid grass index');
   indices.writeUInt32LE(v,i*4);
 });
 return {vertices,indices,bounds};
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
  const data=process.env.WILD_ANDROID_ASTC ? await require('./android/astc/encode.cjs').world(sharp,rgba,info.width,info.height) : ground?rgba:require('./world-atlas.cjs').encodeAtlas(rgba,info.width,info.height);
  const id=textures.length;textures.push({width:info.width,height:info.height,data});ids.set(key,id);return id;
 }
 for(let slot=0;slot<20;slot++) {
  const a=plan.pack.assets[slot],{color:file,corners}=plan.materials[slot];
  const mesh=geometry(data,a.lods[0],a.geometryCleanup?.removedTriangles?.[0],plan.key+':'+slot,
                      corners&&fs.readFileSync(corners));
  meshes.push({name:`prop:${slot}`,textureId:await texture(file),...mesh});
 }
 const textureId=await texture(plan.ground,true);
 meshes.push({name:'ground',textureId,...groundGeometry()});
 const {yardProfiles,vergeShapes}=yardModule.exports;
 const [tuft,verge]=vergeShapes(yardProfiles[plan.key]);
 meshes.push({name:'tuft',textureId,...yardGeometry(tuft)},{name:'verge',textureId,...yardGeometry(verge)});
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
 header.writeUInt32LE(offset,16);const file=path.join(dest,`biome${plan.index}.wgl`);require('./world-atlas.cjs').publish(file,Buffer.concat([header,...payload],offset));
 console.log(JSON.stringify({biome:plan.key,file,meshes:meshes.length,textures:textures.length,bytes:offset}));
}
(async()=>{fs.mkdirSync(dest,{recursive:true});for(const plan of plans)await make(plan);})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
