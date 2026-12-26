import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerWorldTextureClient} from '../src/rendering/webgpu-world-texture.js';
import {worldFiles} from '../tools/package-world-bc7.mjs';
import {readGlb} from '../tools/glb-container.mjs';
import * as THREE from 'three';
import {createWebGpuBiomeProps} from '../src/rendering/webgpu-biome-props.js';
import {prepareNativeTextureData} from '../src/rendering/prepare-native-texture-data.js';

const readBuffer=async url=>{const bytes=await readFile('public'+url);return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);};
const files=worldFiles('.');
const {maps,crops,guardian}=JSON.parse(files.get('index.json'));
test('every world sample has BC7 blocks, including the four maps actually sampled by the crop materials',()=>{
 assert.ok(Object.keys(maps).length>=132);
 const {json,bin}=readGlb(files.get('crops.glb'));
 assert.equal(crops.textures.length,4);
 assert.equal(json.images.length,4);
 assert.equal(json.buffers[0].byteLength,bin.length);
 assert.ok(!JSON.stringify(json).includes('webp'));
 for(const v of json.bufferViews){
  const stream=v.extensions?.EXT_meshopt_compression;
  if(stream)assert.ok(stream.byteOffset>=0&&stream.byteOffset+stream.byteLength<=bin.length);
 }
 for(const r of [...Object.values(maps),...crops.textures])assert.ok(files.has(r.sha256+'.ktx2'));
});
test('the six authored skylines have flipped BC7 atlases in the worker catalogue',()=>{
 for(const biome of ['savanna','grand_river','volcanoes','mangrove','canyons','desert']){
  const entry=maps['assets/far-vegetation/'+biome+'-hq-backdrop.webp'];
  assert.equal(entry.width,2048);
  assert.equal(entry.height,512);
 }
});
test('the guardian keeps every geometry, rig and animation view while sharing its four BC7 maps',async()=>{
 const {json:original,bin:src}=readGlb(await readFile('public/'+guardian.model));
 const {json,bin}=readGlb(files.get('guardian.glb'));
 const removed=new Set(original.images.map(image=>image.bufferView));
 assert.equal(guardian.textures.length,4);
 assert.ok(guardian.textures.every(r=>files.has(r.sha256+'.ktx2')));
 assert.ok(json.images.every(i=>i.uri.startsWith('data:application/x-wg-bc7,')));
 assert.equal(json.buffers[0].byteLength,bin.length);
 for(const [index,view] of original.bufferViews.entries()){
  if(removed.has(index))continue;
  const from=view.byteOffset??0,to=json.bufferViews[index].byteOffset;
  assert.deepEqual(new Uint8Array(src.buffer,src.byteOffset+from,view.byteLength),new Uint8Array(bin.buffer,bin.byteOffset+to,view.byteLength));
 }
});
test('software BC7 decodes the large guardian map without exhausting the decoder heap',async()=>{
 const {expandBc7}=await import('../src/rendering/expand-bc7.js');
 const image=guardian.textures.find(t=>t.width===2048);
 const packed=await prepareNativeTextureData(new Uint8Array(await readFile(files.get(image.sha256+'.ktx2'))));
 const decoded=await expandBc7(packed);
 const {width,height,offset}=packed.mipmaps[0];
 assert.equal(decoded.mipmaps[0].length,width*height*4);
 // Compare separately decoded blocks across strip boundaries and at the end.
 for(const y of [0,124,128,height-4]){
  const block=await expandBc7({...packed,mipmaps:[{width,height:4,offset:offset+y*width,length:4*width}]});
  assert.deepEqual(new Uint8Array(decoded.buffer,4*y*width,16*width),new Uint8Array(block.buffer));
 }
});

for(const native of [true,false])test('biome atlas and near tree share one BC7 path, GPU support '+native,async t=>{
 const pack=JSON.parse(await readFile('public/content/biome-savanna.json','utf8'));
 const source=pack.assets[0].nearTextures.textures.baseColor.slice(1);
 const requests=[],scene=new THREE.Scene(),instances=Array.from({length:20},()=>[]);
 instances[0].push({id:'tree',slot:0,x:0,y:0,z:0,yaw:0,sx:1,sy:1,sz:1});
 t.mock.method(globalThis,'fetch',async path=>{
  assert.equal(path,'/content/ktx2-native/world/index.json');
  return new Response(files.get('index.json'));
 });
 const renderer={hasFeature:name=>name==='texture-compression-bc'&&native};
 registerWorldTextureClient(renderer,{async loadNativeTexture(url,{sha256,expand}){
  assert.equal(expand,!native);
  assert.equal(url,'/content/ktx2-native/world/'+sha256+'.ktx2');
  requests.push(sha256);
  return prepareNativeTextureData(new Uint8Array(await readFile(files.get(sha256+'.ktx2'))),{expand});
 }});
 const props=createWebGpuBiomeProps({scene,renderer,state:{biome:'sabana',suppressed:[]},biomePack:pack,initialSlots:[0],byteLoader:readBuffer,imageLoader:()=>assert.fail('Bitmap fallback')});
 try{
  props.replace({cx:0,cz:0,instances},1);
  assert.equal(await props.ready,true);
  for(let i=0;i<200&&scene.children[0]?.material.map.channel!==1;i++)await new Promise(resolve=>setTimeout(resolve,10));
  const map=scene.children[0].material.map;
  assert.equal(map.channel,1);assert.equal(map.colorSpace,THREE.SRGBColorSpace);
  assert.equal(native?map.isCompressedTexture:map.isDataTexture,true);
  assert.equal(map.image.width,1024);assert.equal(map.mipmaps.length,11);
  assert.equal(map.mipmaps[0].data.byteLength,1024*1024*(native?1:4));
  const tree=scene.children[0],camera=new THREE.PerspectiveCamera();
  const bounds=tree.geometry.attributes.wgNearBounds;
  for(const distance of [16,30,3]){
   camera.position.set(distance+bounds.getW(0),bounds.getY(0),0);
   props.updateCamera(camera);
   await new Promise(resolve=>setImmediate(resolve));
   assert.equal(scene.children[0],tree,'switching atlas within LOD0 must not rebuild the tree');
   assert.equal(tree.material.map.channel,1);
  }
  assert.equal(requests.filter(hash=>hash===maps[source].sha256).length,1);
 }finally{props.dispose();}
});