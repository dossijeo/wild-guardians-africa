import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {read,VK_FORMAT_BC7_UNORM_BLOCK,VK_FORMAT_BC7_SRGB_BLOCK,
 VK_FORMAT_ASTC_4x4_UNORM_BLOCK,VK_FORMAT_ASTC_4x4_SRGB_BLOCK} from 'three/addons/libs/ktx-parse.module.js';
import {RGBA_BPTC_Format,RGBA_ASTC_4x4_Format,UnsignedByteType} from 'three';

// Both formats store 16 bytes per 4x4 block, including the final 1x1 mip.
// The native KTX2 parser returns views of the original transferable buffer.
const loader=new KTX2Loader().detectSupport({isWebGPURenderer:true,
 hasFeature:name=>name==='texture-compression-bc'||name==='texture-compression-astc'});
export async function prepareNativeTextureData(bytes,{format='bc7',expand=false}={}){
 if(!(bytes instanceof Uint8Array)||bytes.byteOffset!==0||bytes.byteLength!==bytes.buffer.byteLength)throw TypeError('Invalid native KTX2 buffer');
 const header=read(bytes);
 const astc=format==='astc';
 const formats=astc?[VK_FORMAT_ASTC_4x4_UNORM_BLOCK,VK_FORMAT_ASTC_4x4_SRGB_BLOCK]:[VK_FORMAT_BC7_UNORM_BLOCK,VK_FORMAT_BC7_SRGB_BLOCK];
 if((!astc&&format!=='bc7')||(astc&&expand)||!formats.includes(header.vkFormat)||header.supercompressionScheme!==0||
    header.pixelDepth!==0||header.faceCount!==1||header.layerCount!==0)throw Error('Unsupported native KTX2 texture');
 const {pixelWidth:width,pixelHeight:height}=header;
 if(!width||!height||width%4||height%4||width>16384||height>16384||!header.levelCount||
    header.levelCount>1+Math.floor(Math.log2(Math.max(width,height)))||
    header.levels.some(({levelData},i)=>levelData.length!==16*Math.ceil(Math.max(1,width>>i)/4)*Math.ceil(Math.max(1,height>>i)/4)))
  throw Error('Invalid KTX2 mip dimensions');
 const texture=await new Promise((resolve,reject)=>loader.parse(bytes.buffer,resolve,reject));
 let prepared;
 try{
  if(!texture.isCompressedTexture||texture.format!==(astc?RGBA_ASTC_4x4_Format:RGBA_BPTC_Format)||texture.type!==UnsignedByteType)
   throw Error('Invalid native KTX2 texture');
  const mipmaps=texture.mipmaps.map(({data,width,height})=>{
   if(!(data instanceof Uint8Array)||data.buffer!==bytes.buffer)throw Error('Invalid native KTX2 mip ownership');
   return {offset:data.byteOffset,length:data.byteLength,width,height};
  });
  prepared={buffer:bytes.buffer,width,height,format:texture.format,type:texture.type,colorSpace:texture.colorSpace,
   minFilter:texture.minFilter,magFilter:texture.magFilter,generateMipmaps:texture.generateMipmaps,mipmaps};
 }finally{texture.dispose();}
 return expand?(await import('./expand-bc7.js')).expandBc7(prepared):prepared;
}
