// Offline conversion of the actual library meshes to WGL1; no browser runtime.
// node convert-labs.cjs <repository-root> <output-file>
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');

// The gate assets are welded. Cut in the original coordinate system with
// the same planes as the engine's triangle calibration, interpolating the
// complete vertex at a cut so both sides keep their UVs and shading.
function separateLeaf(source,leaf) {
 const frame=[],panel=[];
 const planes=[[0,leaf.left,1],[0,leaf.right,-1],[1,leaf.top,-1]];
 function emit(list,poly) {
  for(let i=2;i<poly.length;i++) {
   const a=poly[0],b=poly[i-1],c=poly[i];
   const p=b[0]-a[0],q=b[1]-a[1],r=b[2]-a[2],x=c[0]-a[0],y=c[1]-a[1],z=c[2]-a[2];
   if(Math.hypot(q*z-r*y,r*x-p*z,p*y-q*x)>1e-12)list.push(a,b,c);
  }
 }
 const {vertices,indices}=source;
 const vertex=i=>Array.from({length:8},(_,k)=>vertices.readFloatLE(i*32+4*k));
 for(let pos=0;pos<indices.length;pos+=12) {
  let poly=[0,4,8].map(off=>vertex(indices.readUInt32LE(pos+off)));
  for(const [axis,limit,sign] of planes) {
   const inside=[],outside=[];
   for(let i=0;i<poly.length;i++) {
    const a=poly[i],b=poly[(i+1)%poly.length],da=sign*(a[axis]-limit),db=sign*(b[axis]-limit);
    (da>=0?inside:outside).push(a);
    if(da*db<0) {
     const cut=a.map((v,k)=>v+(b[k]-v)*da/(da-db));
     inside.push(cut);outside.push(cut);
    } else if(da===0)outside.push(a);
   }
   if(outside.some(v=>sign*(v[axis]-limit)<0))emit(frame,outside);
   poly=inside;
   if(poly.length<3)break;
  }
  emit(panel,poly);
 }
 function indexed(name,points) {
  if(!points.length)throw Error('Empty gate part '+name);
  const bytes=Buffer.alloc(points.length*32),index=Buffer.alloc(points.length*4);
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],ids=new Map();
  for(let i=0;i<points.length;i++) {
   const dest=ids.size*32;
   for(let k=0;k<8;k++)bytes.writeFloatLE(points[i][k],dest+k*4);
   const id=bytes.toString('hex',dest,dest+32);
   if(!ids.has(id)) {
    ids.set(id,ids.size);
    for(let k=0;k<3;k++) {
     const v=bytes.readFloatLE(dest+k*4);
     min[k]=Math.min(min[k],v);max[k]=Math.max(max[k],v);
    }
   }
   index.writeUInt32LE(ids.get(id),i*4);
  }
  return {name,vertices:bytes.subarray(0,ids.size*32),indices:index,textureId:source.textureId,bounds:[...min,...max]};
 }
 return [indexed(source.name,frame),indexed(source.name+'_hoja',panel)];
}

// This export has several double-sided floor skins within millimetres of each
// other. Keep the top fan (9717..9723) and close its missing rear sector with
// the same UV island. Triangle and vertex numbers belong only to this GLB.
function mapungubweSurfaces(mesh,url) {
 if(mesh.name!=='house:mapungubwe' ||
    url!=='/assets/2bf77d78c1ab2eb9d1c4f04a3e8328c422fcb576ccd5d083e13796e4072ccdea.glb')return;
 const {indices,vertices}=mesh;
 const triangles=(first,end)=>indices.subarray(first*12,end*12);
 const rear=Buffer.alloc(12);
 [14069,14070,14068].forEach((id,i)=>rear.writeUInt32LE(id,i*4));
 mesh.indices=Buffer.concat([
  triangles(0,6),triangles(7,275),triangles(276,745),
  // Under the right arch, 1265..1267 duplicate the wooden panel in reverse.
  // Keep the original front (1264, 1268) and the separate inner wall.
  triangles(759,1265),triangles(1268,5735),
  triangles(5750,9712),triangles(9717,9724),rear,indices.subarray(9724*12)
 ]);
 // These perimeter vertices belong only to the floor, but the exporter
 // averaged their normals with vertical walls. Keep positions and UVs intact.
 for(const id of [14055,14057,14060,14061,14063,14066,14068,14069,14070]){
  vertices.writeFloatLE(0,id*32+12);
  vertices.writeFloatLE(1,id*32+16);
  vertices.writeFloatLE(0,id*32+20);
 }
}

async function main(){
 const [rootArg,output]=process.argv.slice(2);
 if(!rootArg||!output)throw Error('Usage: convert-labs.cjs <repository-root> <output-file>');
 const root=path.resolve(rootArg),sharp=createRequire(path.join(root,'package.json'))('sharp');
 sharp.concurrency(1);
 const readJSON=name=>JSON.parse(fs.readFileSync(path.join(root,'public',name),'utf8'));
 const asset=url=>{
  if(typeof url!=='string'||!/^\/assets\/[a-f0-9]+\.(?:glb|bin|jpg|webp|png)$/.test(url))throw Error('Invalid public asset '+url);
  return path.join(root,'public',url.slice(1));
 };
 const models=readJSON('content/models.json'),crop=models.find(x=>x.source?.includes('Cultivos'));
 const walls=readJSON('library/walls/bastion-assets.json');
 const buildings=readJSON('content/destruction.json').buildings;
 if(!crop||!walls.pieces||!Array.isArray(buildings)||buildings.length!==5)throw Error('Missing library manifests');
 const meshes=[],textures=[],textureCache=new Map();
 async function texture(key,input){
  if(textureCache.has(key))return textureCache.get(key);
  const {data,info}=await sharp(input).resize({width:1024,height:1024,fit:'inside',withoutEnlargement:true}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  if(info.channels!==4||!info.width||!info.height||data.length!==info.width*info.height*4)throw Error('Invalid texture '+key);
  const id=textures.length;textures.push({width:info.width,height:info.height,data});textureCache.set(key,id);return id;
 }
 function glb(url){
  const bytes=fs.readFileSync(asset(url));
  if(bytes.length<28||bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw Error('Invalid GLB '+url);
  const len=bytes.readUInt32LE(12);if(bytes.toString('ascii',16,20)!=='JSON'||20+len+8>bytes.length)throw Error('Invalid GLB header');
  const doc=JSON.parse(bytes.toString('utf8',20,20+len)),binStart=20+len+8;
  if(bytes.toString('ascii',binStart-4,binStart-1)!=='BIN'||doc.extensionsRequired?.includes('EXT_meshopt_compression'))throw Error('Unsupported GLB buffer '+url);
  function view(id){const v=doc.bufferViews[id];if(!v||v.buffer!==0||v.extensions?.EXT_meshopt_compression)throw Error('Unsupported buffer view');const start=binStart+(v.byteOffset||0),end=start+v.byteLength;if(end>bytes.length)throw Error('Buffer outside GLB');return {v,start,end};}
  function accessor(id,expected){
   const a=doc.accessors[id];if(!a||a.type!==expected||a.sparse)throw Error('Unsupported accessor');
   const {v,start,end}=view(a.bufferView),components=expected==='VEC4'?4:expected==='VEC3'?3:expected==='VEC2'?2:1;
   const size=({5126:4,5125:4,5123:2,5121:1})[a.componentType];if(!size)throw Error('Unsupported component type');
   const stride=v.byteStride||components*size,base=start+(a.byteOffset||0);
   if(stride<components*size||base+(a.count-1)*stride+components*size>end)throw Error('Accessor out of bounds');
   function get(i,k=0){const at=base+i*stride+k*size;switch(a.componentType){case 5126:return bytes.readFloatLE(at);case 5125:return bytes.readUInt32LE(at);case 5123:return bytes.readUInt16LE(at);default:return bytes[at];}}
   return {count:a.count,get};
  }
  function imageFor(material){
   const id=doc.materials?.[material]?.pbrMetallicRoughness?.baseColorTexture?.index;
   if(id==null)throw Error('Material without albedo in '+url);
   const tex=doc.textures[id],source=tex.extensions?.EXT_texture_webp?.source??tex.source,img=doc.images[source];
   if(!img||img.uri)throw Error('Unsupported external image');const v=view(img.bufferView);return {key:url+':'+source,bytes:bytes.subarray(v.start,v.end)};
  }
  return {doc,accessor,imageFor};
 }
 function append(name,p,n,uv,index,textureId){
  if(!p.count||p.count!==n.count||p.count!==uv.count||!index.count||index.count%3||p.count>2000000)throw Error('Invalid mesh '+name);
  const vertices=Buffer.alloc(p.count*32),indices=Buffer.alloc(index.count*4),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<p.count;i++){
   const values=[p.get(i,0),p.get(i,1),p.get(i,2),n.get(i,0),n.get(i,1),n.get(i,2),uv.get(i,0),uv.get(i,1)];
   for(let j=0;j<8;j++){const v=values[j];if(!Number.isFinite(v))throw Error('Nonfinite mesh '+name);vertices.writeFloatLE(v,i*32+j*4);if(j<3){lo[j]=Math.min(lo[j],v);hi[j]=Math.max(hi[j],v);}}
  }
  for(let i=0;i<index.count;i++){const x=index.get(i);if(x>=p.count)throw Error('Index out of bounds '+name);indices.writeUInt32LE(x,i*4);}
  if(Buffer.byteLength(name,'ascii')>=48)throw Error('Mesh name too long');
  meshes.push({name,vertices,indices,textureId,bounds:[...lo,...hi]});
 }
 async function glbMesh(g,primitive,name,url){
  if(primitive.mode!=null&&primitive.mode!==4)throw Error('Unsupported primitive '+name);
  const image=g.imageFor(primitive.material),t=await texture(image.key,image.bytes);
  append(name,g.accessor(primitive.attributes.POSITION,'VEC3'),g.accessor(primitive.attributes.NORMAL,'VEC3'),
   g.accessor(primitive.attributes.TEXCOORD_0,'VEC2'),g.accessor(primitive.indices,'SCALAR'),t);
  mapungubweSurfaces(meshes[meshes.length-1],url);
 }
 const cg=glb(crop.url);
 for(const node of cg.doc.nodes||[]){
  if(node.mesh==null||!node.extras?.crop||!node.extras?.stage)continue;
  const primitives=cg.doc.meshes[node.mesh].primitives;if(primitives.length!==1)throw Error('Unexpected crop primitive count');
  await glbMesh(cg,primitives[0],`crop:${node.extras.crop}:${node.extras.stage}`,crop.url);
 }
 if(meshes.length!==40)throw Error('Expected 40 original crop stages, got '+meshes.length);
 // cropPS omits the alpha test. Reject incompatible source art before packing it.
 for(const id of new Set(meshes.map(m=>m.textureId))){
  const {data}=textures[id];
  for(let i=3;i<data.length;i+=4)if(data[i]!==255)throw Error('Opaque crop albedo required for cropPS');
 }
 for(const b of buildings){const g=glb(b.url);if(g.doc.meshes?.length!==1||g.doc.meshes[0].primitives.length!==1)throw Error('Unsupported building '+b.culture);await glbMesh(g,g.doc.meshes[0].primitives[0],`house:${b.culture}`,b.url);}
 const wallTexture=await texture(walls.texture,fs.readFileSync(asset(walls.texture)));
 function binary(ref){if(ref?.encoding!=='external-binary'||!ref.url)throw Error('Unsupported wall binary');return fs.readFileSync(asset(ref.url));}
 function raw(buffer,components,kind){const size=kind==='f'?4:2;if(buffer.length%(components*size))throw Error('Invalid wall array');return {count:buffer.length/(components*size),get:(i,k=0)=>kind==='f'?buffer.readFloatLE((i*components+k)*4):buffer.readUInt16LE((i*components+k)*2)};}
 for(const [id,p] of Object.entries(walls.pieces))append(`wall:${id}`,raw(binary(p.p),3,'f'),raw(binary(p.n),3,'f'),raw(binary(p.uv),2,'f'),raw(binary(p.i),1,'u'),wallTexture);
 if(Object.keys(walls.pieces).length!==20)throw Error('Expected 20 wall variants');
 const {leaves}=JSON.parse(fs.readFileSync(path.join(root,'content/manifests/gate-leaf-calibration.json'),'utf8'));
 for(const [id,leaf] of Object.entries(leaves)) {
  const idx=meshes.findIndex(m=>m.name==='wall:'+id+'_puerta');
  if(idx<0)throw Error('Missing calibrated gate '+id);
  const [frame,panel]=separateLeaf(meshes[idx],leaf);
  meshes[idx]=frame;
  meshes.push(panel);
 }
 // Match the defocused landscape and three-stop veil in Wild UI labs/studio.js.
 const studio = await sharp(path.join(root, 'public/menu/art/sanctuary-valley-v1.png'))
   .resize(688, 408, {fit:'fill'}).blur(8).extract({left:24,top:24,width:640,height:360})
   .ensureAlpha().raw().toBuffer();
 const stops = [[0x1c,0x13,0x0e,0xef],[0x36,0x19,0x08,0x55],[0x19,0x0e,0x09,0xdd]];
 for (let y=0;y<360;y++) {
   const v=(y+.5)/360, i=v<.38?0:1, t=i?(v-.38)/.62:v/.38;
   const tint=stops[i].map((c,k)=>c*(1-t)+stops[i+1][k]*t);
   const opacity=tint[3]/255;
   for(let p=640*y*4;p<640*(y+1)*4;p+=4){
     for(let k=0;k<3;k++)studio[p+k]=Math.round(studio[p+k]*(1-opacity)+tint[k]*opacity);
     studio[p+3]=255;
   }
 }
 textures.push({data:studio,width:640,height:360});
 // Keep all pre-existing mesh indices stable for the gallery and garden.
 const catalogue=readJSON('content/crop-bridges.json');
 if(catalogue.recipeVersion!==4)throw Error('Expected CULT V4 bridges');
 const bridges=require('./crop-bridges.cjs');
 const balance=JSON.parse(fs.readFileSync(path.join(root,'content/balance/balance_confirmado.json'),'utf8'));
 const dimensions=bridges.dimensions(cg.doc,balance.crops);
 if(!fs.readFileSync(path.join(__dirname,'shaders/crop-pose.hlsli'),'utf8').replaceAll('\r','').includes(dimensions))
   throw Error('Update cropStages in crop-pose.hlsli with crop-bridges.cjs dimensions');
 bridges.appendBridges(glb(catalogue.bakedAsset),meshes,append);
 // Header 24 bytes; each mesh 96 bytes, each texture 16 bytes, LE offsets absolute.
 const header=Buffer.alloc(24+meshes.length*96+textures.length*16);header.write('WGL1');header.writeUInt32LE(1,4);header.writeUInt32LE(meshes.length,8);header.writeUInt32LE(textures.length,12);
 header.writeUInt32LE(textures.length,20); // one-based studio texture index
 let offset=header.length;const payload=[];
 for(let i=0;i<meshes.length;i++){
  const m=meshes[i],at=24+i*96;header.write(m.name,at,'ascii');header.writeUInt32LE(m.textureId,at+48);header.writeUInt32LE(m.vertices.length/32,at+52);header.writeUInt32LE(m.indices.length/4,at+56);
  header.writeUInt32LE(offset,at+60);payload.push(m.vertices);offset+=m.vertices.length;header.writeUInt32LE(offset,at+64);payload.push(m.indices);offset+=m.indices.length;
  m.bounds.forEach((v,j)=>header.writeFloatLE(v,at+68+j*4));
 }
 for(let i=0;i<textures.length;i++){const t=textures[i],at=24+meshes.length*96+i*16;header.writeUInt32LE(t.width,at);header.writeUInt32LE(t.height,at+4);header.writeUInt32LE(offset,at+8);header.writeUInt32LE(t.data.length,at+12);payload.push(t.data);offset+=t.data.length;}
 if(offset>120*1024*1024)throw Error('WGL exceeds 120 MiB: '+offset);
 header.writeUInt32LE(offset,16);fs.mkdirSync(path.dirname(path.resolve(output)),{recursive:true});fs.writeFileSync(output,Buffer.concat([header,...payload],offset));
 console.log(`WGL1 meshes=${meshes.length} textures=${textures.length} bytes=${offset}`);
}
main().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
