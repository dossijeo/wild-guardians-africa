// Extract four authored maize bridges and five stage metadata pairs.
// node convert-morph.cjs <repository-root> <output-directory>
'use strict';
const fs=require('node:fs');const path=require('node:path');
const [rootArg,outArg]=process.argv.slice(2);if(!rootArg||!outArg)throw Error('Expected root and output directory');
const root=path.resolve(rootArg==='--inputs'?outArg:rootArg),pub=path.join(root,'public');
const json=name=>JSON.parse(fs.readFileSync(path.join(pub,name),'utf8'));
function asset(url){if(!/^\/assets\/[a-f0-9]+\.glb$/.test(url))throw Error('Invalid GLB URL');return path.join(pub,url.slice(1));}
function openGLB(url){
 const bytes=fs.readFileSync(asset(url));if(bytes.length<28||bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw Error('Invalid GLB');
 const n=bytes.readUInt32LE(12);if(bytes.toString('ascii',16,20)!=='JSON'||20+n+8>bytes.length)throw Error('Invalid JSON chunk');
 const doc=JSON.parse(bytes.toString('utf8',20,20+n)),start=20+n+8;
 if(bytes.toString('ascii',start-4,start-1)!=='BIN')throw Error('Missing binary chunk');
 function accessor(id,type){
  const a=doc.accessors[id],v=doc.bufferViews[a?.bufferView],components=type==='VEC4'?4:type==='VEC3'?3:type==='VEC2'?2:1;
  if(!a||!v||a.type!==type||a.sparse||v.buffer!==0||v.extensions?.EXT_meshopt_compression)throw Error('Unsupported accessor');
  const size=({5126:4,5125:4,5123:2})[a.componentType];if(!size||(type!=='SCALAR'&&a.componentType!==5126))throw Error('Unsupported component');
  const base=start+(v.byteOffset||0)+(a.byteOffset||0),stride=v.byteStride||components*size,end=start+(v.byteOffset||0)+v.byteLength;
  if(stride<components*size||base+(a.count-1)*stride+components*size>end||end>bytes.length)throw Error('Accessor bounds');
  return {count:a.count,get(i,k=0){const at=base+i*stride+k*size;return a.componentType===5126?bytes.readFloatLE(at):a.componentType===5125?bytes.readUInt32LE(at):bytes.readUInt16LE(at);}};
 }
 return {doc,accessor};
}
const catalog=json('content/models.json'),crop=catalog.find(x=>x.source?.includes('Cultivos'));
const bridgeCatalog=json('content/crop-bridges.json');if(!crop||bridgeCatalog.recipeVersion!==4)throw Error('Missing authored crop catalogue');
if (rootArg === '--inputs') {
  console.log(JSON.stringify([__filename, path.join(pub,'content/models.json'), path.join(pub,'content/crop-bridges.json'), asset(crop.url), asset(bridgeCatalog.bakedAsset)]));
  return;
}
const base=openGLB(crop.url),bridge=openGLB(bridgeCatalog.bakedAsset),meta=new Array(5),parts=new Array(4);
for(const node of base.doc.nodes||[])if(node.extras?.crop==='maiz'){
 const i=node.extras.stage-1,h=node.extras.height,r=node.extras.foliageRadius;
 if(!Number.isInteger(i)||i<0||i>=5||meta[i]||!Number.isFinite(h)||!Number.isFinite(r)||h<=0||r<=0)throw Error('Invalid maize stage metadata');
 meta[i]={h,r};
}
for(const node of bridge.doc.nodes||[]){
 const i=node.extras?.bridgeIndex;if(!Number.isInteger(i)||i<0||i>=4)continue;
 if(parts[i]||node.extras.a!==i||node.extras.b!==i+1)throw Error('Bridge endpoint mismatch');
 const primitives=bridge.doc.meshes[node.mesh].primitives;if(primitives.length!==1)throw Error('Unsupported bridge mesh');
 const p=primitives[0],attrs=[['POSITION','VEC3'],['NORMAL','VEC3'],['TEXCOORD_0','VEC2'],['_AROOT','VEC3'],['_APEERROOT','VEC3'],['_ASPIN','VEC4'],['_APART','VEC4']].map(([key,type])=>({type,a:bridge.accessor(p.attributes[key],type)}));
 const indices=bridge.accessor(p.indices,'SCALAR'),count=attrs[0].a.count;
 if(!count||count>1000000||attrs.some(x=>x.a.count!==count)||!indices.count||indices.count%3)throw Error('Invalid bridge count');
 const verts=Buffer.alloc(count*88),idx=Buffer.alloc(indices.count*4);
 for(let vertex=0;vertex<count;vertex++){let field=0;for(const {type,a} of attrs){const n=type==='VEC4'?4:type==='VEC3'?3:2;for(let k=0;k<n;k++){const v=a.get(vertex,k);if(!Number.isFinite(v))throw Error('Nonfinite bridge');verts.writeFloatLE(v,vertex*88+field++*4);}}}
 for(let k=0;k<indices.count;k++){const v=indices.get(k);if(v>=count)throw Error('Bridge index out of bounds');idx.writeUInt32LE(v,k*4);}
 parts[i]={verts,idx,count,indices:indices.count};
}
if(meta.filter(Boolean).length!==5||parts.filter(Boolean).length!==4)throw Error('Missing maize data');
const header=Buffer.alloc(128);header.write('WGM1');header.writeUInt32LE(1,4);header.writeUInt32LE(4,8);header.writeUInt32LE(88,12);
meta.forEach((v,i)=>{header.writeFloatLE(v.h,24+i*8);header.writeFloatLE(v.r,28+i*8);});let offset=128;const data=[];
parts.forEach((part,i)=>{const at=64+i*16;header.writeUInt32LE(part.count,at);header.writeUInt32LE(part.indices,at+4);header.writeUInt32LE(offset,at+8);data.push(part.verts);offset+=part.verts.length;header.writeUInt32LE(offset,at+12);data.push(part.idx);offset+=part.idx.length;});
if(offset>32*1024*1024)throw Error('Bridge package exceeds 32 MiB');header.writeUInt32LE(offset,16);
fs.mkdirSync(path.resolve(outArg),{recursive:true});fs.writeFileSync(path.join(path.resolve(outArg),'maize-morph.wgm'),Buffer.concat([header,...data],offset));
console.log(`WGM1 maize bridges=4 bytes=${offset}`);
