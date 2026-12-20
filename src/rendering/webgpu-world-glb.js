import {LoadingManager} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {assetUrl} from './asset-url.js';
import {registerNativeBc7Glb} from './native-bc7-glb.js';
import {createPreparsedKtx2Loader} from './preparsed-ktx2-loader.js';
import {worldMapData,worldTextureIndex} from './webgpu-world-texture.js';

// Both the HUD and the in-world guardian consume the same geometry and mips.
export async function loadWorldGlb(name,renderer,{manager=new LoadingManager(),model,signal,characterData}={}){
 const entry=(await worldTextureIndex())[name];
 if(!entry||model&&!assetUrl(model).endsWith('/'+entry.model))throw Error('Missing world model '+name);
 const url=assetUrl('/content/ktx2-native/world/'+name+'.glb');
 const [buffer,textures]=await Promise.all([
  characterData?characterData.loadArrayBuffer(url,{signal}):fetch(url,{signal}).then(response=>{
   if(!response.ok)throw Error('Missing world geometry '+name);
   return response.arrayBuffer();
  }),
  Promise.all(entry.textures.map(record=>worldMapData(renderer,record,signal)))
 ]);
 signal?.throwIfAborted();
 const decoded=createPreparsedKtx2Loader(manager,{load(){throw Error('Unlisted texture '+name);}});
 try{
  textures.forEach(texture=>decoded.add(texture));
  const loader=new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  return await registerNativeBc7Glb(loader,decoded.loader).parseAsync(buffer,'');
 }finally{decoded.dispose();}
}
