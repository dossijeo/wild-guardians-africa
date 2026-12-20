import {createHash} from 'node:crypto';
import {readFileSync,mkdirSync,writeFileSync,readdirSync,unlinkSync} from 'node:fs';
import {resolve} from 'node:path';
import {assetUrl} from '../src/rendering/asset-url.js';
import {readGlb,writeGlb} from './glb-container.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const key=url=>assetUrl(url.replace(/^\.\//,'/')).replace(/^\//,'');
export const prefix='content/ktx2-native/world/';

export function worldFiles(root,sources){
 const json=path=>JSON.parse(readFileSync(resolve(root,path)));
 const catalog=name=>json('public/content/'+name+'.json');
 const records=[...json('content/ktx2-native/conversion-progress.json').records,...json(prefix+'maps.json').records];
 const maps={},files=new Map();
 function include(record,embedded){
  const {width,height,output,outputSha256:sha256}=record;
  sources?.set(sha256,{record,embedded});
  files.set(sha256+'.ktx2',resolve(root,output));
  return {sha256,width,height};
 }
 // Prefer the sRGB mip chain if a base map has both offline encodings.
 const pool=new Map();
 for(const r of records){
  if(!r.source.startsWith('public/')||r.output.includes('/far/'))continue;
  const path=r.source.slice(7);
  if(!pool.has(path)||r.kind==='color')pool.set(path,r);
 }
 function add(url,flipY=false){
  const path=key(url),record=pool.get(path);
  if(!record||!!record.flipY!==flipY)throw Error('Missing world BC7 conversion: '+path);
  if(maps[path])return;
  if(digest(readFileSync(resolve(root,record.source)))!==record.sourceSha256)throw Error('Stale world texture: '+path);
  maps[path]=include(record);
 }
 for(const [biome,slots] of Object.entries(catalog('far-vegetation').biomes)){
  for(const slot of slots){add(slot.day,true);add(slot.night,true);}
  const pack=catalog('biome-'+biome);
  for(const image of [...pack.textures,...(pack.textureSets??[]).flat()])add(image.base64.url);
  for(const asset of pack.assets)for(const url of Object.values(asset.nearTextures?.textures??{}))add(url);
 }
 for(const tile of Object.values(catalog('ground-materials'))){
  if(tile.arh)for(const path of [tile.base,tile.normal,tile.arh])add(path);
  if(tile.mudPatches)for(const role of ['base','normal','arh'])add(tile.mudPatches[role]);
 }
 for(const village of catalog('villages'))add(village.textures.color);
 add(catalog('walls').texture);
 add(catalog('vfx').atlas,true);
 for(const r of records)if(r.output.startsWith(prefix))add(r.source.slice(7),r.flipY);

 // Strip embedded images, including orphaned views. Keep accessor indices
 // stable and relocate ordinary and meshopt streams around the removed spans.
 function modelFile(name,model){
  const {json:gltf,bin}=readGlb(readFileSync(resolve(root,'public',model)));
  const imageViews=sources&&gltf.images.map(i=>gltf.bufferViews[i.bufferView]);
  const images=new Set(gltf.images.map(i=>i.bufferView)),textures=[];
  const spans=[...images].map(index=>{
   const v=gltf.bufferViews[index],start=v.byteOffset??0;
   if(v.buffer!==0||start%4)throw Error('Unexpected image layout in '+model);
   return [start,(start+v.byteLength+3)&~3];
  }).sort((a,b)=>a[0]-b[0]);
  const parts=[];
  let cursor=0;
  for(const [start,end] of spans){
   if(start<cursor||end>bin.length)throw Error('Overlapping images in '+model);
   parts.push(bin.subarray(cursor,start));
   cursor=end;
  }
  parts.push(bin.subarray(cursor));
  for(const [index,v] of gltf.bufferViews.entries()){
   if(images.has(index)){gltf.bufferViews[index]={buffer:0,byteLength:4};continue;}
   for(const part of [v,v.extensions?.EXT_meshopt_compression])if(part?.buffer===0){
    const offset=part.byteOffset??0;
    let removed=0;
    for(const [start,end] of spans){
     if(offset>=end)removed+=end-start;
     else if(offset+part.byteLength>start)throw Error('Overlapping geometry in '+model);
    }
    part.byteOffset=offset-removed;
   }
  }
  const used=new Set(gltf.materials.flatMap(m=>[m.normalTexture,m.occlusionTexture,m.emissiveTexture,
   m.pbrMetallicRoughness?.baseColorTexture,m.pbrMetallicRoughness?.metallicRoughnessTexture].filter(Boolean).map(t=>t.index)));
  for(const [i,t] of gltf.textures.entries()){
   const source=t.extensions?.EXT_texture_webp?.source??t.source;
   delete t.source;
   if(used.has(i)){
    const r=records.find(r=>r.uses?.some(u=>u.model===model&&u.imageIndex===source));
    if(!r)throw Error('Missing BC7 texture '+i+' for '+model);
    t.extensions={WG_native_ktx2:{source:textures.length}};
    const view=imageViews?.[source],offset=view?.byteOffset??0;
    textures.push(include(r,sources&&bin.subarray(offset,offset+view.byteLength)));
   }else t.extensions={WG_native_ktx2:{source:0}};
  }
  gltf.images=textures.map((_,i)=>({uri:'data:application/x-wg-bc7,'+i}));
  for(const key of ['extensionsUsed','extensionsRequired'])gltf[key]=[...(gltf[key]??[]).filter(x=>x!=='EXT_texture_webp'),'WG_native_ktx2'];
  const compact=Buffer.concat(parts);
  gltf.buffers[0].byteLength=compact.length;
  files.set(name+'.glb',writeGlb(gltf,compact));
  return {model,textures};
 }
 const crops=modelFile('crops',key(catalog('models').find(d=>d.source?.includes('Cultivos')).url));
 const guardian=modelFile('guardian','content/guardian/guardian.glb');
 files.set('index.json',JSON.stringify({maps,crops,guardian}));
 return files;
}
// The Worker uses the old URLs only as catalogue keys. Two Library labs
// still load a wall bitmap and the original embedded crop GLB directly.
export function replacedWorldFiles(index,libraryWall){
 const {maps,guardian}=index;
 if(!Object.hasOwn(maps,libraryWall))throw Error('Unknown Library wall texture');
 const paths=Object.keys(maps).filter(path=>path!==libraryWall);
 if(paths.some(path=>!/^(?:assets|content)\/[a-z0-9_\/-]+\.(?:jpg|png|webp)$/i.test(path))||
    guardian.model!=='content/guardian/guardian.glb')throw Error('Invalid world source path');
 return [...paths,guardian.model];
}
export function packageWorldBc7(root,dist){
 const dir=resolve(dist,prefix);mkdirSync(dir,{recursive:true});
 const files=worldFiles(root);
 for(const [name,file] of files){
  const bytes=name.endsWith('.ktx2')?readFileSync(file):file;
  if(name.endsWith('.ktx2')&&digest(bytes)+'.ktx2'!==name)throw Error('Corrupt BC7 '+name);
  writeFileSync(resolve(dir,name),bytes);
 }
 const libraryWall=JSON.parse(readFileSync(resolve(dist,'library/walls/bastion-assets.json'))).texture;
 for(const path of replacedWorldFiles(JSON.parse(files.get('index.json')),libraryWall))unlinkSync(resolve(dist,path));
 for(const bank of ['character-preview','structure-preview']){
  const base=resolve(dist,'content',bank);
  for(const name of readdirSync(base,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>e.name)){
   const path=resolve(base,name,'package.json'),manifest=JSON.parse(readFileSync(path));
   if(!manifest.variants.bc7)throw Error('Missing BC7 variant '+name);
   delete manifest.variants.webp;
   writeFileSync(path,JSON.stringify(manifest));
   const legacy=resolve(base,name,'webp');
   for(const file of readdirSync(legacy))unlinkSync(resolve(legacy,file));
  }
 }
 return files.size;
}
