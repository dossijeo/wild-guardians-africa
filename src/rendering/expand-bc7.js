import {RGBAFormat} from 'three';

// Lazy, worker-local decoder. The package's public wrapper constructs its JS
// import at runtime, which Vite cannot include in a worker's dependency graph.
let decoder;
export async function expandBc7(texture){
 decoder??=import('../../node_modules/texture2ddecoder.js/dist/wasm/texture2ddecoder.js')
  .then(({default:create})=>create({locateFile:()=>new URL('../../node_modules/texture2ddecoder.js/dist/wasm/texture2ddecoder.wasm',import.meta.url).href}));
 const wasm=await decoder;
 let size=0;
 const mipmaps=texture.mipmaps.map(({width,height})=>{
  const offset=size,length=width*height*4;size+=length;
  return {width,height,offset,length};
 });
 const rgba=new Uint8Array(size);
 for(const [index,mip] of texture.mipmaps.entries()){
  // The decoder has a fixed WASM heap. A single RGBA 2048² image alone
  // would fill it. Decode whole BC7 block rows with at most 1 MiB of RGBA.
  const rowBytes=16*Math.ceil(mip.width/4);
  const rows=4*Math.max(1,Math.floor(65536/mip.width));
  for(let y=0;y<mip.height;y+=rows){
   const height=Math.min(rows,mip.height-y);
   const blocks=new Uint8Array(texture.buffer,mip.offset+y/4*rowBytes,Math.ceil(height/4)*rowBytes);
   const src=wasm.decodeBc7(blocks,mip.width,height);
   const offset=mipmaps[index].offset+4*y*mip.width;
   if(src.length!==mip.width*height*4)throw Error('BC7 decode failed');
   // The decoder returns BGRA. Keep unassociated alpha and all offline mips.
   for(let i=0;i<src.length;i+=4){
    rgba[offset+i]=src[i+2];rgba[offset+i+1]=src[i+1];
    rgba[offset+i+2]=src[i];rgba[offset+i+3]=src[i+3];
   }
  }
 }
 return {...texture,format:RGBAFormat,buffer:rgba.buffer,mipmaps};
}
