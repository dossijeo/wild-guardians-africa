import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {Worker} from 'node:worker_threads';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import sharp from 'sharp';
import {RGBA_ASTC_4x4_Format,SRGBColorSpace} from 'three';
import {Texture2DDecoder} from 'texture2ddecoder.js';
import {encodeNativeTexture} from '../tools/encode-native-texture.mjs';
import {addAstcVariants} from '../tools/package-astc.mjs';
import {worldFiles,prefix} from '../tools/package-world-bc7.mjs';
import {writeGlb} from '../tools/glb-container.mjs';
import {createCharacterPreviewDataClient} from '../src/rendering/character-preview-worker-client.js';
import {nativeTextureFeatures,selectCharacterPreviewVariant} from '../src/rendering/character-preview-package.js';
import {prepareNativeTextureData} from '../src/rendering/prepare-native-texture-data.js';
import {createPreparsedKtx2Texture} from '../src/rendering/preparsed-ktx2-loader.js';
import {registerWorldTextureClient,worldMapData} from '../src/rendering/webgpu-world-texture.js';

const digest=data=>createHash('sha256').update(data).digest('hex');
const bc='texture-compression-bc',astc='texture-compression-astc';
const renderer=(...available)=>({hasFeature:key=>available.includes(key)});
const pixels=()=>sharp({create:{width:8,height:8,channels:4,background:{r:220,g:80,b:25,alpha:0.5}}}).webp({lossless:true}).toBuffer();

test('ASTC 4x4 native mips retain color, alpha and the original transferable buffer',async()=>{
 const input=await pixels();
 for(const srgb of [true,false]){
  const {bytes}=await encodeNativeTexture(input,{source:'test',srgb,format:'astc'});
  const data=await prepareNativeTextureData(bytes,{format:'astc'});
  assert.equal(data.buffer,bytes.buffer);
  const texture=createPreparsedKtx2Texture(data);
  assert.equal(texture.format,RGBA_ASTC_4x4_Format);
  assert.equal(texture.colorSpace===SRGBColorSpace,srgb);
  assert.equal(texture.generateMipmaps,false);
  assert.deepEqual(texture.mipmaps.map(m=>[m.width,m.height,m.data.length]),[[8,8,64],[4,4,16],[2,2,16],[1,1,16]]);
  for(const mip of texture.mipmaps){
   const bgra=await Texture2DDecoder.decodeAstc(mip.data,mip.width,mip.height,4,4);
   for(const [i,value] of [25,80,220,128].entries())assert.ok(Math.abs(value-bgra[i])<6);
  }
  texture.dispose();
  await assert.rejects(prepareNativeTextureData(bytes,{format:'bc7'}),/Unsupported/);
  await assert.rejects(prepareNativeTextureData(bytes,{format:'astc',expand:true}),/Unsupported/);
  const broken=bytes.slice();
  new DataView(broken.buffer).setUint32(20,7,true);
  await assert.rejects(prepareNativeTextureData(broken,{format:'astc'}),/dimensions/);
 }
});

test('world downloads one payload per map and keeps old BC7-only catalogues usable',async()=>{
 const sha256='1'.repeat(64),astcSha256='2'.repeat(64),record={width:8,height:8,sha256,astcSha256};
 for(const [gpu,entry,format,expand] of [
  [renderer(bc,astc),record,'bc7',false],[renderer(astc),record,'astc',false],
  [renderer(),record,'bc7',true],[renderer(astc),{...record,astcSha256:undefined},'bc7',true]
 ]){
  const requests=[];
  registerWorldTextureClient(gpu,{async loadNativeTexture(url,options){
   requests.push([url,options.sha256,options.format,options.expand]);
   return {width:8,height:8};
  }});
  await worldMapData(gpu,entry);
  const hash=format==='bc7'?sha256:astcSha256;
  assert.deepEqual(requests,[['/content/ktx2-native/world/'+hash+'.ktx2',hash,format,expand]]);
 }
});

test('a web bank streams only ASTC through the actual auxiliary Worker and checks its digest',async t=>{
 const root=mkdtempSync(resolve(tmpdir(),'wg-astc-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const dist=resolve(root,'out'),base='content/character-preview/hyena',dir=resolve(dist,base);
 const original=resolve(root,'public',base);
 for(const name of ['bc7','webp'])mkdirSync(resolve(original,name),{recursive:true});
 mkdirSync(dir,{recursive:true});
 const input=await pixels(),hash=digest(input),source='webp/'+hash+'.webp';
 const write=(path,data)=>{
  const bytes=Buffer.from(data);
  writeFileSync(resolve(path.startsWith('bc7/')||path.startsWith('webp/')?original:dir,path),bytes);
  return {path,bytes:bytes.length,sha256:digest(bytes)};
 };
 write(source,input);
 const uri=hash+'-color-uastc2-bc7.ktx2';
 const files=[
  write('bc7/'+uri,(await encodeNativeTexture(input,{source,srgb:true,format:'bc7'})).bytes),
  write('bc7/mapping.json',JSON.stringify({id:'hyena',sourceSha256:hash})),
  write('bc7/materials.gltf',JSON.stringify({asset:{extras:{wgVertexPreviewSourceSha256:hash}},images:[{uri}]}))
 ];
 write('package.json',JSON.stringify({id:'hyena',schemaVersion:1,sourceModel:'assets/'+hash+'.glb',
  preview:write('preview.glb','preview'),variants:{bc7:{requires:[bc],files}}}));
 // Minimal release tree with both kinds of world sources and a packed actor.
 for(const path of [resolve(root,prefix),resolve(dist,prefix),resolve(dist,'content/structure-preview'),resolve(root,'public/content/guardian')])
  mkdirSync(path,{recursive:true});
 const catalog=(key,value)=>writeFileSync(resolve(root,'public/content',key+'.json'),JSON.stringify(value));
 const model='content/guardian/guardian.glb';
 catalog('models',[{source:'Cultivos',url:'/'+model}]);
 catalog('far-vegetation',{biomes:{}});
 catalog('villages',[]);catalog('ground-materials',{});
 catalog('walls',{texture:'/content/wall.webp'});catalog('vfx',{atlas:'/content/atlas.webp'});
 const records=[];
 for(const [name,flipY] of [['wall',false],['atlas',true]]){
  const source='public/content/'+name+'.webp';
  writeFileSync(resolve(root,source),input);
  records.push({source,sourceSha256:hash,kind:'color',flipY,width:8,height:8,output:name,outputSha256:digest(name)});
 }
 writeFileSync(resolve(root,'public',model),writeGlb({
  buffers:[{byteLength:input.length}],bufferViews:[{buffer:0,byteLength:input.length}],images:[{bufferView:0}],
  textures:[{source:0}],materials:[{normalTexture:{index:0}}]
 },input));
 records.push({source:'embedded',kind:'normal',width:8,height:8,sourceSha256:hash,uses:[{model,imageIndex:0}],
  output:'normal',outputSha256:digest('normal')});
 writeFileSync(resolve(root,prefix,'maps.json'),JSON.stringify({records:[]}));
 writeFileSync(resolve(root,'content/ktx2-native/conversion-progress.json'),JSON.stringify({records}));
 const indexPath=resolve(dist,prefix,'index.json');
 writeFileSync(indexPath,worldFiles(root).get('index.json'));
 assert.deepEqual(await addAstcVariants(root,dist),{world:3,banks:1,textures:1});
 const index=JSON.parse(readFileSync(indexPath));
 for(const record of [...Object.values(index.maps),...index.guardian.textures,...index.crops.textures]){
  const bytes=new Uint8Array(readFileSync(resolve(dist,prefix,record.astcSha256+'.ktx2')));
  assert.equal(digest(bytes),record.astcSha256);
  const data=await prepareNativeTextureData(bytes,{format:'astc'});
  assert.equal(data.colorSpace===SRGBColorSpace,record.sha256!==digest('normal'));
 }
 const manifest=JSON.parse(readFileSync(resolve(dir,'package.json')));
 for(const [features,expected] of [[[bc,astc],'bc7'],[[astc],'astc'],[[],'bc7']])
  assert.equal(selectCharacterPreviewVariant(manifest,features).name,expected);
 const invalid=structuredClone(manifest);
 invalid.variants.astc.requires=[];
 assert.throws(()=>selectCharacterPreviewVariant(invalid,[bc]),/ASTC capability/);
 const calls=[];
 const server=createServer((req,res)=>{
  calls.push(req.url);
  if(!['/package.json','/astc/materials.gltf','/astc/mapping.json','/astc/textures.bin','/world.ktx2'].includes(req.url)){
   res.writeHead(404);res.end();return;
  }
  res.end(readFileSync(resolve(dir,req.url.slice(1))));
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>server.close());
 const origin='http://127.0.0.1:'+server.address().port;
 const moduleUrl=new URL('../src/rendering/character-preview-data-worker.js',import.meta.url);
 const code=`import {parentPort} from 'node:worker_threads';
 globalThis.self={postMessage:(msg,transfer)=>parentPort.postMessage(msg,transfer)};
 await import(${JSON.stringify(moduleUrl.href)});
 parentPort.on('message',data=>self.onmessage({data}));`;
 const node=new Worker(new URL('data:text/javascript,'+encodeURIComponent(code)));
 const adapter={postMessage:data=>node.postMessage(data),terminate:()=>node.terminate()};
 node.on('message',data=>adapter.onmessage({data}));
 node.on('error',error=>adapter.onerror(error));
 const client=createCharacterPreviewDataClient({workerFactory:()=>adapter});
 t.after(()=>client.dispose());
 const stream=await client.open(origin+'/package.json',{features:nativeTextureFeatures(renderer(astc))});
 const metadata=await stream.loadMetadata();
 const textures=await stream.loadCompressedTextures(metadata);
 assert.equal(stream.variant,'astc');
 const data=textures.get(metadata.texturePaths[0]);
 assert.equal(data.format,RGBA_ASTC_4x4_Format);
 assert.equal(data.mipmaps.length,4);
 assert.equal(calls.filter(url=>url.endsWith('textures.bin')).length,1);
 assert.ok(calls.every(url=>url==='/package.json'||url.startsWith('/astc/')));
 stream.close();
 const world=write('world.ktx2',data.buffer);
 const options={format:'astc',sha256:world.sha256};
 assert.equal((await client.loadNativeTexture(origin+'/world.ktx2',options)).format,RGBA_ASTC_4x4_Format);
 await assert.rejects(client.loadNativeTexture(origin+'/world.ktx2',{...options,sha256:hash}),/checksum/);
 assert.equal(client.status().sessions,0);
});
