import {assetUrl} from './asset-url.js';
import {createPreparsedBc7Texture} from './preparsed-bc7-loader.js';
import {prepareNativeBc7Data} from './prepare-native-bc7-data.js';
import {Texture,SRGBColorSpace,NoColorSpace} from 'three';

const root='/content/ktx2-native/world/';
const clients=new WeakMap();
export function registerWorldTextureClient(renderer,client){clients.set(renderer,client);}
let index;
export function worldTextureIndex(){
 if(!index)index=fetch(assetUrl(root+'index.json')).then(r=>{
  if(!r.ok)throw Error('World texture catalogue HTTP '+r.status);
  return r.json();
 }).catch(error=>{index=null;throw error;});
 return index;
}
export function usesWorldTextures(renderer){
 return clients.has(renderer)||!!renderer?.backend?.isWebGPUBackend&&typeof renderer.hasFeature==='function'&&typeof self!=='undefined';
}
export async function worldMapData(renderer,record,signal){
 const url=assetUrl(root+record.sha256+'.ktx2');
 const expand=!renderer.hasFeature('texture-compression-bc');
 const client=clients.get(renderer);
 let data;
 if(client)data=await client.loadNativeBc7(url,{signal,sha256:record.sha256,expand});
 else{
  // The loading diorama can run before the auxiliary asset worker is present.
  const response=await fetch(url,{signal});
  if(!response.ok)throw Error('BC7 HTTP '+response.status);
  data=await prepareNativeBc7Data(new Uint8Array(await response.arrayBuffer()),{expand});
 }
 signal?.throwIfAborted();
 if(data.width!==record.width||data.height!==record.height)throw Error('World texture size mismatch');
 return data;
}
export async function worldTexture(renderer,url,signal,color=false){
 const path=assetUrl(url.replace(/^\.\//,'/')).replace(/^.*?\/(assets|content)\//,'$1/');
 const record=(await worldTextureIndex()).maps[path];
 if(!record)throw Error('Missing world BC7 texture: '+path);
 const texture=createPreparsedBc7Texture(await worldMapData(renderer,record,signal));
 texture.flipY=false;
 texture.colorSpace=color?SRGBColorSpace:NoColorSpace;
 return texture;
}

// ImageBitmap belongs to legacy loaders and isolated material tests only.
export async function worldSurfaceMap(renderer,url,signal,{imageLoader,fetchImpl,color=false}={}){
 let texture;
 if(usesWorldTextures(renderer))texture=await worldTexture(renderer,url,signal,color);
 else{
  const path=assetUrl(url);
  let bitmap;
  if(imageLoader)bitmap=await imageLoader(path,{signal});
  else{
   const response=await fetchImpl(path,{signal});
   if(!response.ok)throw Error('Ground texture unavailable');
   bitmap=await createImageBitmap(await response.blob());
  }
  if(signal?.aborted){bitmap.close();signal.throwIfAborted();}
  texture=new Texture(bitmap);texture.flipY=false;texture.colorSpace=color?SRGBColorSpace:NoColorSpace;texture.needsUpdate=true;
 }
 return texture;
}
