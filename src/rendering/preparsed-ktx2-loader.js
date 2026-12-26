import {CompressedTexture,DataTexture,RGBAFormat,RGBA_BPTC_Format,RGBA_ASTC_4x4_Format,UnsignedByteType} from 'three';

function validPrepared(data){return data?.buffer instanceof ArrayBuffer&&(data.format===RGBA_BPTC_Format||data.format===RGBA_ASTC_4x4_Format||data.format===RGBAFormat)&&data.type===UnsignedByteType&&Number.isSafeInteger(data.width)&&data.width>0&&Number.isSafeInteger(data.height)&&data.height>0&&Array.isArray(data.mipmaps)&&data.mipmaps.length>0&&data.mipmaps.every(level=>[level.offset,level.length,level.width,level.height].every(Number.isSafeInteger)&&level.offset>=0&&level.length>0&&level.width>0&&level.height>0&&level.offset+level.length<=data.buffer.byteLength);}
export function createPreparsedKtx2Texture(data){
 if(!validPrepared(data))throw TypeError('Invalid prepared KTX2 texture');
 const mipmaps=data.mipmaps.map(level=>({data:new Uint8Array(data.buffer,level.offset,level.length),width:level.width,height:level.height,depth:0})),texture=data.format===RGBAFormat?new DataTexture(mipmaps[0].data,data.width,data.height):new CompressedTexture(mipmaps,data.width,data.height,data.format,data.type);if(texture.isDataTexture)texture.mipmaps=mipmaps;texture.colorSpace=data.colorSpace;texture.minFilter=data.minFilter;texture.magFilter=data.magFilter;texture.generateMipmaps=data.generateMipmaps;texture.needsUpdate=true;return texture;
}

// GLTFLoader retains sampler assignment and texture associations. The native
// KTX2 mip bytes were verified and parsed by the auxiliary worker.
export function createPreparsedKtx2Loader(manager,fallback){
 if(typeof manager?.itemStart!=='function'||typeof fallback?.load!=='function')throw TypeError('Invalid KTX2 loader');
 const entries=new Map();let next=0,closed=false;
 const loader={load(url,onLoad,onProgress,onError){const data=entries.get(url);if(!data)return fallback.load(url,onLoad,onProgress,onError);manager.itemStart(url);queueMicrotask(()=>{try{if(closed)throw Error('Prepared KTX2 loader closed');onLoad(createPreparsedKtx2Texture(data));}catch(error){manager.itemError(url);onError?.(error);}finally{manager.itemEnd(url);}});}};
 return {loader,add(data){if(closed||!validPrepared(data))throw TypeError('Invalid prepared KTX2 texture');const uri=`data:application/x-wg-bc7,${next++}`;entries.set(uri,data);return uri;},dispose(){closed=true;entries.clear();}};
}
