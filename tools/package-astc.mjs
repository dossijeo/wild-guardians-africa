import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {gzipSync} from 'node:zlib';
import {VK_FORMAT_BC7_SRGB_BLOCK,VK_FORMAT_BC7_UNORM_BLOCK} from 'three/addons/libs/ktx-parse.module.js';
import {selectCharacterPreviewVariant} from '../src/rendering/character-preview-package.js';
import {encodeNativeTexture} from './encode-native-texture.mjs';
import {prefix,worldFiles} from './package-world-bc7.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=path=>JSON.parse(readFileSync(path));

// Derived cache outside the distribution. A checksum guards interrupted writes.
function astcEncoder(root){
 const cache=resolve(root,'.cache/astc-4x4-uastc2-v1');
 mkdirSync(cache,{recursive:true});
 return async(input,{source,sourceSha256,width,height,flipY=false,srgb})=>{
  if(digest(input)!==sourceSha256)throw Error('Stale texture source '+source);
  const key=resolve(cache,[sourceSha256,width,height,+srgb,+flipY].join('-'));
  if(existsSync(key)&&existsSync(key+'.sha256')){
   const bytes=readFileSync(key);
   if(digest(bytes)===readFileSync(key+'.sha256','utf8'))return bytes;
  }
  const result=await encodeNativeTexture(input,{source,srgb,flipY,format:'astc'});
  if(result.width!==width||result.height!==height)throw Error('Unexpected image dimensions '+source);
  writeFileSync(key,result.bytes);
  writeFileSync(key+'.sha256',digest(result.bytes));
  return result.bytes;
 };
}

// Use the original images for color and normal maps. BC7 supplies only the
// dimensions and transfer function. Reuse the preview mesh and material slots.
async function addAstcBank(sourceDir,dir,encode){
 const path=resolve(dir,'package.json'),manifest=json(path);
 const bc7=selectCharacterPreviewVariant(manifest,['texture-compression-bc']);
 const materials=json(resolve(sourceDir,'bc7/materials.gltf'));
 const files=[],parts=[];
 const describe=(name,bytes)=>files.push({path:'astc/'+name,bytes:bytes.length,sha256:digest(bytes)});
 for(const image of materials.images){
  const file=bc7.files.find(f=>f.path==='bc7/'+image.uri);
  const hash=/^([a-f0-9]{64})-.*-bc7\.ktx2$/.exec(image.uri)?.[1];
  if(!file||!hash)throw Error('Unknown source for '+image.uri);
  const reference=readFileSync(resolve(sourceDir,file.path)),vk=reference.readUInt32LE(12);
  if(digest(reference)!==file.sha256||![VK_FORMAT_BC7_UNORM_BLOCK,VK_FORMAT_BC7_SRGB_BLOCK].includes(vk))
   throw Error('Invalid reference '+file.path);
  const source=resolve(sourceDir,'webp',hash+'.webp');
  const bytes=await encode(readFileSync(source),{source,sourceSha256:hash,srgb:vk===VK_FORMAT_BC7_SRGB_BLOCK,
   width:reference.readUInt32LE(20),height:reference.readUInt32LE(24)});
  image.uri=image.uri.replace(/-bc7\.ktx2$/,'-astc.ktx2');
  describe(image.uri,bytes);
  parts.push(bytes);
 }
 const out=resolve(dir,'astc');
 mkdirSync(out,{recursive:true});
 for(const [name,bytes] of [['materials.gltf',Buffer.from(JSON.stringify(materials))],['mapping.json',readFileSync(resolve(sourceDir,'bc7/mapping.json'))]]){
  describe(name,bytes);
  writeFileSync(resolve(out,name),bytes);
 }
 const raw=Buffer.concat(parts),gzip=gzipSync(raw),data=gzip.length<raw.length?gzip:raw;
 const textureBank={path:'astc/textures.bin',bytes:data.length,encoding:data===gzip?'gzip':'identity'};
 manifest.variants.astc={requires:['texture-compression-astc'],files,textureBank};
 selectCharacterPreviewVariant(manifest,['texture-compression-astc']);
 writeFileSync(resolve(dir,textureBank.path),data);
 writeFileSync(path,JSON.stringify(manifest));
 return parts.length;
}

// Run only on a fresh WebGPU web output. The installed Windows build stays BC7.
export async function addAstcVariants(root,dist){
 const encode=astcEncoder(root),sources=new Map();
 worldFiles(root,sources);
 const path=resolve(dist,prefix,'index.json'),index=json(path),done=new Map();
 for(const entry of [...Object.values(index.maps),...index.guardian.textures,...index.crops.textures]){
  if(!done.has(entry.sha256)){
   const {record,embedded}=sources.get(entry.sha256);
   const input=embedded??readFileSync(resolve(root,record.source));
   const bytes=await encode(input,{...record,srgb:record.kind==='color'});
   const hash=digest(bytes);
   writeFileSync(resolve(dist,prefix,hash+'.ktx2'),bytes);
   done.set(entry.sha256,hash);
   if(done.size%10===0)console.log('ASTC world',done.size,'/',sources.size);
  }
  entry.astcSha256=done.get(entry.sha256);
 }
 let banks=0,textures=0;
 for(const name of ['character-preview','structure-preview']){
  const base=resolve(dist,'content',name);
  for(const entry of readdirSync(base,{withFileTypes:true}))if(entry.isDirectory()){
   textures+=await addAstcBank(resolve(root,'public/content',name,entry.name),resolve(base,entry.name),encode);
   banks++;
   console.log('ASTC bank',entry.name);
  }
 }
 writeFileSync(path,JSON.stringify(index));
 return {world:done.size,banks,textures};
}
